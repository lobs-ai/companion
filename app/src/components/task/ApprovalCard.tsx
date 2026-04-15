import type { Approval, Task } from "../../types";
import { useAppStore } from "../../store/appStore";
import { Button, Pill } from "../primitives";

export function ApprovalCard({
  approval,
  taskId,
  task,
}: {
  approval: Approval;
  taskId: string;
  task: Task;
}) {
  const resolve = useAppStore((s) => s.resolveApproval);
  const toolCall = approval.toolCallId ? task.toolCalls[approval.toolCallId] : undefined;

  const riskTone = approval.risk === "high" ? "rose" : approval.risk === "medium" ? "amber" : "slate";

  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center pt-1">
        <div className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold border border-amber-500/50 bg-amber-500/20 text-amber-300 animate-pulse">
          !
        </div>
      </div>
      <div className="flex-1 pb-4 min-w-0">
        <div className="rounded-[12px] border border-amber-400/40 bg-amber-500/[0.05] p-5 shadow-[0_0_0_1px_rgba(245,158,11,0.08)]">
          <div className="flex items-center justify-between gap-3 mb-2">
            <div className="flex items-center gap-2">
              <div className="text-[13px] font-semibold text-amber-200">Approval needed</div>
              <Pill tone={riskTone}>{approval.risk} risk</Pill>
            </div>
          </div>
          <div className="text-[13px] text-[#F1F5F9] leading-snug">{approval.summary}</div>
          {toolCall && (
            <pre className="mt-3 text-[11.5px] text-[#94A3B8] font-code bg-black/30 border border-white/[0.06] rounded-[8px] px-3 py-2.5 overflow-x-auto whitespace-pre">
              {toolCall.name}({JSON.stringify(toolCall.input, null, 2)})
            </pre>
          )}
          <div className="flex items-center gap-2 mt-3 justify-end">
            <Button size="sm" variant="ghost" onClick={() => resolve(taskId, approval.id, false)}>
              Reject
            </Button>
            <Button size="sm" variant="primary" onClick={() => resolve(taskId, approval.id, true)}>
              Approve
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
