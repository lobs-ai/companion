import { useEffect, useState } from "react";
import { useAppStore } from "../store/appStore";
import { Button, Input, Modal, TextArea } from "../components/primitives";

const PRESETS: { cron: string; label: string }[] = [
  { cron: "0 8 * * 1-5", label: "Weekdays at 8 AM" },
  { cron: "0 9 * * *", label: "Every day at 9 AM" },
  { cron: "0 10 * * 1", label: "Mondays at 10 AM" },
  { cron: "0 * * * *", label: "Every hour" },
];

export function RoutineEditor() {
  const show = useAppStore((s) => s.ui.showRoutineEditor);
  const routineId = useAppStore((s) => s.ui.routineEditorId);
  const close = useAppStore((s) => s.setShowRoutineEditor);
  const projects = useAppStore((s) => s.projects);
  const routines = useAppStore((s) => s.routines);
  const activeProjectId = useAppStore((s) => s.ui.activeProjectId);
  const createRoutine = useAppStore((s) => s.createRoutine);
  const updateRoutine = useAppStore((s) => s.updateRoutine);
  const deleteRoutine = useAppStore((s) => s.deleteRoutine);

  const existing = routineId ? routines[routineId] : undefined;

  const projectList = Object.values(projects);
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState(activeProjectId ?? projectList[0]?.id ?? "");
  const [prompt, setPrompt] = useState("");
  const [cron, setCron] = useState("0 9 * * *");
  const [autoApprove, setAutoApprove] = useState(false);

  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setProjectId(existing.projectId);
      setPrompt(existing.promptTemplate);
      setCron(existing.cron);
      setAutoApprove(existing.autoApprovePlan);
    } else {
      setTitle("");
      setProjectId(activeProjectId ?? projectList[0]?.id ?? "");
      setPrompt("");
      setCron("0 9 * * *");
      setAutoApprove(false);
    }
  }, [existing, show, activeProjectId]); // eslint-disable-line

  if (!show) return null;

  const save = () => {
    if (!title.trim() || !prompt.trim() || !projectId) return;
    if (existing) {
      updateRoutine(existing.id, {
        title: title.trim(),
        projectId,
        promptTemplate: prompt.trim(),
        cron,
        autoApprovePlan: autoApprove,
      });
    } else {
      createRoutine({
        title: title.trim(),
        projectId,
        promptTemplate: prompt.trim(),
        cron,
        autoApprovePlan: autoApprove,
        enabled: true,
      });
    }
    close(false);
  };

  return (
    <Modal onClose={() => close(false)} width={560}>
      <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
        <div className="text-[14px] font-semibold text-[#F1F5F9]">
          {existing ? "Edit routine" : "New routine"}
        </div>
        <button
          onClick={() => close(false)}
          className="text-[#64748B] hover:text-[#F1F5F9] text-[18px] leading-none"
        >
          ×
        </button>
      </div>
      <div className="px-5 py-5 flex flex-col gap-4 max-h-[70vh] overflow-y-auto">
        <Field label="Title">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Morning briefing"
            autoFocus
          />
        </Field>

        <Field label="Project">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="w-full h-9 bg-white/5 border border-white/10 rounded-[8px] text-[13px] text-[#F1F5F9] px-3 outline-none focus:border-[#6366F1]/60"
          >
            {projectList.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#0F0F17]">
                {p.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Prompt template" hint="What should Claude do each run?">
          <TextArea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={4}
            placeholder="Summarize yesterday's commits and today's open tasks."
          />
        </Field>

        <Field label="Schedule">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.cron}
                  onClick={() => setCron(p.cron)}
                  className={`px-2.5 h-7 text-[12px] rounded-[6px] border transition-colors ${
                    cron === p.cron
                      ? "border-[#6366F1]/50 bg-[#6366F1]/15 text-[#A5B4FC]"
                      : "border-white/10 bg-white/5 text-[#94A3B8] hover:bg-white/10"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Input
              value={cron}
              onChange={(e) => setCron(e.target.value)}
              placeholder="0 9 * * *"
              className="font-code"
            />
          </div>
        </Field>

        <Field label="Approval policy">
          <div className="flex flex-col gap-1.5">
            <RadioRow
              selected={autoApprove}
              onSelect={() => setAutoApprove(true)}
              title="Auto-approve plan"
              desc="Claude runs the task without waiting on plan approval. Consequential tool calls still prompt."
            />
            <RadioRow
              selected={!autoApprove}
              onSelect={() => setAutoApprove(false)}
              title="Require approval"
              desc="Each run pauses with a plan for you to approve before executing."
            />
          </div>
        </Field>
      </div>
      <div className="px-5 py-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
        {existing ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              deleteRoutine(existing.id);
              close(false);
            }}
          >
            Delete routine
          </Button>
        ) : (
          <div />
        )}
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={save}
            disabled={!title.trim() || !prompt.trim() || !projectId}
          >
            {existing ? "Save changes" : "Create routine"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1.5">
        <label className="text-[11px] uppercase tracking-wider text-[#64748B]">{label}</label>
        {hint && <span className="text-[11px] text-[#475569]">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function RadioRow({
  selected,
  onSelect,
  title,
  desc,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  desc: string;
}) {
  return (
    <button
      onClick={onSelect}
      className={`flex items-start gap-3 px-3 py-2.5 rounded-[10px] border text-left transition-colors ${
        selected
          ? "border-[#6366F1]/50 bg-[#6366F1]/10"
          : "border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.04]"
      }`}
    >
      <span
        className={`mt-1 w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
          selected ? "border-[#6366F1] bg-[#6366F1]" : "border-white/20"
        }`}
      />
      <div>
        <div className="text-[13px] text-[#F1F5F9]">{title}</div>
        <div className="text-[11.5px] text-[#64748B] mt-0.5">{desc}</div>
      </div>
    </button>
  );
}
