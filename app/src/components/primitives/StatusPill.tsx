import type { StepStatus, TaskStatus } from "../../types";
import { Pill } from "./Pill";

function labelFor(status: TaskStatus | StepStatus): string {
  switch (status) {
    case "planning":
      return "Planning";
    case "awaiting_approval":
      return "Awaiting approval";
    case "running":
      return "Running";
    case "paused":
      return "Paused";
    case "done":
      return "Done";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    case "pending":
      return "Pending";
    case "skipped":
      return "Skipped";
  }
}

function toneFor(status: TaskStatus | StepStatus) {
  switch (status) {
    case "planning":
      return { tone: "violet" as const, pulse: true };
    case "awaiting_approval":
      return { tone: "amber" as const, pulse: true };
    case "running":
      return { tone: "indigo" as const, pulse: true };
    case "paused":
      return { tone: "slate" as const, pulse: false };
    case "done":
      return { tone: "emerald" as const, pulse: false };
    case "failed":
      return { tone: "rose" as const, pulse: false };
    case "cancelled":
      return { tone: "slate" as const, pulse: false };
    case "pending":
      return { tone: "neutral" as const, pulse: false };
    case "skipped":
      return { tone: "neutral" as const, pulse: false };
  }
}

export function StatusPill({ status }: { status: TaskStatus | StepStatus }) {
  const { tone, pulse } = toneFor(status);
  return (
    <Pill tone={tone} dot pulse={pulse}>
      {labelFor(status)}
    </Pill>
  );
}
