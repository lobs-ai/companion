import { useEffect, useState } from "react";
import { useAppStore } from "../store/appStore";

const COLORS = ["#6366F1", "#10B981", "#F59E0B", "#EF4444", "#06B6D4", "#A855F7"];

export function NewProjectModal() {
  const show = useAppStore((s) => s.ui.showNewProjectModal);
  const setShow = useAppStore((s) => s.setShowNewProjectModal);
  const createProject = useAppStore((s) => s.createProject);
  const openProject = useAppStore((s) => s.openProject);

  const [name, setName] = useState("");
  const [rootPath, setRootPath] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(COLORS[0]);

  useEffect(() => {
    if (show) {
      setName("");
      setRootPath("");
      setDescription("");
      setColor(COLORS[0]);
    }
  }, [show]);

  if (!show) return null;

  const canSubmit = name.trim().length > 0 && rootPath.trim().length > 0;

  const pickFolder = async () => {
    try {
      const modName = "@tauri-apps/plugin-dialog";
      const mod = (await import(/* @vite-ignore */ modName)) as {
        open: (opts: { directory?: boolean; multiple?: boolean }) => Promise<string | string[] | null>;
      };
      const sel = await mod.open({ directory: true, multiple: false });
      if (typeof sel === "string") {
        setRootPath(sel);
        if (!name.trim()) {
          const parts = sel.split("/").filter(Boolean);
          setName(parts[parts.length - 1] ?? "");
        }
      }
    } catch {
      // Dialog plugin not installed — fall back to manual entry.
    }
  };

  const submit = () => {
    if (!canSubmit) return;
    const p = createProject({
      name: name.trim(),
      rootPath: rootPath.trim(),
      description: description.trim() || undefined,
      instructions: "",
      color,
      filesWatched: [],
    });
    setShow(false);
    openProject(p.id);
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={() => setShow(false)}
    >
      <div
        className="glass rounded-2xl w-[480px] shadow-2xl border border-white/10 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#F1F5F9]">New project</h2>
          <button onClick={() => setShow(false)} className="text-[#64748B] hover:text-[#F1F5F9]">
            ✕
          </button>
        </div>
        <div className="p-6 flex flex-col gap-4">
          <label className="flex flex-col gap-2">
            <span className="text-[11.5px] uppercase tracking-[0.14em] text-[#64748B] font-medium">
              Name
            </span>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-project"
              className="input"
            />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-[11.5px] uppercase tracking-[0.14em] text-[#64748B] font-medium">
              Root path
            </span>
            <div className="flex gap-2">
              <input
                value={rootPath}
                onChange={(e) => setRootPath(e.target.value)}
                placeholder="/Users/you/code/my-project"
                className="input font-mono"
              />
              <button
                onClick={pickFolder}
                className="px-3 py-1.5 text-[12px] text-[#94A3B8] hover:text-[#F1F5F9] bg-white/5 hover:bg-white/10 rounded-[7px] shrink-0"
              >
                Browse…
              </button>
            </div>
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-[11.5px] uppercase tracking-[0.14em] text-[#64748B] font-medium">
              Description (optional)
            </span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this project?"
              className="input"
            />
          </label>
          <div className="flex flex-col gap-2">
            <span className="text-[11.5px] uppercase tracking-[0.14em] text-[#64748B] font-medium">
              Color
            </span>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition ${
                    color === c ? "border-white/80" : "border-transparent"
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="px-6 py-3 border-t border-white/10 flex items-center justify-end gap-2">
          <button
            onClick={() => setShow(false)}
            className="px-3 py-1.5 text-[12.5px] text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!canSubmit}
            className="px-4 py-1.5 bg-[#6366F1] disabled:bg-[#6366F1]/30 hover:bg-[#5457d4] text-white rounded-[8px] text-[12.5px] font-medium transition-colors"
          >
            Create project
          </button>
        </div>
      </div>
    </div>
  );
}
