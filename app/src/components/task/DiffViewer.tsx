import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../../store/appStore";
import { Button, Pill } from "../primitives";
import { computeDiff, pairSideBySide, type DiffLine } from "../../lib/diff";
import { getHighlighter, langFromPath } from "../../lib/shiki";

type Mode = "inline" | "side";

export function DiffViewer() {
  const taskId = useAppStore((s) => s.ui.activeTaskId);
  const editId = useAppStore((s) => s.ui.activeFileEditId);
  const task = useAppStore((s) => (taskId ? s.tasks[taskId] : undefined));
  const setActiveFileEdit = useAppStore((s) => s.setActiveFileEdit);
  const approveFileEdit = useAppStore((s) => s.approveFileEdit);
  const rejectFileEdit = useAppStore((s) => s.rejectFileEdit);
  const revertFileEdit = useAppStore((s) => s.revertFileEdit);

  const edit = editId && task?.fileEdits ? task.fileEdits[editId] : undefined;

  const initialMode: Mode = typeof window !== "undefined" && window.innerWidth >= 1280 ? "side" : "inline";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [highlight, setHighlight] = useState(false);

  const { lines, stats } = useMemo(
    () => (edit ? computeDiff(edit.before, edit.after) : { lines: [], stats: { adds: 0, removes: 0 } }),
    [edit?.before, edit?.after, edit?.id],
  );

  if (!edit || !taskId) return null;

  const close = () => setActiveFileEdit(undefined);
  const statusTone = statusToneMap[edit.status];
  const kindTone = kindToneMap[edit.kind];

  return (
    <div className="fixed inset-0 z-40 flex items-stretch justify-center bg-black/60 backdrop-blur-sm" onClick={close}>
      <div
        className="my-6 mx-6 w-full max-w-[1400px] rounded-[14px] border border-white/10 bg-[#0A0A0F] shadow-[0_30px_80px_rgba(0,0,0,0.5)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex items-center gap-3">
            <Pill tone={kindTone}>{edit.kind}</Pill>
            <span className="font-code text-[12.5px] text-[#E2E8F0] truncate">{edit.path}</span>
            <span className="text-[11px] text-emerald-400">+{stats.adds}</span>
            <span className="text-[11px] text-rose-400">-{stats.removes}</span>
            <Pill tone={statusTone}>{edit.status}</Pill>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-[7px] border border-white/10 p-0.5 text-[11.5px]">
              <button
                onClick={() => setMode("inline")}
                className={`px-2.5 py-1 rounded-[5px] transition-colors ${mode === "inline" ? "bg-white/10 text-[#F1F5F9]" : "text-[#64748B] hover:text-[#F1F5F9]"}`}
              >
                Inline
              </button>
              <button
                onClick={() => setMode("side")}
                className={`px-2.5 py-1 rounded-[5px] transition-colors ${mode === "side" ? "bg-white/10 text-[#F1F5F9]" : "text-[#64748B] hover:text-[#F1F5F9]"}`}
              >
                Side-by-side
              </button>
            </div>
            <button
              onClick={() => setHighlight((v) => !v)}
              className={`text-[11.5px] px-2.5 py-1 rounded-[6px] border border-white/10 transition-colors ${highlight ? "bg-white/10 text-[#F1F5F9]" : "text-[#64748B] hover:text-[#F1F5F9]"}`}
            >
              Syntax
            </button>
            {edit.status === "pending" && (
              <>
                <Button size="sm" variant="success" onClick={() => approveFileEdit(taskId, edit.id)}>
                  Approve
                </Button>
                <Button size="sm" variant="danger" onClick={() => rejectFileEdit(taskId, edit.id)}>
                  Reject
                </Button>
              </>
            )}
            {edit.status === "applied" && (
              <Button size="sm" variant="secondary" onClick={() => revertFileEdit(taskId, edit.id)}>
                Revert
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={close}>
              Close
            </Button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-auto bg-[#05050A]">
          {mode === "inline" ? (
            <InlineDiff lines={lines} path={edit.path} highlight={highlight} />
          ) : (
            <SideBySideDiff lines={lines} path={edit.path} highlight={highlight} />
          )}
        </div>

        {edit.error && (
          <div className="px-5 py-2.5 border-t border-white/[0.06] text-[11.5px] text-rose-300 bg-rose-500/[0.06]">
            {edit.error}
          </div>
        )}
      </div>
    </div>
  );
}

const statusToneMap = {
  pending: "amber",
  applied: "emerald",
  rejected: "rose",
  reverted: "slate",
} as const;

const kindToneMap = {
  write: "indigo",
  edit: "violet",
  delete: "rose",
} as const;

function useHighlighter(enabled: boolean, path: string) {
  const [hl, setHl] = useState<Awaited<ReturnType<typeof getHighlighter>> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    getHighlighter().then((h) => {
      if (alive) setHl(h);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);
  return { hl, lang: langFromPath(path) };
}

function HighlightedLine({ text, hl, lang }: { text: string; hl: Awaited<ReturnType<typeof getHighlighter>> | null; lang: string }) {
  if (!hl) return <>{text || " "}</>;
  try {
    const { tokens } = hl.codeToTokens(text, lang);
    const firstLine = tokens[0] ?? [];
    return (
      <>
        {firstLine.map((t, i) => (
          <span key={i} style={{ color: t.color }}>
            {t.content}
          </span>
        ))}
      </>
    );
  } catch {
    return <>{text || " "}</>;
  }
}

function InlineDiff({ lines, path, highlight }: { lines: DiffLine[]; path: string; highlight: boolean }) {
  const { hl, lang } = useHighlighter(highlight, path);
  return (
    <div className="font-code text-[12px] leading-[1.6]">
      {lines.map((l, i) => {
        const bg =
          l.kind === "add"
            ? "bg-emerald-500/[0.08]"
            : l.kind === "remove"
              ? "bg-rose-500/[0.08]"
              : "";
        const textColor =
          l.kind === "add" ? "text-emerald-200" : l.kind === "remove" ? "text-rose-200" : "text-[#94A3B8]";
        const marker = l.kind === "add" ? "+" : l.kind === "remove" ? "-" : " ";
        return (
          <div key={i} className={`flex ${bg}`}>
            <span className="w-10 text-right pr-2 text-[#334155] select-none shrink-0">{l.oldNo ?? ""}</span>
            <span className="w-10 text-right pr-2 text-[#334155] select-none shrink-0">{l.newNo ?? ""}</span>
            <span className={`w-4 text-center select-none shrink-0 ${textColor}`}>{marker}</span>
            <span className={`flex-1 whitespace-pre pr-4 ${textColor}`}>
              <HighlightedLine text={l.text} hl={hl} lang={lang} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

function SideBySideDiff({ lines, path, highlight }: { lines: DiffLine[]; path: string; highlight: boolean }) {
  const pairs = useMemo(() => pairSideBySide(lines), [lines]);
  const { hl, lang } = useHighlighter(highlight, path);
  return (
    <div className="font-code text-[12px] leading-[1.6] grid grid-cols-2 divide-x divide-white/[0.06]">
      <div>
        {pairs.map((p, i) => (
          <SideRow key={`l-${i}`} line={p.left} side="left" hl={hl} lang={lang} />
        ))}
      </div>
      <div>
        {pairs.map((p, i) => (
          <SideRow key={`r-${i}`} line={p.right} side="right" hl={hl} lang={lang} />
        ))}
      </div>
    </div>
  );
}

function SideRow({
  line,
  side,
  hl,
  lang,
}: {
  line: DiffLine | undefined;
  side: "left" | "right";
  hl: Awaited<ReturnType<typeof getHighlighter>> | null;
  lang: string;
}) {
  if (!line) return <div className="h-[1.6em] bg-white/[0.015]" />;
  const bg =
    line.kind === "add" && side === "right"
      ? "bg-emerald-500/[0.08]"
      : line.kind === "remove" && side === "left"
        ? "bg-rose-500/[0.08]"
        : "";
  const textColor =
    line.kind === "add" && side === "right"
      ? "text-emerald-200"
      : line.kind === "remove" && side === "left"
        ? "text-rose-200"
        : "text-[#94A3B8]";
  const no = side === "left" ? line.oldNo : line.newNo;
  return (
    <div className={`flex ${bg}`}>
      <span className="w-12 text-right pr-2 text-[#334155] select-none shrink-0">{no ?? ""}</span>
      <span className={`flex-1 whitespace-pre pr-4 ${textColor}`}>
        <HighlightedLine text={line.text} hl={hl} lang={lang} />
      </span>
    </div>
  );
}
