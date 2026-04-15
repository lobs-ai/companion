import { useState } from "react";
import { useAppStore } from "../store/appStore";

interface Props {
  onClose: () => void;
}

const commands = [
  { name: "New Session", description: "Start a new conversation", icon: "command.square" },
  { name: "Resume Session", description: "Continue a previous session", icon: "arrow.clockwise" },
  { name: "Search Memory", description: "Search past conversations", icon: "magnifyingglass" },
  { name: "Settings", description: "Configure preferences", icon: "gear" },
  { name: "Toggle Context Panel", description: "Show or hide context", icon: "sidebar.left" },
  { name: "Toggle Tool Panel", description: "Show or hide tool output", icon: "sidebar.right" },
];

export function CommandPalette({ onClose }: Props) {
  const [search, setSearch] = useState("");
  const { setShowSettings, togglePanel } = useAppStore();

  const filtered = commands.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.description.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (cmd: typeof commands[0]) => {
    onClose();
    switch (cmd.name) {
      case "Settings":
        setShowSettings(true);
        break;
      case "Toggle Context Panel":
        togglePanel("context");
        break;
      case "Toggle Tool Panel":
        togglePanel("toolOutput");
        break;
    }
  };

  return (
    <div 
      className="fixed inset-0 bg-black/60 flex items-start justify-center pt-32 z-50"
      onClick={onClose}
    >
      <div 
        className="glass rounded-2xl w-[500px] max-h-[400px] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Type a command..."
          className="w-full p-4 bg-transparent text-[#F1F5F9] placeholder-[#334155] outline-none text-sm"
          autoFocus
        />
        <div className="border-t border-white/10 overflow-auto">
          {filtered.map((cmd, i) => (
            <div
              key={cmd.name}
              onClick={() => handleSelect(cmd)}
              className={`flex items-center gap-3 p-4 cursor-pointer ${
                i === 0 ? "bg-white/5" : ""
              }`}
            >
              <span className="text-[#6366F1]">{cmd.icon}</span>
              <div>
                <div className="text-sm text-[#F1F5F9]">{cmd.name}</div>
                <div className="text-xs text-[#64748B]">{cmd.description}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}