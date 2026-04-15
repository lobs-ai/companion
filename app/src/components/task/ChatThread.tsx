import { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../store/appStore";
import type { Task } from "../../types";
import { Markdown } from "../primitives";
import { shortTime } from "../../lib/format";

/**
 * Chat thread — replaces the old single-line Steer input.
 * Shows a conversation between the user and the assistant scoped to the task.
 * Bottom input sends user messages via addSteer (which both records the steer
 * event and, via the bridge, forwards the text to the runtime). Assistant
 * replies come in as chat messages (mocked here when no bridge).
 */
export function ChatThread({ task }: { task: Task }) {
  const addSteer = useAppStore((s) => s.addSteer);
  const addChatMessage = useAppStore((s) => s.addChatMessage);
  const bridgeConnected = useAppStore((s) => s.bridgeConnected);
  const [text, setText] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const messages = task.chat ?? [];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, collapsed]);

  const send = () => {
    const v = text.trim();
    if (!v) return;
    addSteer(task.id, v);
    addChatMessage(task.id, "user", v);
    setText("");
    if (!bridgeConnected) {
      // Mock assistant reply so the UI feels alive in preview mode.
      setTimeout(() => {
        addChatMessage(
          task.id,
          "assistant",
          `Noted — I'll weave **"${v}"** into the current step. Continuing where I left off.`,
        );
      }, 700);
    }
  };

  return (
    <div className="border-t border-white/[0.06] bg-[#07070C]/80 backdrop-blur-xl flex flex-col shrink-0">
      <div className="px-6 pt-4 pb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="text-[11px] uppercase tracking-wider text-[#475569]">Chat</div>
          {messages.length > 0 && (
            <span className="text-[10.5px] text-[#475569]">
              {messages.length} message{messages.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="text-[11px] text-[#64748B] hover:text-[#F1F5F9] transition-colors"
        >
          {collapsed ? "Expand ↑" : "Collapse ↓"}
        </button>
      </div>

      {!collapsed && messages.length > 0 && (
        <div
          ref={scrollRef}
          className="flex flex-col gap-4 px-6 py-4 max-h-[320px] min-h-[80px] overflow-y-auto"
        >
          {messages.map((m) => (
            <ChatBubble
              key={m.id}
              role={m.role}
              content={m.content}
              timestamp={m.timestamp}
            />
          ))}
        </div>
      )}

      <div className="flex items-end gap-3 px-6 py-4 border-t border-white/[0.04]">
        <div className="text-[#475569] pb-2 shrink-0">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path
              d="M4 5h16v10H7l-3 3V5z"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <textarea
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const el = e.currentTarget;
            el.style.height = "0px";
            el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Steer the task — ask a question, add context, or course-correct"
          className="flex-1 resize-none bg-transparent outline-none text-[13px] text-[#F1F5F9] placeholder-[#475569] py-1.5 leading-[1.5] max-h-[160px]"
        />
        <div className="flex items-center gap-2 pb-1.5 shrink-0">
          <span className="text-[10.5px] text-[#475569] font-code">⌘↵</span>
          <button
            onClick={send}
            disabled={!text.trim()}
            className="h-7 px-3 text-[12px] rounded-[7px] bg-[#6366F1] text-white hover:bg-[#7C7FF5] disabled:opacity-40 disabled:pointer-events-none transition-all active:scale-[0.97]"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

function ChatBubble({
  role,
  content,
  timestamp,
}: {
  role: "user" | "assistant";
  content: string;
  timestamp: string;
}) {
  if (role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[78%] rounded-[12px] rounded-br-[4px] bg-[#6366F1]/20 border border-[#6366F1]/30 px-4 py-3">
          <div className="text-[13.5px] text-[#F1F5F9] whitespace-pre-wrap leading-[1.55]">
            {content}
          </div>
          <div className="text-[10.5px] text-[#A5B4FC]/70 mt-1.5 text-right">
            {shortTime(timestamp)}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-3">
      <div className="w-7 h-7 rounded-full bg-[#6366F1]/25 border border-[#6366F1]/40 flex items-center justify-center text-[11px] font-semibold text-[#A5B4FC] shrink-0">
        C
      </div>
      <div className="flex-1 min-w-0 rounded-[12px] rounded-tl-[4px] bg-white/[0.035] border border-white/[0.08] px-4 py-3">
        <Markdown source={content} compact />
        <div className="text-[10.5px] text-[#475569] mt-1.5">{shortTime(timestamp)}</div>
      </div>
    </div>
  );
}
