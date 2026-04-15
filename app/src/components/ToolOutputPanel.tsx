import { useAppStore } from "../store/appStore";

export function ToolOutputPanel() {
  const { toolOutputs } = useAppStore();

  return (
    <div 
      className="glass border-l border-white/10 flex flex-col"
      style={{ width: 400, minWidth: 250, maxWidth: 600 }}
    >
      <div className="p-4 border-b border-white/10 flex justify-between items-center">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">Tool Output</h2>
        {toolOutputs.length > 0 && (
          <span className="text-xs text-[#64748B]">{toolOutputs.length} outputs</span>
        )}
      </div>
      <div className="flex-1 overflow-auto p-4">
        {toolOutputs.length === 0 ? (
          <div className="text-[#64748B] text-sm text-center">
            Tool output will appear here
          </div>
        ) : (
          <div className="space-y-2">
            {toolOutputs.map((output) => (
              <div 
                key={output.id}
                className="p-3 rounded-lg bg-white/5 font-code text-xs"
              >
                <div className="flex justify-between mb-1">
                  <span className={output.isError ? "text-red-400" : "text-[#6366F1]"}>
                    {output.toolName}
                  </span>
                  <span className="text-[#334155]">
                    {output.timestamp.toLocaleTimeString()}
                  </span>
                </div>
                <pre className={`whitespace-pre-wrap ${output.isError ? "text-red-400" : "text-[#F1F5F9]"}`}>
                  {output.output}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}