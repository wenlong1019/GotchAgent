import GotchAgentClient
import Testing

@Suite("GotchAgentClient scaffold")
struct SmokeTests {
    @Test func exposesVersionMetadata() {
        #expect(!GotchAgentClientVersion.current.isEmpty)
        #expect(GotchAgentClientVersion.protocolVersion == 1)
    }
}
