import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../store/appStore";
import { Button } from "../primitives";

interface Props {
  autoFocus?: boolean;
  onSubmitted?: (taskId: string) => void;
}

export function TaskPromptInput({ autoFocus = true, onSubmitted }: Props) {
  const projects = useAppStore((s) => s.projects);
  const bridgeConnected = useAppStore((s) => s.bridgeConnected);
  const createTask = useAppStore((s) => s.createTask);
  const openTask = useAppStore((s) => s.openTask);
  const setShowNewProjectModal = useAppStore((s) => s.setShowNewProjectModal);

  const projectList = Object.values(projects).sort(
    (a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
  );

  const [prompt, setPrompt] = useState("");
  const [projectId, setProjectId] = useState(projectList[0]?.id ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    // Keep a valid project selected as the project list changes.
    if (!projectId && projectList[0]?.id) setProjectId(projectList[0].id);
    if (projectId && !projects[projectId] && projectList[0]?.id) {
      setProjectId(projectList[0].id);
    }
  }, [projectId, projects, projectList]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [prompt]);

  const hasProjects = projectList.length > 0;

  const submit = () => {
    const text = prompt.trim();
    if (!text) return;
    if (!hasProjects) {
      setShowNewProjectModal(true);
      return;
    }
    if (!projectId) return;
    const task = createTask(text, projectId);
    setPrompt("");
    openTask(task.id);
    onSubmitted?.(task.id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="relative w-full flex flex-col gap-2">
      <div className="rounded-[18px] border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_20px_60px_-20px_rgba(99,102,241,0.25)] transition-all duration-200 focus-within:border-[#6366F1]/50 focus-within:bg-white/[0.06] focus-within:shadow-[0_20px_60px_-10px_rgba(99,102,241,0.4)]">
        <textarea
          ref={ref}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            hasProjects
              ? "Describe what you want to accomplish..."
              : "Create a project first — then describe what you want to do."
          }
          rows={1}
          className="w-full px-6 pt-6 pb-3 bg-transparent resize-none outline-none text-[17px] leading-[1.5] text-[#F1F5F9] placeholder-[#475569]"
        />
        <div className="flex items-center justify-between gap-3 px-4 pb-4 pt-1">
          <div className="flex items-center gap-2 min-w-0">
            {hasProjects ? (
              <>
                <span className="text-[11px] text-[#64748B] px-1">in</span>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="h-8 bg-white/5 border border-white/10 rounded-[7px] text-[12.5px] text-[#F1F5F9] px-2.5 outline-none hover:bg-white/10 focus:border-[#6366F1]/60 max-w-[220px] truncate"
                >
                  {projectList.map((p) => (
                    <option key={p.id} value={p.id} className="bg-[#0F0F17]">
                      {p.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <button
                onClick={() => setShowNewProjectModal(true)}
                className="text-[12px] text-[#6366F1] hover:text-[#818CF8] underline"
              >
                + Create project
              </button>
            )}
            {!bridgeConnected && (
              <span
                className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-medium text-[#F59E0B] border border-[#F59E0B]/30 bg-[#F59E0B]/10"
                title="The runtime isn't connected — tasks will simulate locally for preview only."
              >
                Demo mode
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[11px] text-[#475569] font-code">⌘↵</span>
            <Button
              variant="primary"
              size="md"
              onClick={submit}
              disabled={!prompt.trim()}
            >
              {hasProjects ? "Start task" : "Set up project"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
