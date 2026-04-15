import { useEffect, useMemo, useRef, useState } from "react";
import { useAppStore } from "../../store/appStore";
import type { Project, Document } from "../../types";
import { Button, Markdown } from "../primitives";
import { relativeTime } from "../../lib/format";

export function DocumentsTab({ project }: { project: Project }) {
  const docs = project.documents ?? [];
  const createDocument = useAppStore((s) => s.createDocument);
  const updateDocument = useAppStore((s) => s.updateDocument);
  const deleteDocument = useAppStore((s) => s.deleteDocument);

  const sorted = useMemo(
    () => [...docs].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [docs],
  );
  const [activeId, setActiveId] = useState<string | undefined>(sorted[0]?.id);
  useEffect(() => {
    if (!activeId && sorted.length > 0) setActiveId(sorted[0].id);
    if (activeId && !sorted.find((d) => d.id === activeId)) {
      setActiveId(sorted[0]?.id);
    }
  }, [activeId, sorted]);

  const active = sorted.find((d) => d.id === activeId);

  const onNew = () => {
    const doc = createDocument(project.id);
    setActiveId(doc.id);
  };

  return (
    <div className="flex gap-4 h-[calc(100vh-240px)] min-h-[480px]">
      {/* Sidebar */}
      <aside className="w-[240px] shrink-0 flex flex-col rounded-[12px] border border-white/[0.08] bg-white/[0.02] overflow-hidden">
        <div className="px-3 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
          <div className="text-[11px] uppercase tracking-wider text-[#475569]">Docs</div>
          <Button size="sm" variant="ghost" onClick={onNew}>
            + New
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {sorted.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-[#64748B]">
              No documents yet.
            </div>
          ) : (
            sorted.map((d) => (
              <button
                key={d.id}
                onClick={() => setActiveId(d.id)}
                className={`w-full text-left px-3 py-2.5 border-b border-white/[0.04] transition-colors ${
                  activeId === d.id ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                }`}
              >
                <div className="text-[12.5px] text-[#F1F5F9] truncate">{d.title}</div>
                <div className="text-[10.5px] text-[#475569] mt-0.5">
                  {relativeTime(d.updatedAt)}
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      {/* Editor/preview */}
      <div className="flex-1 min-w-0 min-h-0 rounded-[12px] border border-white/[0.08] bg-white/[0.02] overflow-hidden flex flex-col">
        {active ? (
          <DocumentEditor
            key={active.id}
            doc={active}
            onChange={(u) => updateDocument(project.id, active.id, u)}
            onDelete={() => {
              deleteDocument(project.id, active.id);
              setActiveId(sorted.find((d) => d.id !== active.id)?.id);
            }}
          />
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-3">
            <div className="text-[14px] text-[#94A3B8]">No document selected</div>
            <div className="text-[12px] text-[#64748B] max-w-md">
              Documents are persistent notes scoped to this project. Claude can read and update
              them during tasks.
            </div>
            <Button size="md" variant="primary" onClick={onNew}>
              + Create document
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function DocumentEditor({
  doc,
  onChange,
  onDelete,
}: {
  doc: Document;
  onChange: (updates: Partial<Document>) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [mode, setMode] = useState<"edit" | "preview" | "split">("split");
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setTitle(doc.title);
    setContent(doc.content);
  }, [doc.id]); // eslint-disable-line

  const scheduleSave = (t: string, c: string) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      onChange({ title: t, content: c });
    }, 400);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-3">
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            scheduleSave(e.target.value, content);
          }}
          className="flex-1 bg-transparent outline-none text-[15px] font-semibold text-[#F1F5F9] px-1"
          placeholder="Untitled"
        />
        <div className="flex items-center gap-1">
          <ModeToggle mode={mode} setMode={setMode} />
          <Button size="sm" variant="ghost" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {mode !== "preview" && (
          <textarea
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              scheduleSave(title, e.target.value);
            }}
            spellCheck={false}
            className="flex-1 min-w-0 font-code text-[13px] leading-[1.7] text-[#E2E8F0] bg-[#05050A] outline-none resize-none px-5 py-4"
          />
        )}
        {mode === "split" && <div className="w-px bg-white/[0.06]" />}
        {mode !== "edit" && (
          <div className="flex-1 min-w-0 overflow-y-auto px-6 py-5">
            <Markdown source={content} />
          </div>
        )}
      </div>
    </div>
  );
}

function ModeToggle({
  mode,
  setMode,
}: {
  mode: "edit" | "preview" | "split";
  setMode: (m: "edit" | "preview" | "split") => void;
}) {
  const opts: Array<{ key: "edit" | "preview" | "split"; label: string }> = [
    { key: "edit", label: "Edit" },
    { key: "split", label: "Split" },
    { key: "preview", label: "Preview" },
  ];
  return (
    <div className="flex items-center gap-0.5 bg-white/[0.04] border border-white/[0.08] rounded-[7px] p-0.5">
      {opts.map((o) => (
        <button
          key={o.key}
          onClick={() => setMode(o.key)}
          className={`px-2.5 h-6 text-[11.5px] rounded-[5px] transition-colors ${
            mode === o.key ? "bg-[#6366F1]/30 text-[#E0E7FF]" : "text-[#94A3B8] hover:text-[#F1F5F9]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
