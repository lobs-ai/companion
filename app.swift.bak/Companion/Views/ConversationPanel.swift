import SwiftUI

struct ConversationPanel: View {
    @ObservedObject var appState: AppState
    let onSendMessage: (String) -> Void
    @State private var inputText = ""
    @State private var isEditing = false

    var body: some View {
        VStack(spacing: 0) {
            if let session = appState.currentSession {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: DesignTokens.Spacing.md) {
                            ForEach(session.messages) { message in
                                MessageBubble(message: message)
                                    .id(message.id)
                            }
                        }
                        .padding(DesignTokens.Spacing.md)
                    }
                    .onChange(of: session.messages.count) { _, _ in
                        if let lastMessage = session.messages.last {
                            withAnimation {
                                proxy.scrollTo(lastMessage.id, anchor: .bottom)
                            }
                        }
                    }
                }

                Divider()
                    .background(DesignTokens.Colors.border)

                HStack(spacing: DesignTokens.Spacing.sm) {
                    TextField("Type a message...", text: $inputText, axis: .vertical)
                        .textFieldStyle(.plain)
                        .font(DesignTokens.Typography.body)
                        .foregroundColor(DesignTokens.Colors.textPrimary)
                        .lineLimit(1...10)
                        .padding(DesignTokens.Spacing.sm)
                        .background(DesignTokens.Colors.glassSurface)
                        .cornerRadius(DesignTokens.Radius.card)

                    Button(action: {
                        let text = inputText.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !text.isEmpty {
                            onSendMessage(text)
                            inputText = ""
                        }
                    }) {
                        Image(systemName: "arrow.up.circle.fill")
                            .font(.system(size: 28))
                            .foregroundColor(inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                                ? DesignTokens.Colors.textMuted
                                : DesignTokens.Colors.primaryAccent)
                    }
                    .disabled(inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding(DesignTokens.Spacing.md)
                .background(DesignTokens.Colors.background)
            } else {
                VStack {
                    Spacer()
                    Text("No active session")
                        .font(DesignTokens.Typography.body)
                        .foregroundColor(DesignTokens.Colors.textSecondary)
                    Text("Start a new conversation to begin")
                        .font(DesignTokens.Typography.muted)
                        .foregroundColor(DesignTokens.Colors.textMuted)
                    Spacer()
                }
            }
        }
        .background(DesignTokens.Colors.background)
    }
}

struct MessageBubble: View {
    let message: Message

    private var isUser: Bool {
        message.role == .user
    }

    var body: some View {
        HStack(alignment: .bottom, spacing: DesignTokens.Spacing.sm) {
            if isUser {
                Spacer(minLength: 60)
            }

            VStack(alignment: isUser ? .trailing : .leading, spacing: DesignTokens.Spacing.xs) {
                Text(message.content)
                    .font(DesignTokens.Typography.body)
                    .foregroundColor(DesignTokens.Colors.textPrimary)
                    .padding(DesignTokens.Spacing.sm)
                    .background(isUser
                        ? DesignTokens.Colors.primaryAccent.opacity(0.2)
                        : DesignTokens.Colors.glassSurface)
                    .cornerRadius(DesignTokens.Radius.card)

                if let toolCalls = message.toolCalls, !toolCalls.isEmpty {
                    HStack(spacing: DesignTokens.Spacing.xs) {
                        ForEach(toolCalls) { tool in
                            ToolTag(toolCall: tool)
                        }
                    }
                }
            }

            if !isUser {
                Spacer(minLength: 60)
            }
        }
    }
}

struct ToolTag: View {
    let toolCall: ToolCall

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: statusIcon)
                .font(.system(size: 10))
            Text(toolCall.name)
                .font(DesignTokens.Typography.muted)
        }
        .padding(.horizontal, 6)
        .padding(.vertical, 3)
        .background(statusColor.opacity(0.2))
        .foregroundColor(statusColor)
        .cornerRadius(4)
    }

    private var statusIcon: String {
        switch toolCall.status {
        case .pending: return "clock"
        case .confirmed: return "checkmark.circle"
        case .denied: return "xmark.circle"
        case .executing: return "play.circle"
        case .completed: return "checkmark"
        case .failed: return "exclamationmark.triangle"
        }
    }

    private var statusColor: Color {
        switch toolCall.status {
        case .pending: return DesignTokens.Colors.warning
        case .confirmed, .completed: return DesignTokens.Colors.success
        case .denied, .failed: return .red
        case .executing: return DesignTokens.Colors.primaryAccent
        }
    }
}

struct ThinkingIndicator: View {
    @State private var isAnimating = false

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.xs) {
            ForEach(0..<3) { i in
                Circle()
                    .fill(DesignTokens.Colors.primaryAccent)
                    .frame(width: 6, height: 6)
                    .scaleEffect(isAnimating ? 1.0 : 0.5)
                    .animation(
                        .easeInOut(duration: 0.6)
                        .repeatForever()
                        .delay(Double(i) * 0.2),
                        value: isAnimating
                    )
            }
        }
        .padding(DesignTokens.Spacing.sm)
        .background(DesignTokens.Colors.glassSurface)
        .cornerRadius(DesignTokens.Radius.card)
        .onAppear {
            isAnimating = true
        }
    }
}
