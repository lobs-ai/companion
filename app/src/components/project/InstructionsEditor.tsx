import { useEffect, useState } from "react";
import { useAppStore } from "../../store/appStore";
import type { Project } from "../../types";
import { Button } from "../primitives";

export function InstructionsEditor({ project }: { project: Project }) {
  const updateProject = useAppStore((s) => s.updateProject);
  const [text, setText] = useState(project.instructions);
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    setText(project.instructions);
    setSaved(true);
  }, [project.id, project.instructions]);

  const dirty = text !== project.instructions;

  const save = () => {
    updateProject(project.id, { instructions: text });
    setSaved(true);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="text-[12px] text-[#64748B]">
          Instructions for this project. Claude reads these at the start of every task — treat them as{" "}
          <span className="font-code text-[#A5B4FC]">AGENTS.md</span> for this workspace.
        </div>
        <div className="flex items-center gap-2">
          {dirty && <span className="text-[11px] text-amber-300">Unsaved</span>}
          {!dirty && saved && <span className="text-[11px] text-[#475569]">Saved</span>}
          <Button size="sm" variant="primary" onClick={save} disabled={!dirty}>
            Save
          </Button>
        </div>
      </div>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        spellCheck={false}
        className="w-full min-h-[380px] font-code text-[13px] leading-[1.65] text-[#E2E8F0] bg-[#05050A] border border-white/[0.08] rounded-[10px] px-4 py-3 outline-none resize-y focus:border-[#6366F1]/50"
      />
    </div>
  );
}
