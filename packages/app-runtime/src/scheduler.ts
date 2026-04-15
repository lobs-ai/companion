/**
 * Routine scheduler — minimal cron runner.
 *
 * We don't depend on a cron library. Supported cron shapes are a subset:
 *   "m h dom mon dow"
 *   - Each field may be "*", a number, "m,n", "a-b", or a step like "slash-n".
 * Good enough for hourly/daily/weekly patterns. Tick once per minute.
 */

import type { RoutineRecord } from "./task-protocol.js";
import { listRoutines, saveRoutine } from "./task-store.js";

export interface ScheduledRun {
  routine: RoutineRecord;
  firedAt: Date;
}

export class RoutineScheduler {
  private timer?: NodeJS.Timeout;
  constructor(private onFire: (run: ScheduledRun) => void | Promise<void>) {}

  start(): void {
    // Initialize nextRunAt for routines that don't have one yet.
    for (const r of listRoutines()) {
      if (!r.nextRunAt && r.enabled) {
        const next = nextFireTime(r.cron, new Date());
        if (next) saveRoutine({ ...r, nextRunAt: next.toISOString() });
      }
    }
    this.tick();
    this.timer = setInterval(() => this.tick(), 60_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private async tick(): Promise<void> {
    const now = new Date();
    for (const r of listRoutines()) {
      if (!r.enabled) continue;
      const next = r.nextRunAt ? new Date(r.nextRunAt) : null;
      if (!next || next <= now) {
        try {
          await this.onFire({ routine: r, firedAt: now });
        } catch (err) {
          console.error(`[scheduler] routine ${r.id} failed:`, err);
        }
        const after = nextFireTime(r.cron, new Date(now.getTime() + 60_000));
        saveRoutine({
          ...r,
          lastRunAt: now.toISOString(),
          nextRunAt: after?.toISOString(),
        });
      }
    }
  }
}

// ── cron evaluator ──

interface FieldSpec {
  values: Set<number>;
}

function parseField(field: string, min: number, max: number): FieldSpec {
  const values = new Set<number>();
  for (const part of field.split(",")) {
    if (part === "*") {
      for (let v = min; v <= max; v++) values.add(v);
      continue;
    }
    const stepMatch = /^(.*)\/(\d+)$/.exec(part);
    if (stepMatch) {
      const base = stepMatch[1];
      const step = Number(stepMatch[2]);
      const [lo, hi] = base === "*" ? [min, max] : rangeFromExpr(base, min, max);
      for (let v = lo; v <= hi; v += step) values.add(v);
      continue;
    }
    const [lo, hi] = rangeFromExpr(part, min, max);
    for (let v = lo; v <= hi; v++) values.add(v);
  }
  return { values };
}

function rangeFromExpr(expr: string, min: number, max: number): [number, number] {
  if (expr.includes("-")) {
    const [a, b] = expr.split("-").map(Number);
    return [Math.max(a, min), Math.min(b, max)];
  }
  const n = Number(expr);
  if (Number.isNaN(n)) return [min, max];
  return [n, n];
}

export function nextFireTime(cron: string, from: Date): Date | null {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const [m, h, dom, mon, dow] = parts;
  let minutes: FieldSpec, hours: FieldSpec, doms: FieldSpec, mons: FieldSpec, dows: FieldSpec;
  try {
    minutes = parseField(m, 0, 59);
    hours = parseField(h, 0, 23);
    doms = parseField(dom, 1, 31);
    mons = parseField(mon, 1, 12);
    dows = parseField(dow, 0, 6);
  } catch {
    return null;
  }

  const cursor = new Date(from.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  for (let i = 0; i < 60 * 24 * 366; i++) {
    if (
      minutes.values.has(cursor.getMinutes()) &&
      hours.values.has(cursor.getHours()) &&
      doms.values.has(cursor.getDate()) &&
      mons.values.has(cursor.getMonth() + 1) &&
      dows.values.has(cursor.getDay())
    ) {
      return cursor;
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }
  return null;
}
