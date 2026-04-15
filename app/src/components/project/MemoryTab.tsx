import { useState } from "react";
import type { Project } from "../../types";
import { Input } from "../primitives";

// Placeholder memories — when the runtime lands, these are sourced from ~/.lobs-companion/projects/{id}/facts.json
const MOCK_MEMORIES = [
  { id: "m1", label: "Preference", text: "User prefers small, atomic commits over bundled ones." },
  { id: "m2", label: "Fact", text: "Stack is Tauri + React + TypeScript with Zustand for state." },
  { id: "m3", label: "Convention", text: "Design tokens live in app/src/index.css — do not hardcode new hex values in components." },
  { id: "m4", label: "Preference", text: "Avoid emojis in code and docs unless explicitly requested." },
];

export function MemoryTab({ project: _project }: { project: Project }) {
  const [q, setQ] = useState("");
  const filtered = MOCK_MEMORIES.filter(
    (m) => !q || m.text.toLowerCase().includes(q.toLowerCase()) || m.label.toLowerCase().includes(q.toLowerCase())
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="text-[12px] text-[#64748B]">
        Things Claude remembers about this project. Memories are extracted after each completed task and surfaced here.
      </div>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search memories..."
      />
      <div className="flex flex-col gap-2">
        {filtered.map((m) => (
          <div
            key={m.id}
            className="flex items-start gap-3 px-4 py-3.5 rounded-[10px] border border-white/[0.06] bg-white/[0.02]"
          >
            <span className="text-[10px] uppercase tracking-wider text-[#A5B4FC] bg-[#6366F1]/15 border border-[#6366F1]/25 rounded-full px-1.5 py-px shrink-0 mt-0.5">
              {m.label}
            </span>
            <span className="text-[13px] text-[#E2E8F0] flex-1">{m.text}</span>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="text-[13px] text-[#64748B] py-8 text-center border border-dashed border-white/10 rounded-[10px]">
            No memories match.
          </div>
        )}
      </div>
    </div>
  );
}
