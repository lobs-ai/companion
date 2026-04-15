export function ContextPanel() {
  return (
    <div 
      className="glass border-r border-white/10 flex flex-col"
      style={{ width: 280, minWidth: 200, maxWidth: 400 }}
    >
      <div className="p-4 border-b border-white/10">
        <h2 className="text-sm font-semibold text-[#F1F5F9]">Context</h2>
      </div>
      <div className="flex-1 overflow-auto p-4">
        <div className="text-xs text-[#64748B] mb-4">Sessions</div>
        <div className="space-y-2">
          <div className="text-sm text-[#F1F5F9] p-2 rounded-lg bg-white/5 cursor-pointer hover:bg-white/10">
            Current Session
          </div>
        </div>
      </div>
    </div>
  );
}