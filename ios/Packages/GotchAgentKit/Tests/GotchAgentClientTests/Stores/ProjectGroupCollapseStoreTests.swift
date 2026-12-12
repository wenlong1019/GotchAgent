import Foundation
import GotchAgentClient
import Testing

@Suite("ProjectGroupCollapseStore & ProjectGroupIdentity")
@MainActor
struct ProjectGroupCollapseStoreTests {
    @Test func buildsDistinctKeysPerMachineAndDisambiguatesSameMachineDuplicates() {
        let k1 = ProjectGroupIdentity.groupKey(machineId: "mac", path: "/Users/dev/work/gotchagent/")
        let k2 = ProjectGroupIdentity.groupKey(machineId: "mac", path: "/Users/dev/oss/gotchagent")
        let k3 = ProjectGroupIdentity.groupKey(machineId: "linux", path: "/Users/dev/work/gotchagent")
        let k4 = ProjectGroupIdentity.groupKey(machineId: "mac", path: nil)

        #expect(k1 != k2)
        #expect(k1 != k3)
        #expect(k1 == "mac|/Users/dev/work/gotchagent")

        let titles = ProjectGroupIdentity.disambiguatedTitles(for: [
            (key: k1, machineId: "mac", path: "/Users/dev/work/gotchagent/"),
            (key: k2, machineId: "mac", path: "/Users/dev/oss/gotchagent"),
            (key: k3, machineId: "linux", path: "/Users/dev/work/gotchagent"),
            (key: k4, machineId: "mac", path: nil),
        ])

        // Same machine duplicate basenames get shortest distinguishing parent suffix.
        #expect(titles[k1] == "work/gotchagent")
        #expect(titles[k2] == "oss/gotchagent")
        // Different machine has no collision on that machine, so keeps clean basename.
        #expect(titles[k3] == "gotchagent")
        #expect(titles[k4] == "Other")
    }

    @Test func persistsCollapsedProjectKeysPerScope() {
        let suite = "gotchagent.projectCollapse.tests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }

        let store = ProjectGroupCollapseStore(scope: "hub-1", defaults: defaults)
        #expect(!store.isCollapsed("mac|/work/gotchagent"))

        store.toggle("mac|/work/gotchagent")
        #expect(store.isCollapsed("mac|/work/gotchagent"))

        let reloaded = ProjectGroupCollapseStore(scope: "hub-1", defaults: defaults)
        #expect(reloaded.isCollapsed("mac|/work/gotchagent"))

        reloaded.expand("mac|/work/gotchagent")
        #expect(!reloaded.isCollapsed("mac|/work/gotchagent"))

        let reloadedAgain = ProjectGroupCollapseStore(scope: "hub-1", defaults: defaults)
        #expect(!reloadedAgain.isCollapsed("mac|/work/gotchagent"))
    }
}
