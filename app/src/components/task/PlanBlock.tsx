import { useState } from "react";
import { useAppStore } from "../../store/appStore";
import type { Task, PlanStep } from "../../types";
import { Button, StatusPill } from "../primitives";

export function PlanBlock({ task }: { task: Task }) {
  const approvePlan = useAppStore((s) => s.approvePlan);
  const rejectPlan = useAppStore((s) => s.rejectPlan);
  const editPlanStep = useAppStore((s) => s.editPlanStep);
  const [editing, setEditing] = useState(false);

  if (!task.plan) {
    return (
      <div className="rounded-[14px] border border-white/[0.08] bg-white/[0.03] p-6">
        <div className="flex items-center gap-2 text-[13px] text-[#A5B4FC]">
          <SparkleIcon />
          Planning...
        </div>
        <div className="mt-2 text-[12px] text-[#64748B]">
          Claude is analyzing your request and drafting a plan.
        </div>
      </div>
    );
  }

  const needsApproval = task.status === "awaiting_approval" && !task.plan.approvedAt;
  const allDone = task.plan.steps.every((s) => s.status === "done");

  return (
    <div
      className={`rounded-[14px] border bg-white/[0.03] p-6 transition-colors ${
        needsApproval ? "border-amber-400/40 shadow-[0_0_0_1px_rgba(245,158,11,0.15)]" : "border-white/[0.08]"
      }`}
    >
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <div className="text-[13px] font-semibold text-[#F1F5F9]">Plan</div>
          {task.plan.editedByUser && (
            <span className="text-[11px] text-[#64748B]">· edited</span>
          )}
          {allDone && <StatusPill status="done" />}
        </div>
        {needsApproval && (
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
              {editing ? "Done editing" : "Edit plan"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => rejectPlan(task.id)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={() => approvePlan(task.id)}>
              Approve & run
            </Button>
          </div>
        )}
      </div>
      <ol className="flex flex-col gap-2">
        {task.plan.steps.map((step, i) => (
          <StepRow
            key={step.id}
            step={step}
            index={i}
            editable={editing}
            onEdit={(updates) => editPlanStep(task.id, step.id, updates)}
          />
        ))}
      </ol>
    </div>
  );
}

function StepRow({
  step,
  index,
  editable,
  onEdit,
}: {
  step: PlanStep;
  index: number;
  editable: boolean;
  onEdit: (updates: Partial<PlanStep>) => void;
}) {
  return (
    <li className="flex items-start gap-3.5 rounded-[10px] border border-white/[0.06] bg-white/[0.02] px-4 py-3.5">
      <StepDot status={step.status} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#475569] font-code">{String(index + 1).padStart(2, "0")}</span>
          {editable ? (
            <input
              className="flex-1 bg-transparent border-b border-white/10 text-[13px] text-[#F1F5F9] outline-none focus:border-[#6366F1]/60"
              value={step.title}
              onChange={(e) => onEdit({ title: e.target.value })}
            />
          ) : (
            <div className="text-[13px] text-[#F1F5F9] truncate">{step.title}</div>
          )}
        </div>
        {step.detail && !editable && (
          <div className="text-[12px] text-[#64748B] mt-0.5 leading-snug">{step.detail}</div>
        )}
        {editable && (
          <textarea
            className="mt-1 w-full bg-transparent border border-white/10 rounded-[6px] px-2 py-1 text-[12px] text-[#94A3B8] outline-none focus:border-[#6366F1]/60 resize-none"
            rows={2}
            value={step.detail ?? ""}
            onChange={(e) => onEdit({ detail: e.target.value })}
          />
        )}
      </div>
      <StatusPill status={step.status} />
    </li>
  );
}

function StepDot({ status }: { status: PlanStep["status"] }) {
  const map: Record<PlanStep["status"], string> = {
    pending: "border-white/20",
    running: "border-[#6366F1] bg-[#6366F1]/30 animate-pulse",
    done: "border-emerald-400 bg-emerald-400",
    failed: "border-rose-400 bg-rose-400",
    skipped: "border-white/10",
    awaiting_approval: "border-amber-400 bg-amber-400/40 animate-pulse",
  };
  return <span className={`mt-1.5 w-2.5 h-2.5 rounded-full border-2 shrink-0 ${map[status]}`} />;
}

function SparkleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
    </svg>
  );
}
