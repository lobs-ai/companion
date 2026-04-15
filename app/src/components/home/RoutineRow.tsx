import { useAppStore } from "../../store/appStore";
import type { Routine } from "../../types";
import { Pill } from "../primitives";
import { describeCron, relativeTime } from "../../lib/format";

export function RoutineRow({ routine }: { routine: Routine }) {
  const project = useAppStore((s) => s.projects[routine.projectId]);
  const setShowRoutineEditor = useAppStore((s) => s.setShowRoutineEditor);

  return (
    <div
      onClick={() => setShowRoutineEditor(true, routine.id)}
      className="group flex items-center justify-between gap-4 px-4 py-3.5 rounded-[10px] border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/[0.1] transition-colors cursor-pointer"
    >
      <div className="min-w-0 flex items-center gap-3">
        <div className="text-[#A5B4FC]">
          <ClockIcon />
        </div>
        <div className="min-w-0">
          <div className="text-[13px] text-[#F1F5F9] truncate">{routine.title}</div>
          <div className="text-[11px] text-[#64748B] truncate">
            {describeCron(routine.cron)}
            {project && <> · {project.name}</>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {routine.autoApprovePlan ? (
          <Pill tone="indigo">auto</Pill>
        ) : (
          <Pill tone="amber">approval</Pill>
        )}
        {routine.nextRunAt && (
          <span className="text-[11px] text-[#64748B]">
            next {relativeTime(routine.nextRunAt)}
          </span>
        )}
      </div>
    </div>
  );
}

function ClockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" strokeLinecap="round" />
    </svg>
  );
}
