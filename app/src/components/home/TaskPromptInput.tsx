import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../store/appStore";
import { Button } from "../primitives";

interface Props {
  autoFocus?: boolean;
  onSubmitted?: (taskId: string) => void;
}

export function TaskPromptInput({ autoFocus = true, onSubmitted }: Props) {
  const projects = useAppStore((s) => s.projects);
  const createTask = useAppStore((s) => s.createTask);
  const openTask = useAppStore((s) => s.openTask);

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
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [prompt]);

  const submit = () => {
    const text = prompt.trim();
    if (!text || !projectId) return;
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
    <div className="relative w-full">
      <div className="rounded-[18px] border border-white/10 bg-white/[0.04] backdrop-blur-xl shadow-[0_20px_60px_-20px_rgba(99,102,241,0.25)] transition-all duration-200 focus-within:border-[#6366F1]/50 focus-within:bg-white/[0.06] focus-within:shadow-[0_20px_60px_-10px_rgba(99,102,241,0.4)]">
        <textarea
          ref={ref}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Describe what you want to accomplish..."
          rows={1}
          className="w-full px-6 pt-6 pb-3 bg-transparent resize-none outline-none text-[17px] leading-[1.5] text-[#F1F5F9] placeholder-[#475569]"
        />
        <div className="flex items-center justify-between gap-3 px-4 pb-4 pt-1">
          <div className="flex items-center gap-2 min-w-0">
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
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-[11px] text-[#475569] font-code">⌘↵</span>
            <Button variant="primary" size="md" onClick={submit} disabled={!prompt.trim()}>
              Start task
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
