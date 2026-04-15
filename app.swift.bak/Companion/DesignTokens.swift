import SwiftUI

enum DesignTokens {
    enum Colors {
        static let background = Color(hex: "0A0A0F")
        static let glassSurface = Color.white.opacity(0.05)
        static let primaryAccent = Color(hex: "6366F1")
        static let success = Color(hex: "10B981")
        static let warning = Color(hex: "F59E0B")
        static let textPrimary = Color(hex: "F1F5F9")
        static let textSecondary = Color(hex: "64748B")
        static let textMuted = Color(hex: "334155")
        static let border = Color.white.opacity(0.08)
    }

    enum Typography {
        static let display = Font.system(size: 32, weight: .bold, design: .default)
        static let sectionHead = Font.system(size: 20, weight: .semibold, design: .default)
        static let emphasis = Font.system(size: 15, weight: .medium, design: .default)
        static let body = Font.system(size: 13, weight: .regular, design: .default)
        static let muted = Font.system(size: 11, weight: .regular, design: .default)
        static let code = Font.system(size: 13, weight: .regular, design: .monospaced)
    }

    enum Spacing {
        static let unit = 4.0
        static let xs = unit * 2
        static let sm = unit * 3
        static let md = unit * 4
        static let lg = unit * 6
        static let xl = unit * 8
        static let xxl = unit * 12
    }

    enum Radius {
        static let card = 8.0
        static let panel = 12.0
        static let modal = 20.0
    }
}

extension Color {
    init(hex: String) {
        let hex = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: hex).scanHexInt64(&int)
        let a, r, g, b: UInt64
        switch hex.count {
        case 3:
            (a, r, g, b) = (255, (int >> 8) * 17, (int >> 4 & 0xF) * 17, (int & 0xF) * 17)
        case 6:
            (a, r, g, b) = (255, int >> 16, int >> 8 & 0xFF, int & 0xFF)
        case 8:
            (a, r, g, b) = (int >> 24, int >> 16 & 0xFF, int >> 8 & 0xFF, int & 0xFF)
        default:
            (a, r, g, b) = (255, 0, 0, 0)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255,
            green: Double(g) / 255,
            blue: Double(b) / 255,
            opacity: Double(a) / 255
        )
    }
}
