import { useMemo, useState } from "react";
import { useAppStore } from "../../store/appStore";
import type { FileEdit, Task } from "../../types";
import { Button, Pill } from "../primitives";
import { computeDiff } from "../../lib/diff";
import { relativeTime } from "../../lib/format";

export function ChangedFilesPanel({ task }: { task: Task }) {
  const edits = useMemo(() => {
    const map = task.fileEdits ?? {};
    const order = task.fileEditOrder ?? [];
    return order.map((id) => map[id]).filter((e): e is FileEdit => Boolean(e));
  }, [task.fileEdits, task.fileEditOrder]);

  const approveAll = useAppStore((s) => s.approveAllFileEdits);
  const pendingCount = edits.filter((e) => e.status === "pending").length;
  const [confirmBatch, setConfirmBatch] = useState(false);

  const handleApproveAll = () => {
    if (pendingCount > 5) {
      setConfirmBatch(true);
    } else {
      approveAll(task.id);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] text-[#64748B]">
          {edits.length} {edits.length === 1 ? "edit" : "edits"}
          {pendingCount > 0 && <span className="text-amber-400 ml-1.5">· {pendingCount} pending</span>}
        </span>
        {pendingCount > 0 && (
          <Button size="sm" variant="secondary" onClick={handleApproveAll}>
            Approve all
          </Button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {edits.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <div className="text-[12px] text-[#64748B]">No file changes yet.</div>
            <div className="text-[11px] text-[#475569] mt-1">
              File writes and edits from this task will appear here for review.
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2 p-3">
            {edits.map((e) => (
              <FileEditRow key={e.id} edit={e} />
            ))}
          </div>
        )}
      </div>

      {confirmBatch && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center"
          onClick={() => setConfirmBatch(false)}
        >
          <div
            className="rounded-[12px] border border-white/10 bg-[#0A0A0F] p-5 w-[380px] shadow-2xl"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="text-[14px] font-semibold text-[#F1F5F9] mb-1.5">
              Approve {pendingCount} edits?
            </div>
            <div className="text-[12.5px] text-[#94A3B8] mb-4">
              This will apply every pending file change in this task.
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmBatch(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="success"
                onClick={() => {
                  approveAll(task.id);
                  setConfirmBatch(false);
                }}
              >
                Approve all
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const statusTone = {
  pending: "amber",
  applied: "emerald",
  rejected: "rose",
  reverted: "slate",
} as const;

const kindTone = {
  write: "indigo",
  edit: "violet",
  delete: "rose",
} as const;

function FileEditRow({ edit }: { edit: FileEdit }) {
  const setActive = useAppStore((s) => s.setActiveFileEdit);
  const approve = useAppStore((s) => s.approveFileEdit);
  const reject = useAppStore((s) => s.rejectFileEdit);
  const revert = useAppStore((s) => s.revertFileEdit);

  const { stats } = useMemo(() => computeDiff(edit.before, edit.after), [edit.before, edit.after]);
  const struck = edit.status === "rejected" || edit.status === "reverted";

  return (
    <div
      onClick={() => setActive(edit.id)}
      className={`group rounded-[9px] border border-white/[0.08] bg-white/[0.03] p-3 hover:bg-white/[0.05] transition-colors cursor-pointer ${struck ? "opacity-60" : ""}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <Pill tone={kindTone[edit.kind]}>{edit.kind}</Pill>
          <span
            className={`font-code text-[11.5px] text-[#F1F5F9] truncate ${struck ? "line-through" : ""}`}
            title={edit.path}
          >
            {edit.path}
          </span>
        </div>
        <Pill tone={statusTone[edit.status]}>{edit.status}</Pill>
      </div>
      <div className="flex items-center justify-between gap-2 text-[10.5px]">
        <div className="flex items-center gap-2">
          <span className="text-emerald-400">+{stats.adds}</span>
          <span className="text-rose-400">-{stats.removes}</span>
          <span className="text-[#475569]">{relativeTime(edit.createdAt)}</span>
        </div>
        <div
          className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
          onClick={(e) => e.stopPropagation()}
        >
          {edit.status === "pending" && (
            <>
              <button
                onClick={() => approve(edit.taskId, edit.id)}
                className="text-[10.5px] px-2 py-0.5 rounded-[5px] bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
              >
                Approve
              </button>
              <button
                onClick={() => reject(edit.taskId, edit.id)}
                className="text-[10.5px] px-2 py-0.5 rounded-[5px] bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
              >
                Reject
              </button>
            </>
          )}
          {edit.status === "applied" && (
            <button
              onClick={() => revert(edit.taskId, edit.id)}
              className="text-[10.5px] px-2 py-0.5 rounded-[5px] bg-white/10 text-[#CBD5E1] hover:bg-white/15"
            >
              Revert
            </button>
          )}
        </div>
      </div>
      {edit.error && (
        <div className="mt-1.5 text-[10.5px] text-rose-300">{edit.error}</div>
      )}
    </div>
  );
}
