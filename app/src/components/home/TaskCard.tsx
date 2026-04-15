import { useAppStore } from "../../store/appStore";
import type { Task } from "../../types";
import { Card, StatusPill } from "../primitives";
import { relativeTime } from "../../lib/format";

export function TaskCard({ task }: { task: Task }) {
  const project = useAppStore((s) => s.projects[task.projectId]);
  const openTask = useAppStore((s) => s.openTask);

  return (
    <Card interactive onClick={() => openTask(task.id)} className="flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[13px] font-medium text-[#F1F5F9] truncate">{task.title}</div>
          {project && (
            <div className="flex items-center gap-1.5 mt-1">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: project.color ?? "#6366F1" }}
              />
              <span className="text-[11px] text-[#64748B]">{project.name}</span>
            </div>
          )}
        </div>
        <StatusPill status={task.status} />
      </div>
      <div className="flex items-center justify-between text-[11px] text-[#475569]">
        <span>{relativeTime(task.updatedAt)}</span>
        {task.plan && (
          <span>
            {task.plan.steps.filter((s) => s.status === "done").length}/{task.plan.steps.length} steps
          </span>
        )}
      </div>
    </Card>
  );
}
