import { useAppStore } from "../../store/appStore";
import { Button, Pill, StatusPill } from "../primitives";
import { describeCron, relativeTime } from "../../lib/format";

export function RoutinesTab({ projectId }: { projectId: string }) {
  const routines = useAppStore((s) => s.routines);
  const setShowRoutineEditor = useAppStore((s) => s.setShowRoutineEditor);
  const updateRoutine = useAppStore((s) => s.updateRoutine);
  const deleteRoutine = useAppStore((s) => s.deleteRoutine);

  const list = Object.values(routines).filter((r) => r.projectId === projectId);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="text-[12px] text-[#64748B]">
          Scheduled tasks. Each run creates a fresh Task with the same prompt.
        </div>
        <Button size="sm" variant="primary" onClick={() => setShowRoutineEditor(true)}>
          + New routine
        </Button>
      </div>

      {list.length === 0 ? (
        <div className="text-[13px] text-[#64748B] py-16 text-center border border-dashed border-white/10 rounded-[12px]">
          No routines yet. Schedule a task to have Claude work on it automatically.
        </div>
      ) : (
        <div className="rounded-[12px] border border-white/[0.08] overflow-hidden">
          {list.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-4 px-5 py-4 border-b border-white/[0.04] last:border-0 hover:bg-white/[0.02]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <div className="text-[13px] text-[#F1F5F9] font-medium truncate">{r.title}</div>
                  {r.autoApprovePlan ? (
                    <Pill tone="indigo">auto-approve</Pill>
                  ) : (
                    <Pill tone="amber">needs approval</Pill>
                  )}
                  {!r.enabled && <StatusPill status="paused" />}
                </div>
                <div className="text-[11.5px] text-[#64748B] truncate mt-0.5">
                  {describeCron(r.cron)}
                  {r.nextRunAt && <> · next {relativeTime(r.nextRunAt)}</>}
                  {r.lastRunAt && <> · last {relativeTime(r.lastRunAt)}</>}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updateRoutine(r.id, { enabled: !r.enabled })}
                >
                  {r.enabled ? "Pause" : "Enable"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowRoutineEditor(true, r.id)}>
                  Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => deleteRoutine(r.id)}>
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
