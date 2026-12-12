import SwiftUI
import GotchAgentUI
import Testing

@Suite("GotchAgentTheme")
struct ThemeTests {
    @Test func variantsAndDarkFlag() {
        #expect(GotchAgentTheme.light.variant == .light)
        #expect(GotchAgentTheme.dark.variant == .dark)
        #expect(GotchAgentTheme.oled.variant == .oled)
        #expect(!GotchAgentTheme.light.isDark)
        #expect(GotchAgentTheme.dark.isDark)
        #expect(GotchAgentTheme.oled.isDark)
    }

    @Test func oledUsesPureBlackBackground() {
        #expect(GotchAgentTheme.oled.background == Color(.sRGB, red: 0, green: 0, blue: 0, opacity: 1))
        // Everything else inherits the dark palette.
        #expect(GotchAgentTheme.oled.textPrimary == GotchAgentTheme.dark.textPrimary)
        #expect(GotchAgentTheme.oled.diffAddedBackground == GotchAgentTheme.dark.diffAddedBackground)
    }

    @Test func palettesAreDistinct() {
        #expect(GotchAgentTheme.light != GotchAgentTheme.dark)
        #expect(GotchAgentTheme.dark != GotchAgentTheme.oled)
    }

    @Test func resolveMapsColorScheme() {
        #expect(GotchAgentTheme.resolve(for: .light) == .light)
        #expect(GotchAgentTheme.resolve(for: .dark) == .dark)
        #expect(GotchAgentTheme.resolve(for: .dark, oledDark: true) == .oled)
        #expect(GotchAgentTheme.resolve(for: .light, oledDark: true) == .light)
    }
}
