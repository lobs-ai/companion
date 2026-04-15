import Foundation

enum MessageRole: String, Codable {
    case user
    case assistant
}

struct Message: Identifiable, Codable {
    let id: String
    let role: MessageRole
    var content: String
    let timestamp: Date
    var toolCalls: [ToolCall]?

    init(id: String = UUID().uuidString, role: MessageRole, content: String, timestamp: Date = Date(), toolCalls: [ToolCall]? = nil) {
        self.id = id
        self.role = role
        self.content = content
        self.timestamp = timestamp
        self.toolCalls = toolCalls
    }
}

struct ToolCall: Identifiable, Codable {
    let id: String
    let name: String
    let input: [String: AnyCodable]
    let requiresConfirmation: Bool
    var status: ToolCallStatus
    var output: String?

    enum ToolCallStatus: String, Codable {
        case pending
        case confirmed
        case denied
        case executing
        case completed
        case failed
    }
}

struct AnyCodable: Codable {
    let value: Any

    init(_ value: Any) {
        self.value = value
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let string = try? container.decode(String.self) {
            value = string
        } else if let int = try? container.decode(Int.self) {
            value = int
        } else if let double = try? container.decode(Double.self) {
            value = double
        } else if let bool = try? container.decode(Bool.self) {
            value = bool
        } else if let dict = try? container.decode([String: AnyCodable].self) {
            value = dict.mapValues { $0.value }
        } else if let array = try? container.decode([AnyCodable].self) {
            value = array.map { $0.value }
        } else {
            value = NSNull()
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch value {
        case let string as String:
            try container.encode(string)
        case let int as Int:
            try container.encode(int)
        case let double as Double:
            try container.encode(double)
        case let bool as Bool:
            try container.encode(bool)
        case let dict as [String: Any]:
            try container.encode(dict.mapValues { AnyCodable($0) })
        case let array as [Any]:
            try container.encode(array.map { AnyCodable($0) })
        default:
            try container.encodeNil()
        }
    }
}

struct Session: Identifiable, Codable {
    let id: String
    var title: String
    let projectPath: String
    let projectName: String
    let createdAt: Date
    var lastActivity: Date
    var messages: [Message]
    var currentTurn: Int

    init(id: String = UUID().uuidString, title: String, projectPath: String, projectName: String, createdAt: Date = Date(), lastActivity: Date = Date(), messages: [Message] = [], currentTurn: Int = 0) {
        self.id = id
        self.title = title
        self.projectPath = projectPath
        self.projectName = projectName
        self.createdAt = createdAt
        self.lastActivity = lastActivity
        self.messages = messages
        self.currentTurn = currentTurn
    }
}

struct Project: Identifiable, Codable, Hashable {
    let id: String
    let path: String
    let name: String
    let lastAccessed: Date

    func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }

    static func == (lhs: Project, rhs: Project) -> Bool {
        lhs.id == rhs.id
    }
}

enum Panel: String, CaseIterable {
    case context
    case conversation
    case toolOutput

    var title: String {
        switch self {
        case .context: return "Context"
        case .conversation: return "Conversation"
        case .toolOutput: return "Tool Output"
        }
    }

    var keyboardShortcut: String {
        switch self {
        case .context: return "B"
        case .conversation: return ""
        case .toolOutput: return "J"
        }
    }
}

final class AppState: ObservableObject {
    @Published var currentProject: Project?
    @Published var sessions: [Session] = []
    @Published var currentSession: Session?
    @Published var isConnected = false
    @Published var isThinking = false
    @Published var visiblePanels: Set<Panel> = [.context, .conversation, .toolOutput]

    @Published var contextPanelWidth: CGFloat = 280
    @Published var toolPanelWidth: CGFloat = 400

    @Published var selectedProvider: String = "anthropic"
    @Published var selectedModel: String = "claude-sonnet-4-20250514"
    @Published var temperature: Double = 0.7

    @Published var showCommandPalette = false
    @Published var showSettings = false
    @Published var showAbout = false

    private let userDefaults = UserDefaults.standard

    init() {
        visiblePanels = [.context, .conversation, .toolOutput]
        loadPersistedState()
    }

    func loadPersistedState() {
        contextPanelWidth = CGFloat(userDefaults.float(forKey: "contextPanelWidth"))
        if contextPanelWidth == 0 { contextPanelWidth = 280 }

        toolPanelWidth = CGFloat(userDefaults.float(forKey: "toolPanelWidth"))
        if toolPanelWidth == 0 { toolPanelWidth = 400 }

        if let provider = userDefaults.string(forKey: "selectedProvider") {
            selectedProvider = provider
        }
        if let model = userDefaults.string(forKey: "selectedModel") {
            selectedModel = model
        }
        temperature = userDefaults.double(forKey: "temperature")
        if temperature == 0 { temperature = 0.7 }
    }

    func persistState() {
        userDefaults.set(Float(contextPanelWidth), forKey: "contextPanelWidth")
        userDefaults.set(Float(toolPanelWidth), forKey: "toolPanelWidth")
        userDefaults.set(selectedProvider, forKey: "selectedProvider")
        userDefaults.set(selectedModel, forKey: "selectedModel")
        userDefaults.set(temperature, forKey: "temperature")
    }
}
