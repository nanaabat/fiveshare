import SwiftUI

// Shared visual style for Aba's apps. Not a Grok, xAI, or Cursor brand kit.
// Visuad keeps its own name and logo. Uses SF Pro via Font.system.
// Primary colors match design/tokens.css (official --gc-* values, 2026-12-03).

enum GBTheme {
    static func color(_ light: UInt32, _ dark: UInt32, scheme: ColorScheme) -> Color {
        Color(hex: scheme == .dark ? dark : light)
    }
}

extension Color {
    static func gbBg(_ scheme: ColorScheme) -> Color { GBTheme.color(0xF9F8F7, 0x181716, scheme: scheme) }
    static func gbBgDeep(_ scheme: ColorScheme) -> Color { GBTheme.color(0xF9F8F7, 0x131211, scheme: scheme) }
    static func gbSurface(_ scheme: ColorScheme) -> Color { GBTheme.color(0xFEFEFC, 0x1D1C1B, scheme: scheme) }
    static func gbSurfaceTinted(_ scheme: ColorScheme) -> Color { GBTheme.color(0xF2F0EE, 0x1D1C1B, scheme: scheme) }
    static func gbElevated(_ scheme: ColorScheme) -> Color { GBTheme.color(0xFEFEFC, 0x201F1D, scheme: scheme) }
    static func gbText(_ scheme: ColorScheme) -> Color { GBTheme.color(0x2C2C2B, 0xFCFCFC, scheme: scheme) }
    static func gbTextSecondary(_ scheme: ColorScheme) -> Color { GBTheme.color(0x7E7A74, 0x9E9E9E, scheme: scheme) }
    static func gbTextMuted(_ scheme: ColorScheme) -> Color { GBTheme.color(0xA29E98, 0x858585, scheme: scheme) }
    static func gbTextFaint(_ scheme: ColorScheme) -> Color { GBTheme.color(0x5F5E59, 0x636363, scheme: scheme) }
    static func gbPrimary(_ scheme: ColorScheme) -> Color { GBTheme.color(0x2C2C2B, 0xFCFCFC, scheme: scheme) }
    static func gbOnPrimary(_ scheme: ColorScheme) -> Color { GBTheme.color(0xFEFEFC, 0x181716, scheme: scheme) }
    static func gbBorder(_ scheme: ColorScheme) -> Color { GBTheme.color(0xE6E5E3, 0xFFFFFF, scheme: scheme).opacity(scheme == .dark ? 0.06 : 1) }
    static let gbAccent = Color(hex: 0x1084FE)
    static let gbAccentHover = Color(hex: 0x4B9CFF)
    static func gbSuccess(_ scheme: ColorScheme) -> Color { GBTheme.color(0x05A95F, 0x00C972, scheme: scheme) }
    static func gbWarning(_ scheme: ColorScheme) -> Color { GBTheme.color(0xD77F02, 0xFF9800, scheme: scheme) }
    static let gbDanger = Color(hex: 0xFF263C)

    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

extension Font {
    static let gbDisplay = Font.system(size: 28, weight: .medium)
    static let gbTitle = Font.system(size: 20, weight: .medium)
    static let gbTitleSmall = Font.system(size: 17, weight: .semibold)
    static let gbBody = Font.system(size: 15, weight: .regular)
    static let gbChrome = Font.system(size: 14, weight: .regular)
    static let gbChromeMedium = Font.system(size: 14, weight: .medium)
    static let gbLabel = Font.system(size: 13, weight: .semibold)
    static let gbHint = Font.system(size: 12, weight: .regular)
    static let gbMono = Font.system(size: 13, weight: .regular, design: .monospaced)
}

enum GBMetrics {
    static let radiusControl: CGFloat = 10
    static let radiusRow: CGFloat = 12
    static let radiusCard: CGFloat = 16
    static let radiusBubble: CGFloat = 20
    static let radiusIsland: CGFloat = 22
    static let radiusDialog: CGFloat = 24
    static let rowHeight: CGFloat = 40
    static let sidebar: CGFloat = 256
    static let sidebarRail: CGFloat = 56
    static let contentMax: CGFloat = 800
}
