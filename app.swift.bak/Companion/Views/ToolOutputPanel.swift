import SwiftUI

struct ToolOutputPanel: View {
    let toolOutputs: [ToolOutput]
    @State private var isExpanded = true

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Tool Output")
                    .font(DesignTokens.Typography.emphasis)
                    .foregroundColor(DesignTokens.Colors.textPrimary)

                Spacer()

                Button(action: { isExpanded.toggle() }) {
                    Image(systemName: isExpanded ? "chevron.down" : "chevron.up")
                        .foregroundColor(DesignTokens.Colors.textSecondary)
                }

                Button(action: {}) {
                    Image(systemName: "trash")
                        .foregroundColor(DesignTokens.Colors.textMuted)
                }
            }
            .padding(DesignTokens.Spacing.md)
            .background(DesignTokens.Colors.glassSurface)

            if isExpanded {
                Divider()
                    .background(DesignTokens.Colors.border)

                if toolOutputs.isEmpty {
                    VStack {
                        Spacer()
                        Text("Tool output will appear here")
                            .font(DesignTokens.Typography.body)
                            .foregroundColor(DesignTokens.Colors.textSecondary)
                        Spacer()
                    }
                } else {
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            ForEach(toolOutputs) { output in
                                ToolOutputRow(output: output)
                            }
                        }
                        .padding(DesignTokens.Spacing.md)
                    }
                }
            }
        }
        .background(DesignTokens.Colors.background)
    }
}

struct ToolOutput: Identifiable {
    let id = UUID()
    let toolName: String
    let output: String
    let isError: Bool
    let timestamp: Date
}

struct ToolOutputRow: View {
    let output: ToolOutput

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            HStack {
                Text(output.toolName)
                    .font(DesignTokens.Typography.code)
                    .foregroundColor(output.isError ? .red : DesignTokens.Colors.primaryAccent)

                Spacer()

                Text(formatTime(output.timestamp))
                    .font(DesignTokens.Typography.muted)
                    .foregroundColor(DesignTokens.Colors.textMuted)
            }

            ScrollView(.horizontal, showsIndicators: false) {
                Text(output.output)
                    .font(DesignTokens.Typography.code)
                    .foregroundColor(output.isError ? .red : DesignTokens.Colors.textPrimary)
            }
        }
        .padding(DesignTokens.Spacing.sm)
        .background(DesignTokens.Colors.glassSurface)
        .cornerRadius(DesignTokens.Radius.card)
    }

    private func formatTime(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.timeStyle = .short
        return formatter.string(from: date)
    }
}

struct InputBar: View {
    @Binding var text: String
    let onSend: () -> Void
    @State private var selectedMode = 0

    var body: some View {
        VStack(spacing: 0) {
            Divider()
                .background(DesignTokens.Colors.border)

            HStack(spacing: DesignTokens.Spacing.sm) {
                Picker("", selection: $selectedMode) {
                    Text("Chat").tag(0)
                    Text("Edit").tag(1)
                    Text("Command").tag(2)
                }
                .pickerStyle(.segmented)
                .frame(width: 200)

                TextField("Type a message...", text: $text, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(DesignTokens.Typography.body)
                    .foregroundColor(DesignTokens.Colors.textPrimary)
                    .lineLimit(1...10)
                    .padding(DesignTokens.Spacing.sm)
                    .background(DesignTokens.Colors.glassSurface)
                    .cornerRadius(DesignTokens.Radius.card)
                    .onSubmit {
                        if !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            onSend()
                        }
                    }

                Button(action: onSend) {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 28))
                        .foregroundColor(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                            ? DesignTokens.Colors.textMuted
                            : DesignTokens.Colors.primaryAccent)
                }
                .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding(DesignTokens.Spacing.md)
        }
        .background(DesignTokens.Colors.background)
    }
}

struct CommandPalette: View {
    @Binding var isPresented: Bool
    @State private var searchText = ""
    @State private var selectedIndex = 0

    private let commands = [
        ("New Session", "Start a new conversation", "command.square"),
        ("Resume Session", "Continue a previous session", "arrow.clockwise"),
        ("Search Memory", "Search past conversations", "magnifyingglass"),
        ("Settings", "Configure preferences", "gear"),
        ("Toggle Context Panel", "Show or hide context", "sidebar.left"),
        ("Toggle Tool Panel", "Show or hide tool output", "sidebar.right"),
    ]

    var body: some View {
        ZStack {
            Color.black.opacity(0.6)
                .ignoresSafeArea()
                .onTapGesture {
                    isPresented = false
                }

            VStack(spacing: 0) {
                TextField("Type a command...", text: $searchText)
                    .textFieldStyle(.plain)
                    .font(DesignTokens.Typography.body)
                    .foregroundColor(DesignTokens.Colors.textPrimary)
                    .padding(DesignTokens.Spacing.md)
                    .background(DesignTokens.Colors.glassSurface)

                Divider()
                    .background(DesignTokens.Colors.border)

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(Array(filteredCommands.enumerated()), id: \.offset) { index, command in
                            HStack {
                                Image(systemName: command.2)
                                    .foregroundColor(DesignTokens.Colors.primaryAccent)
                                    .frame(width: 24)

                                VStack(alignment: .leading) {
                                    Text(command.0)
                                        .font(DesignTokens.Typography.body)
                                        .foregroundColor(DesignTokens.Colors.textPrimary)
                                    Text(command.1)
                                        .font(DesignTokens.Typography.muted)
                                        .foregroundColor(DesignTokens.Colors.textSecondary)
                                }

                                Spacer()

                                if index == selectedIndex {
                                    Image(systemName: "return")
                                        .foregroundColor(DesignTokens.Colors.textMuted)
                                }
                            }
                            .padding(DesignTokens.Spacing.md)
                            .background(index == selectedIndex ? DesignTokens.Colors.glassSurface : Color.clear)
                            .onTapGesture {
                                isPresented = false
                            }
                        }
                    }
                }
            }
            .frame(width: 500, height: 400)
            .background(DesignTokens.Colors.background)
            .cornerRadius(DesignTokens.Radius.modal)
            .shadow(color: .black.opacity(0.3), radius: 20)
        }
    }

    private var filteredCommands: [(String, String, String)] {
        if searchText.isEmpty {
            return commands
        }
        return commands.filter {
            $0.0.localizedCaseInsensitiveContains(searchText) ||
            $0.1.localizedCaseInsensitiveContains(searchText)
        }
    }
}
