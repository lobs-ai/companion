/**
 * Memory management for Lobs Companion.
 *
 * Handles:
 * - Post-session memory extraction from transcripts
 * - Memory search tool for the agent
 * - Orphaned session detection and recovery
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";
import { FileMemoryStore } from "@agentic/memory";
import { parseModelString, createResilientClient } from "@agentic/llm";
import { loadKeyConfig } from "@agentic/config";
import type { SessionContext, TurnRecord } from "./session.js";
import { loadTranscript, loadSession } from "./session.js";

const COMPANION_HOME = resolve(homedir(), ".lobs-companion");
const MEMORY_DIR = join(COMPANION_HOME, "memory");
const PROJECTS_DIR = join(COMPANION_HOME, "projects");

let memoryStore: FileMemoryStore | null = null;

export function getMemoryStore(): FileMemoryStore {
  if (!memoryStore) {
    mkdirSync(MEMORY_DIR, { recursive: true });
    memoryStore = new FileMemoryStore(MEMORY_DIR);
  }
  return memoryStore;
}

export interface ProjectFacts {
  projectId: string;
  projectPath: string;
  facts: string[];
  techStack: string[];
  lastUpdated: string;
}

export function getProjectFactsDir(projectPath: string): string {
  const slug = projectPath.replace(/[^a-zA-Z0-9]/g, "-").replace(/-+/g, "-").slice(0, 40);
  const dir = join(PROJECTS_DIR, slug);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function loadProjectFacts(projectPath: string): ProjectFacts | null {
  const dir = getProjectFactsDir(projectPath);
  const factsPath = join(dir, "facts.json");
  if (!existsSync(factsPath)) return null;
  try {
    return JSON.parse(readFileSync(factsPath, "utf-8")) as ProjectFacts;
  } catch {
    return null;
  }
}

export function saveProjectFacts(facts: ProjectFacts): void {
  const dir = getProjectFactsDir(facts.projectPath);
  writeFileSync(join(dir, "facts.json"), JSON.stringify(facts, null, 2));
}

function buildExtractionPrompt(transcript: string): string {
  return `Review this session transcript and extract key information:

${transcript}

Extract and return a JSON object with these fields:
{
  "facts": ["factual learnings from the session"],
  "preferences": ["user or project preferences observed"],
  "tasks": ["tasks completed or identified"],
  "tech_stack": ["technologies, frameworks, languages used"],
  "summary": "2-3 sentence summary of what happened in this session"
}

Return ONLY the JSON object, no markdown formatting or explanation.`;
}

export async function extractMemoriesFromTranscript(
  session: SessionContext,
): Promise<{ facts: string[]; preferences: string[]; tasks: string[]; techStack: string[]; summary: string } | null> {
  const transcript = loadTranscript(session.sessionDir);
  if (transcript.length === 0) return null;

  const transcriptText = transcript
    .map((t) => `Turn ${t.turn}:\nUser: ${t.userMessage}\nAssistant: ${t.assistantMessage}\nTools: ${JSON.stringify(t.toolCalls)}`)
    .join("\n\n");

  const keys = loadKeyConfig({ configDir: COMPANION_HOME, silent: true, injectEnv: true });

  let provider = "anthropic";
  let modelId = "claude-sonnet-4-20250514";

  if (keys.anthropic?.keys[0]?.key) {
    provider = "anthropic";
    modelId = "claude-sonnet-4-20250514";
  } else if (keys.openai?.keys[0]?.key) {
    provider = "openai";
    modelId = "gpt-4o";
  } else {
    console.error("[memory] No API keys available for memory extraction");
    return null;
  }

  const model = `${provider}/${modelId}`;
  const llm = createResilientClient(model);

  try {
    const response = await llm.createMessage({
      model: modelId,
      system: "You are a helpful assistant that extracts structured information from conversation transcripts.",
      messages: [{ role: "user", content: buildExtractionPrompt(transcriptText) }],
      tools: [],
      maxTokens: 2048,
    });

    const textBlock = response.content.find((b) => b.type === "text") as { type: "text"; text: string } | undefined;
    if (!textBlock) return null;

    const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const extracted = JSON.parse(jsonMatch[0]);
    return {
      facts: extracted.facts ?? [],
      preferences: extracted.preferences ?? [],
      tasks: extracted.tasks ?? [],
      techStack: extracted.tech_stack ?? [],
      summary: extracted.summary ?? "",
    };
  } catch (err) {
    console.error("[memory] Extraction failed:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function runMemoryExtraction(session: SessionContext): Promise<void> {
  console.error("[memory] Running memory extraction...");

  const extracted = await extractMemoriesFromTranscript(session);
  if (!extracted) {
    console.error("[memory] No content to extract");
    return;
  }

  const store = getMemoryStore();

  if (extracted.summary) {
    await store.write({
      memoryType: "learning",
      title: `Session ${session.sessionId} summary`,
      content: extracted.summary,
      confidence: 0.9,
      scope: "session",
      status: "active",
      sourceAuthority: 1,
      sourcePath: session.sessionDir,
    });
  }

  for (const fact of extracted.facts) {
    await store.write({
      memoryType: "fact",
      title: fact.slice(0, 80),
      content: fact,
      confidence: 0.8,
      scope: "session",
      status: "active",
      sourceAuthority: 1,
      projectId: session.projectSlug,
      sourcePath: session.sessionDir,
    });
  }

  for (const pref of extracted.preferences) {
    await store.write({
      memoryType: "preference",
      title: pref.slice(0, 80),
      content: pref,
      confidence: 0.7,
      scope: "session",
      status: "active",
      sourceAuthority: 1,
      sourcePath: session.sessionDir,
    });
  }

  const existingFacts = loadProjectFacts(session.projectPath) ?? {
    projectId: session.projectSlug,
    projectPath: session.projectPath,
    facts: [],
    techStack: [],
    lastUpdated: new Date().toISOString(),
  };

  for (const fact of extracted.facts) {
    if (!existingFacts.facts.includes(fact)) {
      existingFacts.facts.push(fact);
    }
  }

  for (const tech of extracted.techStack) {
    if (!existingFacts.techStack.includes(tech)) {
      existingFacts.techStack.push(tech);
    }
  }

  existingFacts.lastUpdated = new Date().toISOString();
  saveProjectFacts(existingFacts);

  console.error(`[memory] Extracted: ${extracted.facts.length} facts, ${extracted.preferences.length} preferences`);
}

export async function searchMemories(
  query: string,
  projectOnly = false,
  limit = 10,
): Promise<Array<{ title: string; content: string; memoryType: string; confidence: number }>> {
  const store = getMemoryStore();
  const results = await store.search(query, { maxResults: limit });

  let filtered = results.map((r) => ({
    title: r.entry.title,
    content: r.entry.content,
    memoryType: r.entry.memoryType,
    confidence: r.entry.confidence,
  }));

  if (projectOnly) {
    filtered = filtered.filter((r) => r.memoryType === "fact" || r.memoryType === "learning");
  }

  return filtered.slice(0, limit);
}

export function findOrphanedSessions(): SessionContext[] {
  const sessionsDir = join(COMPANION_HOME, "sessions");
  if (!existsSync(sessionsDir)) return [];

  let entries: string[] = [];
  try {
    entries = readdirSync(sessionsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }

  const orphaned: SessionContext[] = [];

  for (const sessionId of entries) {
    const session = loadSession(sessionId);
    if (!session) continue;

    const statePath = join(session.sessionDir, "state.json");
    if (!existsSync(statePath)) continue;

    const transcriptPath = join(session.sessionDir, "transcript.jsonl");
    if (!existsSync(transcriptPath)) continue;

    try {
      const state = JSON.parse(readFileSync(statePath, "utf-8"));
      if (state.currentTurn > 0) {
        orphaned.push(session);
      }
    } catch {
      // skip
    }
  }

  return orphaned;
}
