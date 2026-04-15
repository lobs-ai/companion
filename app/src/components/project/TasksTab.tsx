import { useAppStore } from "../../store/appStore";
import { StatusPill } from "../primitives";
import { relativeTime } from "../../lib/format";

export function TasksTab({ projectId }: { projectId: string }) {
  const tasks = useAppStore((s) => s.tasks);
  const openTask = useAppStore((s) => s.openTask);

  const list = Object.values(tasks)
    .filter((t) => t.projectId === projectId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  if (list.length === 0) {
    return (
      <div className="text-[13px] text-[#64748B] py-16 text-center border border-dashed border-white/10 rounded-[12px]">
        No tasks in this project yet. Start one from the Home screen or press ⌘N.
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {list.map((t) => {
        const steps = t.plan?.steps.length ?? 0;
        const done = t.plan?.steps.filter((s) => s.status === "done").length ?? 0;
        const pct = steps === 0 ? 0 : (done / steps) * 100;
        return (
          <button
            key={t.id}
            onClick={() => openTask(t.id)}
            className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/[0.05] hover:bg-white/[0.03] text-left transition-colors"
          >
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] text-[#F1F5F9] font-medium truncate">{t.title}</div>
              <div className="text-[11.5px] text-[#64748B] truncate mt-0.5">{t.prompt}</div>
            </div>
            <div className="shrink-0 flex items-center gap-3">
              {steps > 0 && (
                <div className="w-24 h-1 bg-white/5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#6366F1] transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )}
              <div className="text-[11px] text-[#475569] w-20 text-right">
                {relativeTime(t.updatedAt)}
              </div>
              <StatusPill status={t.status} />
            </div>
          </button>
        );
      })}
    </div>
  );
}
