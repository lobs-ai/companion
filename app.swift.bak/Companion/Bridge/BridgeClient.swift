import Foundation
import Network
import Combine

final class BridgeClient: NSObject, ObservableObject {
    @Published var isConnected = false
    @Published var lastError: String?

    weak var delegate: BridgeClientDelegate?

    private var connection: NWConnection?
    private let queue = DispatchQueue(label: "com.lobs.companion.bridge")
    private var requestId = 0
    private var buffer = Data()

    func connect(to path: String) {
        let endpoint = NWEndpoint.unix(path: path)
        connection = NWConnection(to: endpoint, using: .tcp)

        connection?.stateUpdateHandler = { [weak self] state in
            DispatchQueue.main.async {
                switch state {
                case .ready:
                    self?.isConnected = true
                    self?.delegate?.bridgeDidConnect()
                    self?.startReceiving()
                case .failed(let error):
                    self?.isConnected = false
                    self?.lastError = error.localizedDescription
                    self?.delegate?.bridgeDidDisconnect(error: error)
                case .cancelled:
                    self?.isConnected = false
                    self?.delegate?.bridgeDidDisconnect(error: nil)
                default:
                    break
                }
            }
        }

        connection?.start(queue: queue)
    }

    func disconnect() {
        connection?.cancel()
        connection = nil
        DispatchQueue.main.async {
            self.isConnected = false
        }
    }

    func sendUserMessage(_ message: String, requestId: String) {
        let params: [String: Any] = ["message": message, "requestId": requestId]
        send(method: "user_message", params: params)
    }

    func sendToolResult(requestId: String, toolUseId: String, output: String, isError: Bool) {
        let params: [String: Any] = ["requestId": requestId, "toolUseId": toolUseId, "output": output, "isError": isError]
        send(method: "tool_result", params: params)
    }

    func sendConfirmTool(requestId: String, approved: Bool) {
        let params: [String: Any] = ["requestId": requestId, "approved": approved]
        send(method: "confirm_tool", params: params)
    }

    func sendCancel(requestId: String) {
        let params: [String: Any] = ["requestId": requestId]
        send(method: "cancel", params: params)
    }

    func sendSetProject(_ projectPath: String) {
        let params: [String: Any] = ["projectPath": projectPath]
        send(method: "set_project", params: params)
    }

    func sendShutdown() {
        send(method: "shutdown", params: nil)
    }

    private func send(method: String, params: [String: Any]?) {
        var rpc: [String: Any] = ["jsonrpc": "2.0", "method": method]
        if let params = params {
            rpc["params"] = params
        }
        rpc["id"] = nextRequestId()

        guard let data = try? JSONSerialization.data(withJSONObject: rpc),
              let line = String(data: data, encoding: .utf8) else {
            return
        }

        let message = line + "\n"
        connection?.send(content: message.data(using: .utf8), completion: .contentProcessed { [weak self] error in
            if let error = error {
                DispatchQueue.main.async {
                    self?.lastError = error.localizedDescription
                }
            }
        })
    }

    private func nextRequestId() -> String {
        requestId += 1
        return "swift-\(requestId)-\(Date().timeIntervalSince1970)"
    }

    private func startReceiving() {
        connection?.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isComplete, error in
            if let data = data {
                self?.buffer.append(data)
                self?.processBuffer()
            }
            if let error = error {
                DispatchQueue.main.async {
                    self?.lastError = error.localizedDescription
                }
                return
            }
            if isComplete {
                self?.delegate?.bridgeDidDisconnect(error: nil)
                return
            }
            self?.startReceiving()
        }
    }

    private func processBuffer() {
        guard let range = buffer.range(of: Data("\n".utf8)) else { return }
        let lineData = buffer.subdata(in: 0..<range.lowerBound)
        buffer.removeSubrange(0..<range.upperBound)

        guard let line = String(data: lineData, encoding: .utf8),
              let data = line.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return
        }

        DispatchQueue.main.async { [weak self] in
            self?.handleMessage(json)
        }

        if !buffer.isEmpty {
            processBuffer()
        }
    }

    private func handleMessage(_ json: [String: Any]) {
        guard let method = json["method"] as? String else { return }
        let params = json["params"] as? [String: Any] ?? [:]

        switch method {
        case "token":
            let text = params["text"] as? String ?? ""
            delegate?.bridgeDidReceiveToken(text)

        case "tool_call":
            let toolUseId = params["toolUseId"] as? String ?? ""
            let name = params["name"] as? String ?? ""
            let input = params["input"] as? [String: Any] ?? [:]
            let requiresConfirmation = params["requiresConfirmation"] as? Bool ?? false
            let reason = params["reason"] as? String

            var toolInput: [String: AnyCodable] = [:]
            for (k, v) in input {
                toolInput[k] = AnyCodable(v)
            }

            let toolCall = ToolCall(
                id: toolUseId,
                name: name,
                input: toolInput,
                requiresConfirmation: requiresConfirmation,
                status: requiresConfirmation ? .pending : .executing
            )
            delegate?.bridgeDidReceiveToolCall(toolCall)

        case "tool_output":
            let toolUseId = params["toolUseId"] as? String ?? ""
            let output = params["output"] as? String ?? ""
            let isError = params["isError"] as? Bool ?? false
            delegate?.bridgeDidReceiveToolOutput(toolUseId, output: output, isError: isError)

        case "status":
            let status = params["status"] as? String ?? ""
            let requestId = params["requestId"] as? String
            let message = params["message"] as? String
            delegate?.bridgeDidReceiveStatus(status, requestId: requestId, message: message)

        case "session_state":
            let sessionId = params["sessionId"] as? String ?? ""
            let currentTurn = params["currentTurn"] as? Int ?? 0
            let lastActivity = params["lastActivity"] as? String ?? ""
            delegate?.bridgeDidReceiveSessionState(sessionId, currentTurn: currentTurn, lastActivity: lastActivity)

        case "error":
            let code = params["code"] as? Int ?? 0
            let message = params["message"] as? String ?? ""
            delegate?.bridgeDidReceiveError(code, message: message)

        default:
            print("Unknown bridge message: \(method)")
        }
    }
}

protocol BridgeClientDelegate: AnyObject {
    func bridgeDidConnect()
    func bridgeDidDisconnect(error: Error?)
    func bridgeDidReceiveToken(_ text: String)
    func bridgeDidReceiveToolCall(_ toolCall: ToolCall)
    func bridgeDidReceiveToolOutput(_ toolUseId: String, output: String, isError: Bool)
    func bridgeDidReceiveStatus(_ status: String, requestId: String?, message: String?)
    func bridgeDidReceiveSessionState(_ sessionId: String, currentTurn: Int, lastActivity: String)
    func bridgeDidReceiveError(_ code: Int, message: String)
}
