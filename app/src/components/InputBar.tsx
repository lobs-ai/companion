import { useState } from "react";
import { useAppStore } from "../store/appStore";

export function InputBar() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<"chat" | "edit" | "command">("chat");
  const { addMessage } = useAppStore();

  const handleSend = () => {
    if (!text.trim()) return;
    
    addMessage({
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      timestamp: new Date(),
    });
    
    setText("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="border-t border-white/10 p-4">
      <div className="glass rounded-xl p-4">
        <div className="flex gap-2 mb-3">
          {(["chat", "edit", "command"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-3 py-1 rounded-lg text-xs capitalize ${
                mode === m 
                  ? "bg-[#6366F1] text-white" 
                  : "bg-white/5 text-[#64748B] hover:text-[#F1F5F9]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a message..."
            rows={1}
            className="flex-1 bg-transparent text-[#F1F5F9] placeholder-[#334155] text-sm resize-none outline-none"
          />
          <button
            onClick={handleSend}
            disabled={!text.trim()}
            className="text-2xl text-[#6366F1] disabled:text-[#334155] hover:text-[#818CF8] transition-colors"
          >
            ↑
          </button>
        </div>
      </div>
    </div>
  );
}