import { useAppStore } from "../store/appStore";
import { MessageBubble } from "./MessageBubble";
import { ThinkingIndicator } from "./ThinkingIndicator";

export function ConversationPanel() {
  const { currentSession, isThinking } = useAppStore();

  const messages = currentSession?.messages ?? [];

  return (
    <div className="flex-1 flex flex-col min-w-0">
      <div className="flex-1 overflow-auto p-4">
        {messages.length === 0 ? (
          <div className="flex items-center justify-center h-full text-[#64748B] text-sm">
            Start a conversation...
          </div>
        ) : (
          <div className="space-y-4">
            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}
            {isThinking && <ThinkingIndicator />}
          </div>
        )}
      </div>
    </div>
  );
}