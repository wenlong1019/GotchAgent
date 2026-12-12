import SwiftUI

/// Semantic color tokens for the GotchAgent rendering components.
///
/// Three fixed palettes are provided: `.light`, `.dark`, and `.oled`
/// (dark with pure-black backgrounds for OLED displays). The app injects
/// the palette via the environment (`.gotchagentTheme(_:)`); components read it
/// through `@Environment(\.gotchagentTheme)`.
///
/// Deliberately minimal — plain value type, fixed token set, no theming DSL.
public struct GotchAgentTheme: Equatable, Sendable {
    public enum Variant: String, Equatable, Sendable {
        case light
        case dark
        case oled
    }

    public var variant: Variant

    // MARK: Core surfaces & text

    public var background: Color
    public var surface: Color
    public var textPrimary: Color
    public var textSecondary: Color
    public var textHint: Color
    public var divider: Color

    // MARK: Semantic accents

    public var accent: Color
    public var link: Color
    public var success: Color
    public var warning: Color
    public var danger: Color

    // MARK: Code

    public var codeBackground: Color
    public var codeHeaderBackground: Color
    public var inlineCodeBackground: Color
    public var inlineCodeForeground: Color

    // MARK: Markdown blocks

    public var quoteBar: Color
    public var quoteBackground: Color
    public var tableHeaderBackground: Color

    // MARK: Diff

    public var diffAddedBackground: Color
    public var diffAddedForeground: Color
    public var diffRemovedBackground: Color
    public var diffRemovedForeground: Color
    public var hunkHeaderBackground: Color

    /// True for the `.dark` and `.oled` palettes (drives e.g. the
    /// highlight.js theme choice in `CodeBlockView`).
    public var isDark: Bool { variant != .light }

    // MARK: - Palettes

    public static let light = GotchAgentTheme(
        variant: .light,
        background: Color(gotchagentHex: 0xFFFFFF),
        surface: Color(gotchagentHex: 0xF6F7F9),
        textPrimary: Color(gotchagentHex: 0x1C1D22),
        textSecondary: Color(gotchagentHex: 0x52555E),
        textHint: Color(gotchagentHex: 0x8A8D96),
        divider: Color(gotchagentHex: 0xE5E7EB),
        accent: Color(gotchagentHex: 0x3B82F6),
        link: Color(gotchagentHex: 0x2563EB),
        success: Color(gotchagentHex: 0x16A34A),
        warning: Color(gotchagentHex: 0xD97706),
        danger: Color(gotchagentHex: 0xDC2626),
        codeBackground: Color(gotchagentHex: 0xF6F8FA),
        codeHeaderBackground: Color(gotchagentHex: 0xEEF1F4),
        inlineCodeBackground: Color(gotchagentHex: 0xEEF1F4),
        inlineCodeForeground: Color(gotchagentHex: 0x1C1D22),
        quoteBar: Color(gotchagentHex: 0xD1D5DB),
        quoteBackground: Color(gotchagentHex: 0xF8F9FB),
        tableHeaderBackground: Color(gotchagentHex: 0xF2F4F7),
        diffAddedBackground: Color(gotchagentHex: 0xDDF4E4),
        diffAddedForeground: Color(gotchagentHex: 0x116329),
        diffRemovedBackground: Color(gotchagentHex: 0xFFEBE9),
        diffRemovedForeground: Color(gotchagentHex: 0xA40E26),
        hunkHeaderBackground: Color(gotchagentHex: 0xF1F8FF)
    )

    public static let dark = GotchAgentTheme(
        variant: .dark,
        background: Color(gotchagentHex: 0x0F1115),
        surface: Color(gotchagentHex: 0x171A21),
        textPrimary: Color(gotchagentHex: 0xE8EAED),
        textSecondary: Color(gotchagentHex: 0xA8ADB8),
        textHint: Color(gotchagentHex: 0x6E7481),
        divider: Color(gotchagentHex: 0x2A2E37),
        accent: Color(gotchagentHex: 0x6C9EFF),
        link: Color(gotchagentHex: 0x7CA9FF),
        success: Color(gotchagentHex: 0x3FB950),
        warning: Color(gotchagentHex: 0xD29922),
        danger: Color(gotchagentHex: 0xF85149),
        codeBackground: Color(gotchagentHex: 0x161B22),
        codeHeaderBackground: Color(gotchagentHex: 0x1F242D),
        inlineCodeBackground: Color(gotchagentHex: 0x262C36),
        inlineCodeForeground: Color(gotchagentHex: 0xE8EAED),
        quoteBar: Color(gotchagentHex: 0x3B4048),
        quoteBackground: Color(gotchagentHex: 0x14171C),
        tableHeaderBackground: Color(gotchagentHex: 0x1C2028),
        diffAddedBackground: Color(gotchagentHex: 0x12261E),
        diffAddedForeground: Color(gotchagentHex: 0x3FB950),
        diffRemovedBackground: Color(gotchagentHex: 0x2D1215),
        diffRemovedForeground: Color(gotchagentHex: 0xF85149),
        hunkHeaderBackground: Color(gotchagentHex: 0x161F2E)
    )

    /// Dark palette on pure-black backgrounds (OLED power saving).
    public static let oled: GotchAgentTheme = {
        var theme = GotchAgentTheme.dark
        theme.variant = .oled
        theme.background = Color(gotchagentHex: 0x000000)
        theme.surface = Color(gotchagentHex: 0x0A0A0C)
        theme.codeBackground = Color(gotchagentHex: 0x0B0D10)
        theme.codeHeaderBackground = Color(gotchagentHex: 0x101318)
        theme.quoteBackground = Color(gotchagentHex: 0x050608)
        theme.tableHeaderBackground = Color(gotchagentHex: 0x101216)
        theme.divider = Color(gotchagentHex: 0x1F2329)
        return theme
    }()

    /// Convenience mapping from the system color scheme.
    public static func resolve(for colorScheme: ColorScheme, oledDark: Bool = false) -> GotchAgentTheme {
        switch colorScheme {
        case .dark: return oledDark ? .oled : .dark
        default: return .light
        }
    }
}

extension Color {
    /// 0xRRGGBB constant color (sRGB, full opacity).
    init(gotchagentHex hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0,
            opacity: 1.0
        )
    }
}

// MARK: - Environment plumbing

private struct GotchAgentThemeKey: EnvironmentKey {
    static let defaultValue = GotchAgentTheme.light
}

public extension EnvironmentValues {
    /// The active GotchAgent palette. Defaults to `.light`; the app is expected to
    /// inject the palette matching the system appearance at its root:
    ///
    ///     ContentView().gotchagentTheme(.resolve(for: colorScheme, oledDark: prefersOLED))
    var gotchagentTheme: GotchAgentTheme {
        get { self[GotchAgentThemeKey.self] }
        set { self[GotchAgentThemeKey.self] = newValue }
    }
}

public extension View {
    /// Injects a GotchAgent palette for this subtree.
    func gotchagentTheme(_ theme: GotchAgentTheme) -> some View {
        environment(\.gotchagentTheme, theme)
    }
}
