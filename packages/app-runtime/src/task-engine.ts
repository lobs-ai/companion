/**
 * Task engine — plan-first Cowork-style execution.
 *
 * Lifecycle:
 *   1. start(task) → LLM generates a structured Plan, emit plan_ready, pause.
 *   2. approvePlan(task) → resume: for each step, emit step_started, run an
 *      agent micro-turn, capture tool calls. If a tool is consequential,
 *      pause and emit approval_needed. Resume on resolveApproval(approved=true).
 *   3. Each tool output and file-edit becomes an activity event; writes also
 *      produce artifacts.
 *   4. When all steps complete, emit task_finished.
 *
 * The engine is transport-agnostic: it takes an `emit` callback used by both
 * the socket bridge and the CLI.
 */

import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import type {
  LLMClient,
  LLMMessage,
  ToolDefinition,
  ContentBlock,
  ToolUseBlock,
} from "@agentic/llm";
import { ALL_TOOLS } from "@agentic/tools";
import type {
  Approval,
  Plan,
  PlanStep,
  ProjectRecord,
  RuntimeToFrontendMessage,
  TaskArtifact,
  TaskRecord,
  TaskToolCall,
} from "./task-protocol.js";
import { saveTask, getTask } from "./task-store.js";
import { classifyToolCall } from "./bridge-protocol.js";

/** Options accepted by the injected tool executor. */
export interface EngineToolExecuteOptions {
  signal?: AbortSignal;
  onProgress?: (chunk: string, stream?: "stdout" | "stderr" | "info") => void;
}

/** Side effects reported by a tool — used to synthesize artifacts. */
export interface EngineToolSideEffects {
  newCwd?: string;
  filesWritten?: string[];
  filesEdited?: string[];
  filesDeleted?: string[];
}

/** Result from the injected tool executor. */
export interface EngineToolResult {
  toolUseId: string;
  content: string | Array<{ type: string; text?: string }>;
  is_error?: boolean;
  sideEffects?: EngineToolSideEffects;
}

/** Injected tool executor signature (matches @agentic/runner's executeTool). */
export type EngineToolExecutor = (
  toolName: string,
  params: Record<string, unknown>,
  toolUseId: string,
  cwd: string,
  options?: EngineToolExecuteOptions,
) => Promise<EngineToolResult>;

type Emit = (msg: RuntimeToFrontendMessage) => void;

interface EngineDeps {
  llm: LLMClient;
  toolDefs: ToolDefinition[];
  emit: Emit;
  resolveProject: (projectId: string) => ProjectRecord | null;
  /**
   * Tool executor injected by the daemon; typically wraps
   * @agentic/runner's `executeTool` so the registry is the single source
   * of truth for tool dispatch.
   */
  executeTool: EngineToolExecutor;
  /**
   * Directory for per-task transcripts. Defaults to
   * `~/.lobs-companion/tasks`. Each task gets `{id}/transcript.jsonl`.
   */
  transcriptDir?: string;
}

interface Waiter<T> {
  resolve: (value: T) => void;
  reject: (err: Error) => void;
}

interface RunningTask {
  task: TaskRecord;
  messages: LLMMessage[];
  systemPrompt: string;
  cwd: string;
  // Set while engine is blocked waiting for the user.
  planWaiter?: Waiter<{ approved: boolean; editedSteps?: PlanStep[] }>;
  approvalWaiters: Map<string, Waiter<boolean>>;
  steerQueue: string[];
  cancelled: boolean;
  paused: boolean;
  /** Per-tool AbortController so individual tool runs can be cancelled. */
  toolAborts: Map<string, AbortController>;
}

const PLAN_SYSTEM_PROMPT = `You are planning a task for a local developer.
Return a JSON object with the shape:
{"steps": [{"title": string, "detail": string}]}

Rules:
- 3-6 steps. Each step should be a meaningful unit of work, not a micro-step.
- "title" is a short imperative line (≤ 60 chars).
- "detail" is one or two sentences describing what the step accomplishes and how.
- Do not include numbering in the title.
- Return ONLY the JSON object. No prose, no code fences.`;

export class TaskEngine {
  private running = new Map<string, RunningTask>();

  constructor(private deps: EngineDeps) {}

  setLLM(llm: LLMClient): void {
    this.deps.llm = llm;
  }

  async start(task: TaskRecord): Promise<void> {
    const project = this.deps.resolveProject(task.projectId);
    if (!project) {
      this.fail(task, "Project not found");
      return;
    }
    const systemPrompt = buildSystemPrompt(project);
    const state: RunningTask = {
      task,
      messages: [{ role: "user", content: task.prompt }],
      systemPrompt,
      cwd: project.rootPath,
      approvalWaiters: new Map(),
      steerQueue: [],
      cancelled: false,
      paused: false,
      toolAborts: new Map(),
    };
    this.running.set(task.id, state);

    try {
      const plan = await this.generatePlan(state);
      task.plan = plan;
      task.status = "awaiting_approval";
      task.updatedAt = new Date().toISOString();
      saveTask(task);
      this.deps.emit({ type: "task_plan_ready", params: { taskId: task.id, plan } });
      this.deps.emit({ type: "task_status", params: { taskId: task.id, status: task.status } });
      this.emitActivity(task.id, "note", "Plan ready for approval");
    } catch (err) {
      this.fail(task, err instanceof Error ? err.message : String(err));
    }
  }

  approvePlan(taskId: string, editedSteps?: PlanStep[]): void {
    const state = this.running.get(taskId);
    if (!state) return;
    const { task } = state;
    if (!task.plan) return;
    if (editedSteps) task.plan.steps = editedSteps;
    task.plan.approvedAt = new Date().toISOString();
    task.status = "running";
    task.updatedAt = new Date().toISOString();
    saveTask(task);
    this.deps.emit({ type: "task_status", params: { taskId, status: "running" } });
    this.emitActivity(taskId, "approval_resolved", "Plan approved");
    this.executePlan(state).catch((err) => {
      this.fail(task, err instanceof Error ? err.message : String(err));
    });
  }

  rejectPlan(taskId: string): void {
    const state = this.running.get(taskId);
    if (!state) return;
    state.cancelled = true;
    state.task.status = "cancelled";
    state.task.updatedAt = new Date().toISOString();
    saveTask(state.task);
    this.deps.emit({ type: "task_status", params: { taskId, status: "cancelled" } });
    this.deps.emit({ type: "task_finished", params: { taskId, status: "cancelled" } });
    this.running.delete(taskId);
  }

  resolveApproval(taskId: string, approvalId: string, approved: boolean): void {
    const state = this.running.get(taskId);
    if (!state) return;
    const waiter = state.approvalWaiters.get(approvalId);
    if (!waiter) return;
    state.approvalWaiters.delete(approvalId);
    const approval = state.task.approvals.find((a) => a.id === approvalId);
    if (approval) {
      approval.status = approved ? "approved" : "rejected";
      approval.resolvedAt = new Date().toISOString();
    }
    state.task.status = "running";
    state.task.updatedAt = new Date().toISOString();
    saveTask(state.task);
    this.deps.emit({ type: "task_status", params: { taskId, status: "running" } });
    this.emitActivity(
      taskId,
      "approval_resolved",
      approved ? "Tool call approved" : "Tool call rejected",
    );
    waiter.resolve(approved);
  }

  steer(taskId: string, text: string): void {
    const state = this.running.get(taskId);
    if (!state) return;
    state.steerQueue.push(text);
    this.emitActivity(taskId, "steer", "You steered the task", text);
  }

  cancel(taskId: string): void {
    const state = this.running.get(taskId);
    if (!state) return;
    state.cancelled = true;
    for (const [, w] of state.approvalWaiters) w.reject(new Error("Cancelled"));
    state.task.status = "cancelled";
    state.task.updatedAt = new Date().toISOString();
    saveTask(state.task);
    this.deps.emit({ type: "task_status", params: { taskId, status: "cancelled" } });
    this.deps.emit({ type: "task_finished", params: { taskId, status: "cancelled" } });
    this.running.delete(taskId);
  }

  pause(taskId: string): void {
    const state = this.running.get(taskId);
    if (!state) return;
    state.paused = true;
    state.task.status = "paused";
    saveTask(state.task);
    this.deps.emit({ type: "task_status", params: { taskId, status: "paused" } });
  }

  resume(taskId: string): void {
    const state = this.running.get(taskId);
    if (!state) return;
    state.paused = false;
    state.task.status = "running";
    saveTask(state.task);
    this.deps.emit({ type: "task_status", params: { taskId, status: "running" } });
  }

  // ── internal ──

  private async generatePlan(state: RunningTask): Promise<Plan> {
    const response = await this.deps.llm.createMessage({
      model: "",
      system: state.systemPrompt + "\n\n" + PLAN_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Task: ${state.task.prompt}\n\nProduce the plan.`,
        },
      ],
      tools: [],
      maxTokens: 2048,
    });

    const text = response.content
      .filter((b: ContentBlock): b is { type: "text"; text: string } => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();

    const json = extractJSON(text);
    const parsed = JSON.parse(json) as { steps: Array<{ title: string; detail?: string }> };
    if (!parsed?.steps?.length) {
      throw new Error("Model did not return a valid plan");
    }

    return {
      steps: parsed.steps.slice(0, 8).map((s) => ({
        id: `step-${randomUUID().slice(0, 8)}`,
        title: s.title,
        detail: s.detail,
        status: "pending" as const,
        toolCallIds: [],
      })),
    };
  }

  private async executePlan(state: RunningTask): Promise<void> {
    const { task } = state;
    if (!task.plan) return;

    for (const step of task.plan.steps) {
      if (state.cancelled) return;
      while (state.paused) await sleep(200);

      step.status = "running";
      task.updatedAt = new Date().toISOString();
      saveTask(task);
      this.deps.emit({
        type: "task_step_status",
        params: { taskId: task.id, stepId: step.id, status: "running" },
      });
      this.emitActivity(task.id, "step_started", `Started: ${step.title}`, undefined, step.id);

      // Inject any pending steers into the conversation.
      if (state.steerQueue.length > 0) {
        const steers = state.steerQueue.splice(0);
        state.messages.push({
          role: "user",
          content: steers.map((t) => `Steering note: ${t}`).join("\n"),
        });
      }

      state.messages.push({
        role: "user",
        content: `Work on step ${step.title}. ${step.detail ?? ""}\n\nWhen this step is complete, provide a brief status note and stop. The next step will be issued separately.`,
      });

      try {
        await this.runMicroTurn(state, step);
        step.status = "done";
      } catch (err) {
        step.status = "failed";
        task.status = "failed";
        saveTask(task);
        this.emitActivity(
          task.id,
          "error",
          `Step failed: ${step.title}`,
          err instanceof Error ? err.message : String(err),
          step.id,
        );
        this.deps.emit({
          type: "task_step_status",
          params: { taskId: task.id, stepId: step.id, status: "failed" },
        });
        this.deps.emit({ type: "task_finished", params: { taskId: task.id, status: "failed" } });
        this.running.delete(task.id);
        return;
      }

      saveTask(task);
      this.deps.emit({
        type: "task_step_status",
        params: { taskId: task.id, stepId: step.id, status: "done" },
      });
      this.emitActivity(task.id, "step_completed", `Completed: ${step.title}`, undefined, step.id);
    }

    task.status = "done";
    task.updatedAt = new Date().toISOString();
    saveTask(task);
    this.deps.emit({ type: "task_status", params: { taskId: task.id, status: "done" } });
    this.deps.emit({ type: "task_finished", params: { taskId: task.id, status: "done" } });
    this.running.delete(task.id);
  }

  private async runMicroTurn(state: RunningTask, step: PlanStep): Promise<void> {
    const MAX_INNER_ITERATIONS = 8;
    for (let i = 0; i < MAX_INNER_ITERATIONS; i++) {
      if (state.cancelled) throw new Error("Cancelled");
      while (state.paused) await sleep(200);

      const response = await this.deps.llm.createMessage({
        model: "",
        system: state.systemPrompt,
        messages: state.messages,
        tools: this.deps.toolDefs,
        maxTokens: 8192,
      });

      const toolUses = response.content.filter(
        (b: ContentBlock): b is ToolUseBlock => b.type === "tool_use",
      );

      if (toolUses.length === 0) {
        const text = response.content
          .filter(
            (b: ContentBlock): b is { type: "text"; text: string } => b.type === "text",
          )
          .map((b) => b.text)
          .join("");
        state.messages.push({ role: "assistant", content: text });
        return;
      }

      // Record assistant message with tool uses before the tool results.
      state.messages.push({
        role: "assistant",
        content: response.content as unknown as Record<string, unknown>[],
      });

      const toolResultBlocks: Array<{
        type: "tool_result";
        tool_use_id: string;
        content: string;
        is_error?: boolean;
      }> = [];

      for (const block of toolUses) {
        const toolUseId = block.id ?? "";
        const name = block.name ?? "";
        const input = (block.input ?? {}) as Record<string, unknown>;
        step.toolCallIds.push(toolUseId);

        const classification = classifyToolCall(name, input);
        const startedAtDate = new Date();
        const startedAt = startedAtDate.toISOString();

        // Seed toolCalls record.
        const toolCallRecord: TaskToolCall = {
          id: toolUseId,
          stepId: step.id,
          name,
          input,
          status: classification.requiresConfirmation ? "awaiting_approval" : "running",
          startedAt,
        };
        this.upsertToolCall(state.task, toolCallRecord);
        this.appendTranscript(state.task.id, { type: "tool_call", toolCall: toolCallRecord });

        this.deps.emit({
          type: "task_tool_call",
          params: {
            taskId: state.task.id,
            toolCallId: toolUseId,
            stepId: step.id,
            name,
            input,
            status: classification.requiresConfirmation ? "awaiting_approval" : "running",
          },
        });

        if (classification.requiresConfirmation) {
          const approval: Approval = {
            id: `ap-${randomUUID().slice(0, 8)}`,
            kind: "tool",
            status: "pending",
            summary: classification.reason || `Run ${name}`,
            risk: riskFor(name),
            toolCallId: toolUseId,
            createdAt: new Date().toISOString(),
          };
          state.task.approvals.push(approval);
          state.task.status = "awaiting_approval";
          saveTask(state.task);
          this.deps.emit({ type: "task_approval", params: { taskId: state.task.id, approval } });
          this.deps.emit({
            type: "task_status",
            params: { taskId: state.task.id, status: "awaiting_approval" },
          });
          this.emitActivity(
            state.task.id,
            "approval_requested",
            `Approval needed: ${name}`,
            approval.summary,
            step.id,
            toolUseId,
            approval.id,
          );

          const approved = await new Promise<boolean>((resolve, reject) => {
            state.approvalWaiters.set(approval.id, { resolve, reject });
          });

          if (!approved) {
            const endedAt = new Date().toISOString();
            const durationMs = Date.now() - startedAtDate.getTime();
            toolCallRecord.status = "rejected";
            toolCallRecord.endedAt = endedAt;
            toolCallRecord.durationMs = durationMs;
            toolCallRecord.output = "User rejected this tool call.";
            toolCallRecord.isError = true;
            this.upsertToolCall(state.task, toolCallRecord);
            this.deps.emit({
              type: "task_tool_result",
              params: {
                taskId: state.task.id,
                toolCallId: toolUseId,
                status: "rejected",
                output: toolCallRecord.output,
                outputTruncated: false,
                isError: true,
                durationMs,
              },
            });
            this.appendTranscript(state.task.id, {
              type: "tool_result",
              toolCallId: toolUseId,
              status: "rejected",
            });
            toolResultBlocks.push({
              type: "tool_result",
              tool_use_id: toolUseId,
              content: "User rejected this tool call.",
              is_error: true,
            });
            continue;
          }

          // Approved — emit status transition to running.
          toolCallRecord.status = "running";
          this.upsertToolCall(state.task, toolCallRecord);
          this.deps.emit({
            type: "task_tool_call",
            params: {
              taskId: state.task.id,
              toolCallId: toolUseId,
              stepId: step.id,
              name,
              input,
              status: "running",
            },
          });
        }

        const abortController = new AbortController();
        state.toolAborts.set(toolUseId, abortController);
        let seq = 0;
        try {
          const result = await this.deps.executeTool(
            name,
            input,
            toolUseId,
            state.cwd,
            {
              signal: abortController.signal,
              onProgress: (chunk, stream = "stdout") => {
                this.deps.emit({
                  type: "task_tool_progress",
                  params: {
                    taskId: state.task.id,
                    toolCallId: toolUseId,
                    chunk,
                    stream,
                    seq: seq++,
                  },
                });
              },
            },
          );

          const rawOutput = typeof result.content === "string"
            ? result.content
            : result.content
                .map((c) => (typeof c.text === "string" ? c.text : ""))
                .join("");
          const MAX_OUTPUT = 64 * 1024;
          const outputTruncated = rawOutput.length > MAX_OUTPUT;
          const output = outputTruncated ? rawOutput.slice(0, MAX_OUTPUT) : rawOutput;
          const isError = result.is_error ?? false;
          const endedAt = new Date().toISOString();
          const durationMs = Date.now() - startedAtDate.getTime();
          const cancelled = abortController.signal.aborted;
          const status: TaskToolCall["status"] = cancelled
            ? "cancelled"
            : isError
            ? "failed"
            : "succeeded";

          toolCallRecord.status = status;
          toolCallRecord.output = output;
          toolCallRecord.outputTruncated = outputTruncated;
          toolCallRecord.isError = isError;
          toolCallRecord.endedAt = endedAt;
          toolCallRecord.durationMs = durationMs;
          this.upsertToolCall(state.task, toolCallRecord);

          this.emitActivity(
            state.task.id,
            "tool_call",
            `${name}`,
            truncate(output, 400),
            step.id,
            toolUseId,
          );

          this.deps.emit({
            type: "task_tool_result",
            params: {
              taskId: state.task.id,
              toolCallId: toolUseId,
              status,
              output,
              outputTruncated,
              isError,
              durationMs,
            },
          });
          this.appendTranscript(state.task.id, {
            type: "tool_result",
            toolCallId: toolUseId,
            status,
            output,
            outputTruncated,
            isError,
            durationMs,
          });

          // Synthesize artifacts from ToolSideEffects rather than name heuristic.
          const effects = result.sideEffects;
          if (effects) {
            const written = effects.filesWritten ?? [];
            const edited = effects.filesEdited ?? [];
            for (const path of written) {
              this.emitFileArtifact(state, step, toolUseId, path, "file", output);
            }
            for (const path of edited) {
              this.emitFileArtifact(state, step, toolUseId, path, "diff", output);
            }
          }

          toolResultBlocks.push({
            type: "tool_result",
            tool_use_id: toolUseId,
            content: output,
            is_error: isError,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const endedAt = new Date().toISOString();
          const durationMs = Date.now() - startedAtDate.getTime();
          toolCallRecord.status = "failed";
          toolCallRecord.output = `Error: ${msg}`;
          toolCallRecord.isError = true;
          toolCallRecord.endedAt = endedAt;
          toolCallRecord.durationMs = durationMs;
          this.upsertToolCall(state.task, toolCallRecord);

          this.deps.emit({
            type: "task_tool_result",
            params: {
              taskId: state.task.id,
              toolCallId: toolUseId,
              status: "failed",
              output: `Error: ${msg}`,
              outputTruncated: false,
              isError: true,
              durationMs,
            },
          });
          this.deps.emit({
            type: "task_tool_error",
            params: {
              taskId: state.task.id,
              toolCallId: toolUseId,
              code: "tool_exception",
              message: msg,
              retryable: false,
            },
          });
          toolResultBlocks.push({
            type: "tool_result",
            tool_use_id: toolUseId,
            content: `Error: ${msg}`,
            is_error: true,
          });
          this.emitActivity(state.task.id, "error", `${name} failed`, msg, step.id, toolUseId);
          this.appendTranscript(state.task.id, {
            type: "tool_result",
            toolCallId: toolUseId,
            status: "failed",
            output: `Error: ${msg}`,
          });
        } finally {
          state.toolAborts.delete(toolUseId);
        }
      }

      state.messages.push({
        role: "user",
        content: [...toolResultBlocks, { type: "text", text: "Continue or signal completion." }],
      });
    }
  }

  /** Cancel a single tool call's underlying executor via AbortController. */
  cancelToolCall(taskId: string, toolCallId: string): void {
    const state = this.running.get(taskId);
    if (!state) return;
    const ctrl = state.toolAborts.get(toolCallId);
    if (!ctrl) return;
    ctrl.abort();
  }

  private upsertToolCall(task: TaskRecord, call: TaskToolCall): void {
    if (!task.toolCalls) task.toolCalls = [];
    const idx = task.toolCalls.findIndex((c) => c.id === call.id);
    if (idx === -1) task.toolCalls.push({ ...call });
    else task.toolCalls[idx] = { ...call };
    task.updatedAt = new Date().toISOString();
    saveTask(task);
  }

  private emitFileArtifact(
    state: RunningTask,
    step: PlanStep,
    toolUseId: string,
    path: string,
    kind: "file" | "diff",
    fallbackPreview: string,
  ): void {
    const artifact: TaskArtifact = {
      id: `art-${randomUUID().slice(0, 8)}`,
      kind,
      name: path.split("/").pop() ?? path,
      path,
      preview: truncate(readMaybe(state.cwd, path) ?? fallbackPreview, 400),
      createdAt: new Date().toISOString(),
    };
    state.task.artifacts.push(artifact);
    this.deps.emit({
      type: "task_artifact",
      params: { taskId: state.task.id, artifact },
    });
    this.emitActivity(
      state.task.id,
      "file_edit",
      `${kind === "diff" ? "Edited" : "Wrote"} ${artifact.name}`,
      artifact.preview,
      step.id,
      toolUseId,
      artifact.id,
    );
  }

  private appendTranscript(taskId: string, entry: Record<string, unknown>): void {
    try {
      const base = this.deps.transcriptDir ??
        resolve(homedir(), ".lobs-companion", "tasks");
      const dir = join(base, taskId);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const line = JSON.stringify({ ...entry, timestamp: new Date().toISOString() }) + "\n";
      appendFileSync(join(dir, "transcript.jsonl"), line);
    } catch (err) {
      // Transcript persistence is best-effort.
      console.error("[task-engine] transcript append failed", err);
    }
  }

  /**
   * Read a task's transcript back from disk. Returns [] when no transcript exists.
   * Useful for resuming after a crash.
   */
  loadTranscript(taskId: string): Array<Record<string, unknown>> {
    try {
      const base = this.deps.transcriptDir ??
        resolve(homedir(), ".lobs-companion", "tasks");
      const path = join(base, taskId, "transcript.jsonl");
      if (!existsSync(path)) return [];
      const text = readFileSync(path, "utf-8");
      return text
        .split("\n")
        .filter((l) => l.trim().length > 0)
        .map((l) => {
          try {
            return JSON.parse(l) as Record<string, unknown>;
          } catch {
            return null;
          }
        })
        .filter((v): v is Record<string, unknown> => v !== null);
    } catch {
      return [];
    }
  }

  private emitActivity(
    taskId: string,
    kind:
      | "step_started"
      | "step_completed"
      | "tool_call"
      | "file_edit"
      | "note"
      | "steer"
      | "approval_requested"
      | "approval_resolved"
      | "error",
    title: string,
    detail?: string,
    stepId?: string,
    toolCallId?: string,
    approvalId?: string,
    artifactId?: string,
  ): void {
    this.deps.emit({
      type: "task_activity",
      params: {
        taskId,
        event: {
          id: `ev-${randomUUID().slice(0, 8)}`,
          kind,
          title,
          detail,
          timestamp: new Date().toISOString(),
          stepId,
          toolCallId,
          approvalId,
          artifactId,
        },
      },
    });
  }

  private fail(task: TaskRecord, message: string): void {
    task.status = "failed";
    task.updatedAt = new Date().toISOString();
    saveTask(task);
    this.deps.emit({ type: "task_status", params: { taskId: task.id, status: "failed" } });
    this.emitActivity(task.id, "error", "Task failed", message);
    this.deps.emit({ type: "task_finished", params: { taskId: task.id, status: "failed" } });
    this.running.delete(task.id);
  }
}

function buildSystemPrompt(project: ProjectRecord): string {
  const lines: string[] = [
    `You are collaborating with the user on "${project.name}" at ${project.rootPath}.`,
    "",
    project.instructions,
    "",
    "Execute tasks step-by-step. Use tools to inspect and modify files.",
    "Prefer minimal, reversible edits. When a step is complete, provide a brief status note.",
  ];
  return lines.join("\n");
}

function extractJSON(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  if (fenced) return fenced[1].trim();
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) return text.slice(first, last + 1);
  return text;
}

function truncate(s: string | undefined, n: number): string | undefined {
  if (!s) return s;
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function readMaybe(cwd: string, path: string): string | null {
  try {
    const full = path.startsWith("/") ? path : join(cwd, path);
    if (!existsSync(full)) return null;
    return readFileSync(full, "utf-8");
  } catch {
    return null;
  }
}

function riskFor(name: string): "low" | "medium" | "high" {
  if (["delete", "remove", "rm"].includes(name)) return "high";
  if (["write", "edit", "exec", "bash", "shell"].includes(name)) return "medium";
  return "low";
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// Ensure ALL_TOOLS is referenced so tree-shakers don't drop it when the engine
// is the only importer. (Declarative side-effect of wanting them registered.)
export const _TOOL_COUNT = ALL_TOOLS.length;

// Re-export for bridge convenience
export { getTask };
