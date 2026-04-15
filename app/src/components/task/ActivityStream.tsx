import { useEffect, useRef } from "react";
import type { ActivityEvent, Task } from "../../types";
import { shortTime } from "../../lib/format";
import { ApprovalCard } from "./ApprovalCard";
import { useAppStore } from "../../store/appStore";

export function ActivityStream({ task }: { task: Task }) {
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [task.activity.length, task.approvals.length]);

  const pendingApprovals = task.approvals.filter((a) => a.status === "pending");

  return (
    <div className="flex flex-col gap-0">
      {task.activity.map((ev, i) => (
        <EventRow key={ev.id} event={ev} isLast={i === task.activity.length - 1 && pendingApprovals.length === 0} />
      ))}
      {pendingApprovals.map((a) => (
        <ApprovalCard key={a.id} approval={a} taskId={task.id} task={task} />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}

function EventRow({ event, isLast }: { event: ActivityEvent; isLast: boolean }) {
  const activeTaskId = useAppStore((s) => s.ui.activeTaskId);
  const artifacts = useAppStore((s) =>
    event.artifactId && activeTaskId ? s.tasks[activeTaskId]?.artifacts : undefined
  );
  const toolCall = useAppStore((s) =>
    event.toolCallId && activeTaskId
      ? s.tasks[activeTaskId]?.toolCalls?.[event.toolCallId]
      : undefined,
  );
  const artifact = event.artifactId && artifacts?.find((a) => a.id === event.artifactId);

  return (
    <div className="flex gap-3 group">
      <div className="flex flex-col items-center pt-1">
        <EventIcon kind={event.kind} />
        {!isLast && <div className="flex-1 w-px bg-white/[0.06] my-1" />}
      </div>
      <div className="flex-1 pb-5 min-w-0">
        <div className="flex items-baseline gap-3">
          <div className="text-[13.5px] text-[#F1F5F9] font-medium truncate">{event.title}</div>
          <div className="text-[11px] text-[#475569] shrink-0">{shortTime(event.timestamp)}</div>
        </div>
        {event.detail && (
          <div className="text-[12.5px] text-[#64748B] mt-1 leading-[1.55] whitespace-pre-wrap break-words">
            {event.detail}
          </div>
        )}
        {artifact && artifact.preview && (
          <pre className="mt-3 text-[11.5px] text-[#94A3B8] font-code bg-black/30 border border-white/[0.06] rounded-[8px] px-3 py-2.5 overflow-x-auto whitespace-pre">
            {artifact.preview}
          </pre>
        )}
        {toolCall && (toolCall.progress?.length || toolCall.output) && (
          <div className="mt-3 text-[11px] font-code text-[#94A3B8] bg-black/30 border border-white/[0.06] rounded-[8px] px-3 py-2.5 overflow-hidden">
            <div className="flex items-center gap-2 mb-1 text-[10px] uppercase tracking-wide text-[#475569]">
              <span>{toolCall.name}</span>
              <span>·</span>
              <span>{toolCall.status}</span>
              {toolCall.durationMs !== undefined && (
                <>
                  <span>·</span>
                  <span>{toolCall.durationMs}ms</span>
                </>
              )}
            </div>
            {toolCall.progress && toolCall.progress.length > 0 && (
              <pre className="whitespace-pre-wrap break-words max-h-40 overflow-auto">
                {toolCall.progress.map((p) => p.chunk).join("")}
              </pre>
            )}
            {toolCall.output && (
              <pre className="whitespace-pre-wrap break-words max-h-40 overflow-auto">
                {toolCall.output}
                {toolCall.outputTruncated ? "\n…(truncated)" : ""}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function EventIcon({ kind }: { kind: ActivityEvent["kind"] }) {
  const base = "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold border";
  switch (kind) {
    case "step_started":
      return <div className={`${base} border-[#6366F1]/40 bg-[#6366F1]/15 text-[#A5B4FC]`}>▶</div>;
    case "step_completed":
      return <div className={`${base} border-emerald-500/40 bg-emerald-500/15 text-emerald-300`}>✓</div>;
    case "tool_call":
      return <div className={`${base} border-white/10 bg-white/5 text-[#94A3B8] font-code`}>{"{}"}</div>;
    case "file_edit":
      return <div className={`${base} border-violet-500/40 bg-violet-500/15 text-violet-300`}>±</div>;
    case "steer":
      return <div className={`${base} border-amber-500/40 bg-amber-500/15 text-amber-300`}>↪</div>;
    case "approval_requested":
      return <div className={`${base} border-amber-500/40 bg-amber-500/15 text-amber-300`}>!</div>;
    case "approval_resolved":
      return <div className={`${base} border-emerald-500/40 bg-emerald-500/15 text-emerald-300`}>✓</div>;
    case "error":
      return <div className={`${base} border-rose-500/40 bg-rose-500/15 text-rose-300`}>!</div>;
    default:
      return <div className={`${base} border-white/10 bg-white/5 text-[#64748B]`}>·</div>;
  }
}
