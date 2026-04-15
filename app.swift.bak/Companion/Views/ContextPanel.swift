import SwiftUI

struct ContextPanel: View {
    @ObservedObject var appState: AppState
    @State private var searchText = ""
    @State private var selectedTab = 0

    var body: some View {
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                if let project = appState.currentProject {
                    HStack {
                        Image(systemName: "folder.fill")
                            .foregroundColor(DesignTokens.Colors.primaryAccent)
                        Text(project.name)
                            .font(DesignTokens.Typography.emphasis)
                            .foregroundColor(DesignTokens.Colors.textPrimary)
                    }
                    .padding(.horizontal, DesignTokens.Spacing.sm)
                }

                TextField("Search memory...", text: $searchText)
                    .textFieldStyle(.plain)
                    .font(DesignTokens.Typography.body)
                    .foregroundColor(DesignTokens.Colors.textPrimary)
                    .padding(DesignTokens.Spacing.sm)
                    .background(DesignTokens.Colors.glassSurface)
                    .cornerRadius(DesignTokens.Radius.card)
            }
            .padding(DesignTokens.Spacing.md)
            .background(DesignTokens.Colors.background)

            Picker("", selection: $selectedTab) {
                Text("Sessions").tag(0)
                Text("Files").tag(1)
                Text("Memory").tag(2)
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, DesignTokens.Spacing.md)
            .padding(.vertical, DesignTokens.Spacing.sm)

            Divider()
                .background(DesignTokens.Colors.border)

            TabView(selection: $selectedTab) {
                SessionListView(sessions: appState.sessions, onSelect: { session in
                    appState.currentSession = session
                })
                .tag(0)

                FilesListView()
                    .tag(1)

                MemoryListView(searchText: searchText)
                    .tag(2)
            }
        }
        .background(DesignTokens.Colors.background)
    }
}

struct SessionListView: View {
    let sessions: [Session]
    let onSelect: (Session) -> Void

    var body: some View {
        if sessions.isEmpty {
            VStack {
                Spacer()
                Text("No sessions yet")
                    .font(DesignTokens.Typography.body)
                    .foregroundColor(DesignTokens.Colors.textSecondary)
                Spacer()
            }
        } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                    ForEach(sessions) { session in
                        SessionRow(session: session)
                            .onTapGesture {
                                onSelect(session)
                            }
                    }
                }
                .padding(DesignTokens.Spacing.md)
            }
        }
    }
}

struct SessionRow: View {
    let session: Session

    private var formattedDate: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: session.lastActivity, relativeTo: Date())
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            Text(session.title)
                .font(DesignTokens.Typography.body)
                .foregroundColor(DesignTokens.Colors.textPrimary)
                .lineLimit(1)

            HStack {
                Text(session.projectName)
                    .font(DesignTokens.Typography.muted)
                    .foregroundColor(DesignTokens.Colors.textMuted)

                Spacer()

                Text(formattedDate)
                    .font(DesignTokens.Typography.muted)
                    .foregroundColor(DesignTokens.Colors.textMuted)
            }
        }
        .padding(DesignTokens.Spacing.sm)
        .background(DesignTokens.Colors.glassSurface)
        .cornerRadius(DesignTokens.Radius.card)
    }
}

struct FilesListView: View {
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                ContextFileRow(name: "AGENTS.md", icon: "doc.text")
                ContextFileRow(name: "README.md", icon: "doc.text")
                ContextFileRow(name: ".env.example", icon: "lock.doc")
                ContextFileRow(name: "package.json", icon: "curlybraces")
            }
            .padding(DesignTokens.Spacing.md)
        }
    }
}

struct ContextFileRow: View {
    let name: String
    let icon: String

    var body: some View {
        HStack(spacing: DesignTokens.Spacing.sm) {
            Image(systemName: icon)
                .foregroundColor(DesignTokens.Colors.primaryAccent)
                .frame(width: 20)

            Text(name)
                .font(DesignTokens.Typography.body)
                .foregroundColor(DesignTokens.Colors.textPrimary)

            Spacer()

            Image(systemName: "circle.fill")
                .font(.system(size: 6))
                .foregroundColor(DesignTokens.Colors.success)
        }
        .padding(DesignTokens.Spacing.sm)
        .background(DesignTokens.Colors.glassSurface)
        .cornerRadius(DesignTokens.Radius.card)
    }
}

struct MemoryListView: View {
    let searchText: String

    var body: some View {
        ScrollView {
            if searchText.isEmpty {
                VStack {
                    Spacer()
                    Text("Search memories to see results")
                        .font(DesignTokens.Typography.body)
                        .foregroundColor(DesignTokens.Colors.textSecondary)
                    Spacer()
                }
            } else {
                LazyVStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                    Text("Results for \"\(searchText)\"")
                        .font(DesignTokens.Typography.muted)
                        .foregroundColor(DesignTokens.Colors.textMuted)

                    MemoryResultRow(type: "fact", title: "TypeScript is preferred", content: "The project uses TypeScript with strict mode enabled")
                    MemoryResultRow(type: "preference", title: "ESM modules", content: "Prefers ESM imports over CommonJS")
                }
                .padding(DesignTokens.Spacing.md)
            }
        }
    }
}

struct MemoryResultRow: View {
    let type: String
    let title: String
    let content: String

    private var typeColor: Color {
        switch type {
        case "fact": return DesignTokens.Colors.success
        case "preference": return DesignTokens.Colors.primaryAccent
        case "learning": return DesignTokens.Colors.warning
        default: return DesignTokens.Colors.textSecondary
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DesignTokens.Spacing.xs) {
            HStack {
                Text(type.uppercased())
                    .font(.system(size: 9, weight: .bold))
                    .foregroundColor(typeColor)
                    .padding(.horizontal, 4)
                    .padding(.vertical, 2)
                    .background(typeColor.opacity(0.2))
                    .cornerRadius(3)

                Spacer()
            }

            Text(title)
                .font(DesignTokens.Typography.emphasis)
                .foregroundColor(DesignTokens.Colors.textPrimary)

            Text(content)
                .font(DesignTokens.Typography.body)
                .foregroundColor(DesignTokens.Colors.textSecondary)
                .lineLimit(2)
        }
        .padding(DesignTokens.Spacing.sm)
        .background(DesignTokens.Colors.glassSurface)
        .cornerRadius(DesignTokens.Radius.card)
    }
}
