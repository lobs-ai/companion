export function ThinkingIndicator() {
  return (
    <div className="flex items-center gap-2 text-[#64748B]">
      <div className="flex gap-1">
        <span className="w-2 h-2 rounded-full bg-[#6366F1] animate-pulse" />
        <span className="w-2 h-2 rounded-full bg-[#6366F1] animate-pulse [animation-delay:150ms]" />
        <span className="w-2 h-2 rounded-full bg-[#6366F1] animate-pulse [animation-delay:300ms]" />
      </div>
      <span className="text-xs">Thinking...</span>
    </div>
  );
}