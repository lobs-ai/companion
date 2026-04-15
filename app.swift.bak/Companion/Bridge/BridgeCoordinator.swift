import SwiftUI
import Combine

final class BridgeCoordinator: ObservableObject, BridgeClientDelegate {
    @Published var isConnected = false
    @Published var isThinking = false
    @Published var toolOutputs: [ToolOutput] = []
    @Published var pendingToolCalls: [String: ToolCall] = [:]

    weak var appState: AppState?
    private let bridgeClient: BridgeClient

    init(bridgeClient: BridgeClient) {
        self.bridgeClient = bridgeClient
        self.bridgeClient.delegate = self
    }

    func connect(to path: String) {
        bridgeClient.connect(to: path)
    }

    func disconnect() {
        bridgeClient.disconnect()
    }

    func sendMessage(_ message: String) {
        guard let session = appState?.currentSession else { return }

        let userMessage = Message(role: .user, content: message)
        var updatedSession = session
        updatedSession.messages.append(userMessage)
        appState?.currentSession = updatedSession

        let requestId = "req-\(Date().timeIntervalSince1970)"
        bridgeClient.sendUserMessage(message, requestId: requestId)
    }

    func approveTool(_ toolUseId: String, approved: Bool) {
        bridgeClient.sendConfirmTool(requestId: toolUseId, approved: approved)
    }

    // MARK: - BridgeClientDelegate

    func bridgeDidConnect() {
        DispatchQueue.main.async {
            self.isConnected = true
            self.appState?.isConnected = true
        }
    }

    func bridgeDidDisconnect(error: Error?) {
        DispatchQueue.main.async {
            self.isConnected = false
            self.appState?.isConnected = false
        }
    }

    func bridgeDidReceiveToken(_ text: String) {
        DispatchQueue.main.async {
            guard var session = self.appState?.currentSession,
                  var lastMessage = session.messages.last,
                  lastMessage.role == .assistant else { return }

            lastMessage.content += text
            if let index = session.messages.lastIndex(where: { $0.id == lastMessage.id }) {
                session.messages[index] = lastMessage
                self.appState?.currentSession = session
            }
        }
    }

    func bridgeDidReceiveToolCall(_ toolCall: ToolCall) {
        DispatchQueue.main.async {
            self.pendingToolCalls[toolCall.id] = toolCall

            guard var session = self.appState?.currentSession else { return }

            if session.messages.last?.role == .user {
                let newMessage = Message(role: .assistant, content: "", toolCalls: [toolCall])
                session.messages.append(newMessage)
            } else {
                if var lastMsg = session.messages.last, var toolCalls = lastMsg.toolCalls {
                    toolCalls.append(toolCall)
                    lastMsg.toolCalls = toolCalls
                    if let index = session.messages.lastIndex(where: { $0.id == lastMsg.id }) {
                        session.messages[index] = lastMsg
                    }
                }
            }
            self.appState?.currentSession = session
        }
    }

    func bridgeDidReceiveToolOutput(_ toolUseId: String, output: String, isError: Bool) {
        DispatchQueue.main.async {
            let toolName = self.pendingToolCalls[toolUseId]?.name ?? "unknown"
            let newOutput = ToolOutput(
                toolName: toolName,
                output: output,
                isError: isError,
                timestamp: Date()
            )
            self.toolOutputs.append(newOutput)
            self.pendingToolCalls.removeValue(forKey: toolUseId)
        }
    }

    func bridgeDidReceiveStatus(_ status: String, requestId: String?, message: String?) {
        DispatchQueue.main.async {
            switch status {
            case "thinking":
                self.isThinking = true
                self.appState?.isThinking = true
            case "complete", "error", "cancelled":
                self.isThinking = false
                self.appState?.isThinking = false
            default:
                break
            }
        }
    }

    func bridgeDidReceiveSessionState(_ sessionId: String, currentTurn: Int, lastActivity: String) {
        DispatchQueue.main.async {
            if self.appState?.currentSession == nil {
                self.appState?.currentSession = Session(
                    id: sessionId,
                    title: "Session",
                    projectPath: "",
                    projectName: ""
                )
            }
            self.appState?.currentSession?.currentTurn = currentTurn
        }
    }

    func bridgeDidReceiveError(_ code: Int, message: String) {
        DispatchQueue.main.async {
            self.isThinking = false
            self.appState?.isThinking = false
            print("Bridge error: \(code) - \(message)")
        }
    }
}
