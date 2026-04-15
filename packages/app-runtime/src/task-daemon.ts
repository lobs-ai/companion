/**
 * Task daemon — Unix socket server speaking the Cowork task protocol.
 *
 * Separate from the legacy chat daemon in daemon.ts: that one models
 * sessions/messages; this one models projects/tasks/routines and runs the
 * plan-first engine. The Tauri shell spawns this daemon.
 *
 * Protocol is JSON-RPC-lite: one JSON object per line, `{type, params}` shape.
 */

import { createServer, type Socket } from "node:net";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import {
  createResilientClient,
  type LLMClient,
  type ToolDefinition,
} from "@agentic/llm";
import {
  executeTool as runnerExecuteTool,
  getToolDefinitions,
  registerTool,
  resetHookRegistry,
  type ToolExecuteOptions,
  type ToolExecuteSideEffects,
} from "@agentic/runner";
import { ALL_TOOLS } from "@agentic/tools";
import { loadKeyConfig } from "@agentic/config";
import type {
  FrontendToRuntimeMessage,
  RuntimeToFrontendMessage,
  ProjectRecord,
} from "./task-protocol.js";
import {
  createProject,
  createRoutine,
  createTask,
  deleteRoutine,
  listProjects,
  listRoutines,
  listTasks,
  saveProject,
  saveRoutine,
  updateProject,
  updateRoutine,
} from "./task-store.js";
import { TaskEngine } from "./task-engine.js";
import { RoutineScheduler } from "./scheduler.js";

const COMPANION_HOME = resolve(homedir(), ".lobs-companion");
const RUN_DIR = join(COMPANION_HOME, "run");
const CONFIG_PATH = join(COMPANION_HOME, "config.json");
const SOCKET_PATH =
  process.env.COMPANION_TASK_SOCKET ?? join(RUN_DIR, "task.sock");

interface UserConfig {
  provider?: string;
  model?: string;
  temperature?: number;
}

export function loadUserConfig(path = CONFIG_PATH): UserConfig {
  try {
    if (!existsSync(path)) return {};
    const raw = readFileSync(path, "utf8");
    return JSON.parse(raw) as UserConfig;
  } catch {
    return {};
  }
}

export type { UserConfig };

class TaskDaemon {
  private server = createServer();
  private clients = new Set<Socket>();
  private engine!: TaskEngine;
  private scheduler!: RoutineScheduler;
  private llm!: LLMClient;

  async init(): Promise<void> {
    if (!existsSync(RUN_DIR)) mkdirSync(RUN_DIR, { recursive: true });

    const keys = loadKeyConfig({ configDir: COMPANION_HOME, silent: true, injectEnv: true });
    const model = pickModel(keys, loadUserConfig());
    this.llm = createResilientClient(model);

    resetHookRegistry();
    for (const tool of ALL_TOOLS) {
      const name = tool.definition.name;
      registerTool(name, {
        definition: tool.definition as unknown as ToolDefinition,
        execute: async (params, cwd, options) => {
          if (options?.signal?.aborted) {
            return { output: "Aborted", isError: true };
          }
          const r = await tool.execute(params, cwd);
          const sideEffects = synthesizeSideEffects(name, params, undefined);
          return { output: r.output, isError: r.isError, sideEffects };
        },
      });
    }
    const toolDefs = getToolDefinitions([
      "read",
      "write",
      "edit",
      "exec",
      "ls",
      "grep",
      "glob",
      "find_files",
      "code_search",
    ]) as unknown as ToolDefinition[];

    this.engine = new TaskEngine({
      llm: this.llm,
      toolDefs,
      emit: (msg) => this.broadcast(msg),
      resolveProject: (id) => listProjects().find((p) => p.id === id) ?? null,
      executeTool: (
        toolName: string,
        params: Record<string, unknown>,
        toolUseId: string,
        cwd: string,
        options?: ToolExecuteOptions,
      ) => runnerExecuteTool(toolName, params, toolUseId, cwd, options),
    });

    this.scheduler = new RoutineScheduler(async ({ routine }) => {
      const task = createTask({
        projectId: routine.projectId,
        prompt: routine.promptTemplate,
        routineId: routine.id,
      });
      this.broadcast({ type: "task_created", params: { task } });
      await this.engine.start(task);
      if (routine.autoApprovePlan) {
        // Give the plan a moment to settle, then auto-approve.
        setTimeout(() => this.engine.approvePlan(task.id), 500);
      }
    });
    this.scheduler.start();
  }

  listen(): Promise<void> {
    this.server.on("connection", (socket) => this.handleConnection(socket));
    return new Promise((resolve) => {
      if (existsSync(SOCKET_PATH)) unlinkSync(SOCKET_PATH);
      writeFileSync(join(RUN_DIR, "task.pid"), String(process.pid));
      this.server.listen(SOCKET_PATH, () => {
        console.error(`[task-daemon] Listening on ${SOCKET_PATH}`);
        resolve();
      });
    });
  }

  private broadcast(msg: RuntimeToFrontendMessage): void {
    const line = JSON.stringify(msg) + "\n";
    for (const c of this.clients) {
      try {
        c.write(line);
      } catch {
        // ignore
      }
    }
  }

  private handleConnection(socket: Socket): void {
    this.clients.add(socket);
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString();
      let idx: number;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line) as FrontendToRuntimeMessage;
          this.handle(msg).catch((err) => console.error("[task-daemon]", err));
        } catch (err) {
          console.error("[task-daemon] parse", err);
        }
      }
    });
    socket.on("close", () => this.clients.delete(socket));
    socket.on("error", () => this.clients.delete(socket));
  }

  private async handle(msg: FrontendToRuntimeMessage): Promise<void> {
    switch (msg.type) {
      case "hydrate": {
        this.broadcast({
          type: "hydrated",
          params: {
            projects: listProjects(),
            tasks: listTasks(),
            routines: listRoutines(),
          },
        });
        return;
      }
      case "task_start": {
        const { taskId, projectId, prompt, routineId } = msg.params;
        // Re-read user config so provider/model changes in Settings take effect
        // without a daemon restart.
        const keys = loadKeyConfig({ configDir: COMPANION_HOME, silent: true, injectEnv: true });
        const model = pickModel(keys, loadUserConfig());
        this.llm = createResilientClient(model);
        this.engine.setLLM(this.llm);
        const task = createTask({ id: taskId, projectId, prompt, routineId });
        this.broadcast({ type: "task_created", params: { task } });
        await this.engine.start(task);
        return;
      }
      case "task_approve_plan": {
        this.engine.approvePlan(msg.params.taskId, msg.params.editedSteps);
        return;
      }
      case "task_reject_plan": {
        this.engine.rejectPlan(msg.params.taskId);
        return;
      }
      case "task_resolve_approval": {
        this.engine.resolveApproval(
          msg.params.taskId,
          msg.params.approvalId,
          msg.params.approved,
        );
        return;
      }
      case "task_steer": {
        this.engine.steer(msg.params.taskId, msg.params.text);
        return;
      }
      case "task_cancel": {
        this.engine.cancel(msg.params.taskId);
        return;
      }
      case "task_pause": {
        this.engine.pause(msg.params.taskId);
        return;
      }
      case "task_resume": {
        this.engine.resume(msg.params.taskId);
        return;
      }
      case "task_tool_cancel": {
        this.engine.cancelToolCall(msg.params.taskId, msg.params.toolCallId);
        return;
      }
      case "project_create": {
        const project = createProject(msg.params.project);
        this.broadcast({ type: "project_upserted", params: { project } });
        return;
      }
      case "project_update": {
        const project = updateProject(msg.params.id, msg.params.updates);
        if (project) this.broadcast({ type: "project_upserted", params: { project } });
        return;
      }
      case "routine_create": {
        const routine = createRoutine(msg.params.routine);
        this.broadcast({ type: "routine_upserted", params: { routine } });
        return;
      }
      case "routine_update": {
        const routine = updateRoutine(msg.params.id, msg.params.updates);
        if (routine) this.broadcast({ type: "routine_upserted", params: { routine } });
        return;
      }
      case "routine_delete": {
        deleteRoutine(msg.params.id);
        this.broadcast({ type: "routine_deleted", params: { id: msg.params.id } });
        return;
      }
    }
  }
}

export function synthesizeSideEffects(
  name: string,
  input: Record<string, unknown>,
  existing?: ToolExecuteSideEffects,
): ToolExecuteSideEffects | undefined {
  const effects: ToolExecuteSideEffects = { ...(existing ?? {}) };
  const path = typeof input.file_path === "string"
    ? (input.file_path as string)
    : typeof input.path === "string"
    ? (input.path as string)
    : typeof input.output_path === "string"
    ? (input.output_path as string)
    : undefined;

  if (name === "write" && path) {
    effects.filesWritten = [...(effects.filesWritten ?? []), path];
  } else if (name === "edit" && path) {
    effects.filesEdited = [...(effects.filesEdited ?? []), path];
  } else if ((name === "delete" || name === "remove" || name === "rm") && path) {
    effects.filesDeleted = [...(effects.filesDeleted ?? []), path];
  }

  const hasAny =
    effects.newCwd ||
    (effects.filesWritten?.length ?? 0) > 0 ||
    (effects.filesEdited?.length ?? 0) > 0 ||
    (effects.filesDeleted?.length ?? 0) > 0;
  return hasAny ? effects : undefined;
}

export function pickModel(keys: ReturnType<typeof loadKeyConfig>, cfg: UserConfig): string {
  if (cfg.provider && cfg.model) return `${cfg.provider}/${cfg.model}`;
  if (keys.anthropic?.keys[0]?.key) return "anthropic/claude-sonnet-4-20250514";
  if (keys.openai?.keys[0]?.key) return "openai/gpt-4o";
  return "anthropic/claude-sonnet-4-20250514";
}

export async function startTaskDaemon(): Promise<void> {
  const daemon = new TaskDaemon();
  await daemon.init();
  await daemon.listen();

  process.on("SIGTERM", () => process.exit(0));
  process.on("SIGINT", () => process.exit(0));
}
