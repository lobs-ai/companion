import { useAppStore } from "../store/appStore";
import { ProjectRail } from "../components/project/ProjectRail";
import { TasksTab } from "../components/project/TasksTab";
import { FilesTab } from "../components/project/FilesTab";
import { DocumentsTab } from "../components/project/DocumentsTab";
import { InstructionsEditor } from "../components/project/InstructionsEditor";
import { RoutinesTab } from "../components/project/RoutinesTab";
import { MemoryTab } from "../components/project/MemoryTab";
import { Button } from "../components/primitives";
import type { UIState } from "../types";

const TABS: { key: UIState["projectTab"]; label: string }[] = [
  { key: "tasks", label: "Tasks" },
  { key: "documents", label: "Documents" },
  { key: "files", label: "Files" },
  { key: "instructions", label: "Instructions" },
  { key: "routines", label: "Routines" },
  { key: "memory", label: "Memory" },
];

export function ProjectView() {
  const projectId = useAppStore((s) => s.ui.activeProjectId);
  const project = useAppStore((s) => (projectId ? s.projects[projectId] : undefined));
  const tab = useAppStore((s) => s.ui.projectTab);
  const setTab = useAppStore((s) => s.setProjectTab);
  const setShowNewTaskModal = useAppStore((s) => s.setShowNewTaskModal);

  if (!project) {
    return (
      <div className="flex h-full">
        <ProjectRail />
        <div className="flex-1 flex items-center justify-center text-[#64748B] text-[13px]">
          No project selected.
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-w-0 min-h-0 overflow-hidden">
      <ProjectRail />
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Header */}
        <header className="px-10 pt-7 pb-0 border-b border-white/[0.06] bg-[#0A0A0F] shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-[10px] flex items-center justify-center text-[16px] font-semibold shrink-0"
                style={{
                  background: `${project.color ?? "#6366F1"}22`,
                  color: project.color ?? "#6366F1",
                  border: `1px solid ${project.color ?? "#6366F1"}55`,
                }}
              >
                {project.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-[18px] font-semibold text-[#F1F5F9] truncate">{project.name}</div>
                <div className="text-[11.5px] text-[#64748B] font-code truncate">{project.rootPath}</div>
              </div>
            </div>
            <Button size="sm" variant="primary" onClick={() => setShowNewTaskModal(true)}>
              + New task
            </Button>
          </div>
          {project.description && (
            <div className="text-[12.5px] text-[#94A3B8] mt-3 max-w-3xl">{project.description}</div>
          )}
          <div className="flex items-center gap-2 mt-6 -mb-px">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-4 py-3 text-[13px] font-medium border-b-2 transition-colors ${
                  tab === t.key
                    ? "border-[#6366F1] text-[#F1F5F9]"
                    : "border-transparent text-[#64748B] hover:text-[#F1F5F9]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-10 py-8">
          <div className="max-w-[1080px] w-full mx-auto">
            {tab === "tasks" && <TasksTab projectId={project.id} />}
            {tab === "documents" && <DocumentsTab project={project} />}
            {tab === "files" && <FilesTab project={project} />}
            {tab === "instructions" && <InstructionsEditor project={project} />}
            {tab === "routines" && <RoutinesTab projectId={project.id} />}
            {tab === "memory" && <MemoryTab project={project} />}
          </div>
        </div>
      </div>
    </div>
  );
}
