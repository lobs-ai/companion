import { useAppStore } from "../../store/appStore";
import type { Project } from "../../types";
import { Card } from "../primitives";
import { relativeTime } from "../../lib/format";

export function ProjectCard({ project }: { project: Project }) {
  const openProject = useAppStore((s) => s.openProject);
  const tasks = useAppStore((s) => s.tasks);
  const activeCount = Object.values(tasks).filter(
    (t) => t.projectId === project.id && (t.status === "running" || t.status === "awaiting_approval")
  ).length;

  return (
    <Card interactive onClick={() => openProject(project.id)} className="flex flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <div
          className="w-8 h-8 rounded-[8px] flex items-center justify-center text-[13px] font-semibold"
          style={{
            background: `${project.color ?? "#6366F1"}22`,
            color: project.color ?? "#6366F1",
            border: `1px solid ${project.color ?? "#6366F1"}55`,
          }}
        >
          {project.name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-[#F1F5F9] truncate">{project.name}</div>
          <div className="text-[11px] text-[#64748B] truncate font-code">{project.rootPath}</div>
        </div>
      </div>
      <div className="flex items-center justify-between text-[11px] text-[#475569]">
        <span>Last active {relativeTime(project.lastActiveAt)}</span>
        {activeCount > 0 && (
          <span className="text-[#A5B4FC]">{activeCount} active</span>
        )}
      </div>
    </Card>
  );
}
