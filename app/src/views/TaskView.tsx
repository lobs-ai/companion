import { useAppStore } from "../store/appStore";
import { Button, StatusPill } from "../components/primitives";
import { PlanBlock } from "../components/task/PlanBlock";
import { ActivityStream } from "../components/task/ActivityStream";
import { ChatThread } from "../components/task/ChatThread";
import { ArtifactsSidebar } from "../components/task/ArtifactsSidebar";
import { ArtifactViewer } from "../components/task/ArtifactViewer";
import { DiffViewer } from "../components/task/DiffViewer";
import { relativeTime } from "../lib/format";

export function TaskView() {
  const taskId = useAppStore((s) => s.ui.activeTaskId);
  const task = useAppStore((s) => (taskId ? s.tasks[taskId] : undefined));
  const project = useAppStore((s) => (task ? s.projects[task.projectId] : undefined));
  const artifactsCollapsed = useAppStore((s) => s.ui.artifactsSidebarCollapsed);
  const toggleArtifacts = useAppStore((s) => s.toggleArtifactsSidebar);
  const openHome = useAppStore((s) => s.openHome);
  const openProject = useAppStore((s) => s.openProject);
  const pauseTask = useAppStore((s) => s.pauseTask);
  const resumeTask = useAppStore((s) => s.resumeTask);
  const cancelTask = useAppStore((s) => s.cancelTask);

  if (!task) {
    return (
      <div className="h-full flex items-center justify-center text-[#64748B] text-[13px]">
        Task not found.
        <button onClick={openHome} className="ml-2 underline">Back to home</button>
      </div>
    );
  }

  const canPause = task.status === "running";
  const canResume = task.status === "paused";
  const canCancel = ["planning", "awaiting_approval", "running", "paused"].includes(task.status);

  return (
    <div className="flex flex-1 min-w-0 min-h-0 overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Header */}
        <header className="px-8 py-5 border-b border-white/[0.06] bg-[#0A0A0F]/80 backdrop-blur-xl flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <button
              onClick={openHome}
              className="text-[#64748B] hover:text-[#F1F5F9] transition-colors text-[12px] shrink-0"
            >
              ← Home
            </button>
            <span className="text-[#334155]">/</span>
            {project && (
              <>
                <button
                  onClick={() => openProject(project.id)}
                  className="text-[#64748B] hover:text-[#F1F5F9] transition-colors text-[12px] shrink-0 flex items-center gap-1.5"
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: project.color ?? "#6366F1" }} />
                  {project.name}
                </button>
                <span className="text-[#334155]">/</span>
              </>
            )}
            <div className="min-w-0">
              <div className="text-[15px] font-semibold text-[#F1F5F9] truncate">{task.title}</div>
              <div className="text-[11px] text-[#475569]">
                Created {relativeTime(task.createdAt)} · Updated {relativeTime(task.updatedAt)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StatusPill status={task.status} />
            {canPause && (
              <Button size="sm" variant="ghost" onClick={() => pauseTask(task.id)}>
                Pause
              </Button>
            )}
            {canResume && (
              <Button size="sm" variant="ghost" onClick={() => resumeTask(task.id)}>
                Resume
              </Button>
            )}
            {canCancel && (
              <Button size="sm" variant="ghost" onClick={() => cancelTask(task.id)}>
                Cancel
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={toggleArtifacts}>
              {artifactsCollapsed ? "Show artifacts" : "Hide artifacts"}
            </Button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex justify-center">
          <div className="w-full max-w-[860px] px-10 py-10 flex flex-col gap-8">
            <PlanBlock task={task} />
            <div>
              <div className="text-[11px] uppercase tracking-wide text-[#475569] mb-3 px-0.5">Activity</div>
              <ActivityStream task={task} />
            </div>
          </div>
        </div>

        <ChatThread task={task} />
      </div>

      {!artifactsCollapsed && <ArtifactsSidebar task={task} />}
      <ArtifactViewer />
      <DiffViewer />
    </div>
  );
}
