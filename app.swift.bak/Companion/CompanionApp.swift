import SwiftUI

struct ContentView: View {
    @EnvironmentObject var appState: AppState
    @StateObject private var bridgeClient = BridgeClient()
    @StateObject private var coordinator: BridgeCoordinator
    @State private var inputText = ""

    private let socketPath = "/Users/rafe/.lobs-companion/run/agent.sock"

    init() {
        let client = BridgeClient()
        _bridgeClient = StateObject(wrappedValue: client)
        _coordinator = StateObject(wrappedValue: BridgeCoordinator(bridgeClient: client))
    }

    var body: some View {
        ZStack {
            HSplitView {
                if appState.visiblePanels.contains(.context) {
                    ContextPanel(appState: appState)
                        .frame(minWidth: 200, idealWidth: appState.contextPanelWidth, maxWidth: 400)
                }

                ConversationPanel(
                    appState: appState,
                    onSendMessage: { message in
                        sendMessage(message)
                    }
                )

                if appState.visiblePanels.contains(.toolOutput) {
                    ToolOutputPanel(toolOutputs: coordinator.toolOutputs)
                        .frame(minWidth: 250, idealWidth: appState.toolPanelWidth, maxWidth: 600)
                }
            }
            .background(DesignTokens.Colors.background)

            VStack {
                Spacer()
                InputBar(text: $inputText) {
                    if !inputText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        sendMessage(inputText)
                        inputText = ""
                    }
                }
            }

            if appState.showCommandPalette {
                CommandPalette(isPresented: $appState.showCommandPalette)
            }

            if !coordinator.isConnected {
                DisconnectedBanner {
                    coordinator.connect(to: socketPath)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DesignTokens.Colors.background)
        .onAppear {
            coordinator.appState = appState
            coordinator.connect(to: socketPath)
        }
        .onDisappear {
            coordinator.disconnect()
        }
    }

    private func sendMessage(_ message: String) {
        coordinator.sendMessage(message)
    }
}

struct DisconnectedBanner: View {
    let onRetry: () -> Void

    var body: some View {
        VStack {
            HStack {
                Image(systemName: "wifi.exclamationmark")
                Text("Disconnected from runtime")
                    .font(DesignTokens.Typography.body)
                Spacer()
                Button("Reconnect") {
                    onRetry()
                }
                .buttonStyle(.borderedProminent)
            }
            .padding()
            .background(DesignTokens.Colors.warning.opacity(0.2))
            .foregroundColor(DesignTokens.Colors.warning)

            Spacer()
        }
    }
}

@main
struct CompanionApp: App {
    @StateObject private var appState = AppState()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(appState)
                .frame(minWidth: 800, minHeight: 600)
                .sheet(isPresented: $appState.showSettings) {
                    SettingsView(isPresented: $appState.showSettings)
                        .environmentObject(appState)
                }
                .sheet(isPresented: $appState.showAbout) {
                    AboutView(isPresented: $appState.showAbout)
                }
        }
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("New Session") {
                    appState.currentSession = nil
                }
                .keyboardShortcut("n", modifiers: [.command])
            }

            CommandGroup(after: .newItem) {
                Button("Save Session") {
                    appState.persistState()
                }
                .keyboardShortcut("s", modifiers: [.command])
            }

            CommandMenu("View") {
                Button("Toggle Context Panel") {
                    togglePanel(.context)
                }
                .keyboardShortcut("b", modifiers: [.command])

                Button("Toggle Tool Output Panel") {
                    togglePanel(.toolOutput)
                }
                .keyboardShortcut("j", modifiers: [.command])

                Divider()

                Button("Command Palette") {
                    appState.showCommandPalette = true
                }
                .keyboardShortcut("k", modifiers: [.command])

                Button("Settings") {
                    appState.showSettings = true
                }
                .keyboardShortcut(",", modifiers: [.command])
            }

            CommandMenu("Window") {
                Button("About Companion") {
                    appState.showAbout = true
                }
            }
        }
    }

    private func togglePanel(_ panel: Panel) {
        if appState.visiblePanels.contains(panel) {
            appState.visiblePanels.remove(panel)
        } else {
            appState.visiblePanels.insert(panel)
        }
    }
}
