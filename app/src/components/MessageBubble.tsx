import { Message } from "../types";

interface Props {
  message: Message;
}

export function MessageBubble({ message }: Props) {
  const isUser = message.role === "user";

  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[70%] rounded-2xl px-4 py-2 ${
          isUser 
            ? "bg-[#6366F1] text-white" 
            : "glass text-[#F1F5F9]"
        }`}
      >
        <p className="text-sm whitespace-pre-wrap">{message.content}</p>
        {message.toolCalls && message.toolCalls.length > 0 && (
          <div className="flex gap-2 mt-2">
            {message.toolCalls.map((tc) => (
              <span 
                key={tc.id}
                className="text-xs px-2 py-1 rounded bg-white/10"
              >
                {tc.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}