package app.gotchagent.companion.specimens

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import app.gotchagent.companion.feature.fleet.FleetPanel
import app.gotchagent.data.api.FleetApi
import app.gotchagent.data.store.MachineListStore
import app.gotchagent.protocol.wire.FleetAction
import app.gotchagent.protocol.wire.FleetAgent
import app.gotchagent.protocol.wire.FleetCatalog
import app.gotchagent.protocol.wire.FleetStatus
import app.gotchagent.protocol.wire.Machine
import app.gotchagent.protocol.wire.SyncEvent
import com.github.takahirom.roborazzi.captureScreenRoboImage
import kotlin.test.assertEquals
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "en-w411dp-h890dp-xhdpi")
class FleetPanelTest {
    @get:Rule val compose = createComposeRule()
    private val work = FleetAgent("work", "Workspace", "default", "studio", "/projects/web", "default", "work")
    private val machines = object : MachineListStore {
        override val machines = MutableStateFlow(listOf(
            Machine("studio", "default", 1, 1, 1, true, 1, metadataVersion = 1, runnerStateVersion = 1)
        ))
        override val isLive = MutableStateFlow(true)
        override suspend fun refresh() = Unit
        override fun scheduleRefresh() = Unit
        override fun applyMachineEvent(event: SyncEvent.MachineUpdated) = Unit
    }
    private var catalog = FleetCatalog(listOf(work), "r1", true, "0.10.0")
    private var manual = false
    private var opened: Pair<String, String?>? = null
    private val api = object : FleetApi {
        override suspend fun fleetAgents() = catalog
        override suspend fun fleetProfiles(machineId: String) = listOf("default", "team")
        override suspend fun fleetAction(agentId: String, action: FleetAction): FleetStatus {
            assertEquals("work", agentId)
            assertEquals(FleetAction.Open, action)
            return FleetStatus("runner", "chat", "thread", 1, true, listOf("chat"), manual)
        }
        override suspend fun saveFleetAgent(revision: String, agent: FleetAgent, create: Boolean) {
            assertEquals(catalog.revision, revision)
            assertEquals(catalog.agents.none { it.id == agent.id }, create)
            catalog = catalog.copy(agents = listOf(agent), revision = revision + "x")
        }
        override suspend fun removeFleetAgent(revision: String, agentId: String) {
            assertEquals(catalog.revision, revision)
            assertEquals(work.id, agentId)
            catalog = catalog.copy(agents = emptyList(), revision = revision + "x")
        }
    }

    private fun show(theme: SpecimenTheme = SpecimenTheme.Light) {
        compose.setContent {
            Specimen(theme) {
                FleetPanel(api, machines, onMachines = {}, onOpen = { session, agent -> opened = session to agent })
            }
        }
        compose.waitForIdle()
    }

    @Test fun opensManagedConversationsAndLeavesManualSessionsIndependent() {
        show()
        compose.onNodeWithText("Workspace").assertIsDisplayed()
        compose.captureSpecimen("fleet", SpecimenTheme.Light)
        compose.onNodeWithText("Workspace").performClick()
        compose.runOnIdle {
            assertEquals("chat" to "work", opened)
            manual = true
        }
        compose.onNodeWithText("Workspace").performClick()
        compose.runOnIdle { assertEquals("chat" to null, opened) }
    }

    @Test fun snapshotCannotOpenAnAgentAndNonOwnersCannotEdit() {
        catalog = catalog.copy(editable = false)
        machines.isLive.value = false
        show(SpecimenTheme.Dark)
        compose.onNodeWithText("Workspace").assertIsNotEnabled()
        compose.onNodeWithContentDescription("Edit Workspace").assertDoesNotExist()
        compose.onNodeWithContentDescription("Add agent").assertDoesNotExist()
        compose.captureSpecimen("fleet", SpecimenTheme.Dark)
    }

    @Test
    @Config(qualifiers = "zh-rCN-w360dp-h640dp-xhdpi")
    fun compactEditorKeepsSaveReachableAndProtectsTheBoundWorkspace() {
        val bound = work.copy(name = "工作台", lastSessionId = "chat", history = listOf("chat"))
        catalog = catalog.copy(agents = listOf(bound))
        show()
        compose.onNodeWithContentDescription("编辑 工作台").performClick()
        compose.onNodeWithText("已绑定会话的 Agent 只能修改显示名称。").assertIsDisplayed()
        compose.onNodeWithText("保存").assertIsDisplayed()
        compose.waitForIdle()
        captureScreenRoboImage("build/outputs/roborazzi/specimens/fleet-editor-zh.png")
        compose.onNodeWithText("工作目录").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithText("tmux 会话名").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithText("保存").assertIsDisplayed()
        compose.onNode(hasText("显示名称") and hasSetTextAction()).performScrollTo().performTextReplacement("前端")
        compose.onNodeWithText("保存").assertIsDisplayed().performClick()
        compose.onNodeWithContentDescription("编辑 前端").assertIsDisplayed()
        compose.runOnIdle {
            assertEquals(work.copy(name = "前端"), catalog.agents.single())
        }
    }

    @Test fun createsRenamesAndRemovesWithTheLatestCatalogRevision() {
        catalog = catalog.copy(agents = emptyList())
        show()
        compose.onNodeWithContentDescription("Add agent").performClick()
        fun fill(label: String, value: String) {
            compose.onNode(hasText(label) and hasSetTextAction()).performScrollTo().performTextReplacement(value)
        }
        fill("Agent ID", "work")
        fill("Display name", "Workspace")
        fill("Workspace path", "/projects/web")
        compose.waitForIdle()
        captureScreenRoboImage("build/outputs/roborazzi/specimens/fleet-editor-light.png")
        compose.onNodeWithText("Save").assertIsDisplayed().performClick()
        compose.onNodeWithContentDescription("Edit Workspace").performClick()
        compose.runOnIdle { assertEquals(work, catalog.agents.single()) }
        fill("Display name", "Web team")
        compose.onNodeWithText("Save").assertIsDisplayed().performClick()
        compose.onNodeWithContentDescription("Edit Web team").performClick()
        compose.onNodeWithText("Remove agent").performScrollTo().performClick()
        compose.onNode(hasText("Remove agent") and androidx.compose.ui.test.hasClickAction()).performClick()
        compose.onNodeWithText("Tap + to add an agent.").assertIsDisplayed()
        compose.runOnIdle { assertEquals(emptyList(), catalog.agents) }
    }
}
