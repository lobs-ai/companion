import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var appState: AppState
    @Binding var isPresented: Bool

    @State private var anthropicKey = ""
    @State private var openaiKey = ""
    @State private var openrouterKey = ""
    @State private var showRestartAlert = false
    @State private var keysSaved = false

    private let keysPath: String

    init(isPresented: Binding<Bool>) {
        self._isPresented = isPresented
        self.keysPath = NSHomeDirectory() + "/.lobs-companion/keys.json"
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Settings")
                    .font(DesignTokens.Typography.sectionHead)
                    .foregroundColor(DesignTokens.Colors.textPrimary)
                Spacer()
                Button(action: { isPresented = false }) {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundColor(DesignTokens.Colors.textMuted)
                        .font(.system(size: 20))
                }
            }
            .padding(DesignTokens.Spacing.md)
            .background(DesignTokens.Colors.glassSurface)

            Divider()
                .background(DesignTokens.Colors.border)

            ScrollView {
                VStack(alignment: .leading, spacing: DesignTokens.Spacing.lg) {
                    Section {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            Text("API Keys")
                                .font(DesignTokens.Typography.muted)
                                .foregroundColor(DesignTokens.Colors.textMuted)

                            TextField("Anthropic API Key", text: $anthropicKey)
                                .textFieldStyle(.plain)
                                .font(DesignTokens.Typography.code)
                                .padding(DesignTokens.Spacing.sm)
                                .background(DesignTokens.Colors.glassSurface)
                                .cornerRadius(DesignTokens.Radius.card)

                            TextField("OpenAI API Key", text: $openaiKey)
                                .textFieldStyle(.plain)
                                .font(DesignTokens.Typography.code)
                                .padding(DesignTokens.Spacing.sm)
                                .background(DesignTokens.Colors.glassSurface)
                                .cornerRadius(DesignTokens.Radius.card)

                            TextField("OpenRouter API Key", text: $openrouterKey)
                                .textFieldStyle(.plain)
                                .font(DesignTokens.Typography.code)
                                .padding(DesignTokens.Spacing.sm)
                                .background(DesignTokens.Colors.glassSurface)
                                .cornerRadius(DesignTokens.Radius.card)

                            if keysSaved {
                                Text("Keys saved. Restart daemon to apply.")
                                    .font(DesignTokens.Typography.muted)
                                    .foregroundColor(DesignTokens.Colors.success)
                            }

                            Button("Save Keys") {
                                saveKeys()
                            }
                            .buttonStyle(.borderedProminent)
                            .padding(.top, DesignTokens.Spacing.xs)
                        }
                    }

                    Section {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            Text("Provider")
                                .font(DesignTokens.Typography.muted)
                                .foregroundColor(DesignTokens.Colors.textMuted)

                            Picker("Provider", selection: $appState.selectedProvider) {
                                Text("Anthropic").tag("anthropic")
                                Text("OpenAI").tag("openai")
                            }
                            .pickerStyle(.segmented)
                        }

                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            Text("Model: \(appState.selectedModel)")
                                .font(DesignTokens.Typography.muted)
                                .foregroundColor(DesignTokens.Colors.textMuted)

                            Picker("Model", selection: $appState.selectedModel) {
                                if appState.selectedProvider == "anthropic" {
                                    Text("Claude Sonnet 4").tag("claude-sonnet-4-20250514")
                                    Text("Claude Opus 4").tag("claude-opus-4-20250514")
                                    Text("Claude Haiku").tag("claude-haiku-4-20250514")
                                } else {
                                    Text("GPT-4o").tag("gpt-4o")
                                    Text("GPT-4o Mini").tag("gpt-4o-mini")
                                }
                            }
                            .pickerStyle(.menu)
                            .padding(DesignTokens.Spacing.sm)
                            .background(DesignTokens.Colors.glassSurface)
                            .cornerRadius(DesignTokens.Radius.card)
                        }
                    }

                    Section {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            Text("Temperature: \(String(format: "%.1f", appState.temperature))")
                                .font(DesignTokens.Typography.muted)
                                .foregroundColor(DesignTokens.Colors.textMuted)

                            Slider(value: $appState.temperature, in: 0...1, step: 0.1)
                                .tint(DesignTokens.Colors.primaryAccent)
                        }
                    }

                    Section {
                        VStack(alignment: .leading, spacing: DesignTokens.Spacing.sm) {
                            Text("Panel Widths")
                                .font(DesignTokens.Typography.muted)
                                .foregroundColor(DesignTokens.Colors.textMuted)

                            HStack {
                                Text("Context")
                                    .font(DesignTokens.Typography.body)
                                Spacer()
                                Text("\(Int(appState.contextPanelWidth))px")
                                    .font(DesignTokens.Typography.muted)
                            }

                            HStack {
                                Text("Tool Output")
                                    .font(DesignTokens.Typography.body)
                                Spacer()
                                Text("\(Int(appState.toolPanelWidth))px")
                                    .font(DesignTokens.Typography.muted)
                            }
                        }
                    }

                    Spacer()
                }
                .padding(DesignTokens.Spacing.md)
            }
        }
        .frame(width: 350, height: 550)
        .background(DesignTokens.Colors.background)
        .cornerRadius(DesignTokens.Radius.modal)
        .shadow(color: .black.opacity(0.3), radius: 20)
        .onAppear {
            loadKeys()
        }
        .onChange(of: appState.selectedProvider) { _, _ in
            appState.persistState()
        }
        .onChange(of: appState.selectedModel) { _, _ in
            appState.persistState()
        }
        .onChange(of: appState.temperature) { _, _ in
            appState.persistState()
        }
        .alert("Restart Required", isPresented: $showRestartAlert) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("API key changes will take effect after restarting the daemon.")
        }
    }

    private func loadKeys() {
        guard let data = FileManager.default.contents(atPath: keysPath),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: String] else {
            return
        }
        anthropicKey = json["anthropic"] ?? ""
        openaiKey = json["openai"] ?? ""
        openrouterKey = json["openrouter"] ?? ""
    }

    private func saveKeys() {
        let keys: [String: String] = [
            "anthropic": anthropicKey,
            "openai": openaiKey,
            "openrouter": openrouterKey
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: keys) else {
            return
        }
        FileManager.default.createFile(atPath: keysPath, contents: data)
        try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: keysPath)
        keysSaved = true
        showRestartAlert = true
    }
}

struct AboutView: View {
    @Binding var isPresented: Bool

    var body: some View {
        VStack(spacing: DesignTokens.Spacing.lg) {
            Image(systemName: "pawprint.fill")
                .font(.system(size: 60))
                .foregroundColor(DesignTokens.Colors.primaryAccent)

            Text("Companion")
                .font(DesignTokens.Typography.display)
                .foregroundColor(DesignTokens.Colors.textPrimary)

            Text("Version 0.1.0")
                .font(DesignTokens.Typography.body)
                .foregroundColor(DesignTokens.Colors.textSecondary)

            Text("A personal AI collaborator for macOS")
                .font(DesignTokens.Typography.body)
                .foregroundColor(DesignTokens.Colors.textMuted)
                .multilineTextAlignment(.center)

            Spacer()

            Button("Close") {
                isPresented = false
            }
            .buttonStyle(.borderedProminent)
        }
        .padding(DesignTokens.Spacing.xl)
        .frame(width: 300, height: 350)
        .background(DesignTokens.Colors.background)
        .cornerRadius(DesignTokens.Radius.modal)
        .shadow(color: .black.opacity(0.3), radius: 20)
    }
}
