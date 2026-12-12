package app.gotchagent.companion.feature.fleet

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import app.gotchagent.companion.R
import app.gotchagent.data.api.ApiError
import app.gotchagent.data.api.FleetApi
import app.gotchagent.data.store.MachineListStore
import app.gotchagent.protocol.wire.FleetAction
import app.gotchagent.protocol.wire.FleetAgent
import app.gotchagent.protocol.wire.FleetCatalog
import app.gotchagent.protocol.wire.Machine
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

internal fun Machine.fleetLabel(): String = metadata?.displayName?.takeIf { it.isNotBlank() }
    ?: metadata?.host ?: id.take(12)

internal fun Exception.fleetMessage(): String =
    ((this as? ApiError)?.code ?: localizedMessage ?: javaClass.simpleName).take(250)

private data class Editor(val revision: String, val row: FleetAgent?)

@Composable
internal fun FleetPanel(
    api: FleetApi,
    machines: MachineListStore,
    onMachines: () -> Unit,
    onOpen: (sessionId: String, agentId: String?) -> Unit,
) {
    // Keep in-flight requests and editor revisions local to this signed-in Hub.
    key(api) { FleetPanelContent(api, machines, onMachines, onOpen) }
}

@Composable
private fun FleetPanelContent(
    api: FleetApi,
    machines: MachineListStore,
    onMachines: () -> Unit,
    onOpen: (sessionId: String, agentId: String?) -> Unit,
) {
    val known by machines.machines.collectAsState()
    val live by machines.isLive.collectAsState()
    val online = if (live) known.filter { it.active } else emptyList()
    val scope = rememberCoroutineScope()
    val lifecycle by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    var catalog by remember { mutableStateOf<FleetCatalog?>(null) }
    var loading by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    var error by remember { mutableStateOf<String?>(null) }
    var editor by remember { mutableStateOf<Editor?>(null) }
    var opening by remember { mutableStateOf<String?>(null) }
    var expanded by rememberSaveable { mutableStateOf(true) }

    LaunchedEffect(lifecycle, refresh) {
        if (lifecycle != Lifecycle.State.RESUMED) return@LaunchedEffect
        while (isActive) {
            loading = true
            try {
                catalog = api.fleetAgents()
                error = null
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error = e.fleetMessage()
            } finally {
                loading = false
            }
            delay(60_000)
        }
    }

    val data = catalog
    if (data?.editable == false && data.agents.isEmpty() && error == null) return
    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton(onClick = { expanded = !expanded }) {
                Text(stringResource(R.string.fleet_agents, data?.agents?.size ?: 0))
                Icon(
                    painterResource(R.drawable.ic_sym_expand_more),
                    null,
                    Modifier.size(20.dp).rotate(if (expanded) 180f else 0f),
                )
            }
            TextButton(modifier = Modifier.weight(1f), onClick = onMachines) {
                Text(stringResource(R.string.fleet_nodes, online.size), maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            IconButton(
                onClick = { refresh++; machines.scheduleRefresh() },
                enabled = !loading,
            ) {
                if (loading) CircularProgressIndicator(Modifier.size(19.dp), strokeWidth = 2.dp)
                else Icon(painterResource(R.drawable.ic_sym_refresh), stringResource(R.string.fleet_refresh))
            }
            if (data?.editable == true) {
                IconButton(onClick = { editor = Editor(data.revision, null) }, enabled = opening == null) {
                    Icon(painterResource(R.drawable.ic_sym_add), stringResource(R.string.fleet_add),
                        tint = MaterialTheme.colorScheme.primary)
                }
            }
        }
        if (expanded && data != null) {
            if (data.agents.isEmpty()) {
                Text(
                    stringResource(if (online.isEmpty()) R.string.fleet_no_nodes else R.string.fleet_empty),
                    Modifier.padding(start = 18.dp, end = 18.dp, bottom = 12.dp),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                LazyRow(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    items(data.agents, key = { it.id }) { row ->
                        val machine = online.find { it.id == row.machineId }
                        AgentCard(
                            row = row, machine = machine, busy = opening == row.id,
                            enabled = opening == null && machine != null,
                            onEdit = if (data.editable && opening == null) {
                                { editor = Editor(data.revision, row) }
                            } else null,
                            onOpen = {
                                if (opening == null) {
                                    opening = row.id
                                    error = null
                                    scope.launch {
                                        try {
                                            val result = api.fleetAction(row.id, FleetAction.Open)
                                            if (lifecycle == Lifecycle.State.RESUMED) {
                                                onOpen(result.sessionId, row.id.takeUnless { result.manual })
                                            }
                                            refresh++
                                        } catch (cancelled: CancellationException) {
                                            throw cancelled
                                        } catch (e: Exception) {
                                            error = e.fleetMessage()
                                        } finally {
                                            opening = null
                                        }
                                    }
                                }
                            },
                        )
                    }
                }
            }
            data.available?.let {
                Text(stringResource(R.string.fleet_update, it), Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
            }
        }
        error?.let {
            Text(it, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), maxLines = 2, overflow = TextOverflow.Ellipsis,
                color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
        }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
    }
    editor?.let { draft ->
        AgentEditor(
            api, draft.row, draft.revision, online,
            onDismiss = { editor = null },
            onRefresh = { refresh++ },
        )
    }
}

@Composable
private fun AgentCard(
    row: FleetAgent,
    machine: Machine?,
    busy: Boolean,
    enabled: Boolean,
    onEdit: (() -> Unit)?,
    onOpen: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = if (machine != null) colors.primaryContainer else colors.surfaceVariant,
        contentColor = if (machine != null) colors.onPrimaryContainer else colors.onSurfaceVariant,
    ) {
        Row(Modifier.width(244.dp).heightIn(min = 92.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(
                Modifier.weight(1f).clickable(enabled = enabled, onClick = onOpen)
                    .padding(start = 16.dp, top = 12.dp, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (busy) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                    else Icon(painterResource(R.drawable.ic_sym_terminal), null, Modifier.size(18.dp))
                    Text(row.name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Text(row.cwd, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(7.dp).background(if (machine != null) colors.primary else colors.outline, CircleShape))
                    val host = machine?.fleetLabel() ?: stringResource(R.string.fleet_offline)
                    Text("$host · ${row.profileId}", style = MaterialTheme.typography.labelSmall,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            onEdit?.let {
                IconButton(onClick = it) {
                    Icon(painterResource(R.drawable.ic_sym_more_horiz), stringResource(R.string.fleet_edit_named, row.name))
                }
            }
        }
    }
}
