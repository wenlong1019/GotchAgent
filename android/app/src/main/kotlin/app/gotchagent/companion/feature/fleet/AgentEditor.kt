package app.gotchagent.companion.feature.fleet

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import app.gotchagent.companion.R
import app.gotchagent.data.api.ApiError
import app.gotchagent.data.api.FleetApi
import app.gotchagent.protocol.wire.FleetAgent
import app.gotchagent.protocol.wire.Machine
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun AgentEditor(
    api: FleetApi,
    agent: FleetAgent?,
    revision: String,
    machines: List<Machine>,
    onDismiss: () -> Unit,
    onRefresh: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val bound = agent?.lastSessionId != null
    var id by remember { mutableStateOf(agent?.id.orEmpty()) }
    var name by remember { mutableStateOf(agent?.name.orEmpty()) }
    var machineId by remember { mutableStateOf(agent?.machineId ?: machines.firstOrNull()?.id.orEmpty()) }
    var cwd by remember { mutableStateOf(agent?.cwd.orEmpty()) }
    var tmux by remember { mutableStateOf(agent?.tmux.orEmpty()) }
    var model by remember { mutableStateOf(agent?.model.orEmpty()) }
    var removing by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var stale by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val machine = machines.find { it.id == machineId }
    var profile by remember(machineId) {
        mutableStateOf(agent?.takeIf { it.machineId == machineId }?.profileId.orEmpty())
    }
    var profiles by remember(machineId) { mutableStateOf<List<String>?>(null) }
    var profileError by remember(machineId) { mutableStateOf<String?>(null) }
    LaunchedEffect(machineId, machine != null) {
        if (bound || machine == null) return@LaunchedEffect
        try {
            val choices = api.fleetProfiles(machineId)
            profiles = choices
            profileError = null
            if (profile !in choices) profile = choices.firstOrNull { it == "default" } ?: choices.firstOrNull().orEmpty()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (e: Exception) {
            profileError = e.fleetMessage()
        }
    }

    val validId = FleetAgent.validId.matches(id.trim())
    val validTmux = tmux.isBlank() || FleetAgent.validId.matches(tmux.trim())
    val valid = validId && validTmux && machine != null && cwd.trim().startsWith("/") &&
        (bound || (profileError == null && profile in profiles.orEmpty()))
    fun save() {
        if (saving || stale || (!valid && !removing)) return
        saving = true
        error = null
        scope.launch {
            try {
                if (removing && agent != null) {
                    api.removeFleetAgent(revision, agent.id)
                } else {
                    val draft = FleetAgent(
                        id = id.trim(),
                        name = name.trim().ifEmpty { id.trim() },
                        namespace = agent?.namespace ?: "default",
                        machineId = machineId,
                        cwd = cwd.trim(),
                        profileId = profile,
                        tmux = tmux.trim().ifEmpty { id.trim() },
                        model = model.trim().ifEmpty { null },
                    )
                    api.saveFleetAgent(revision, draft, create = agent == null)
                }
                onRefresh()
                onDismiss()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error = e.fleetMessage()
                if (e is ApiError && e.status == 409) {
                    onRefresh()
                    stale = e.code == "Catalog changed. Reopen the editor."
                }
            } finally {
                saving = false
            }
        }
    }
    Dialog(
        onDismissRequest = { if (!saving) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Surface(
            Modifier.widthIn(max = 520.dp).imePadding().padding(16.dp).fillMaxWidth(),
            shape = RoundedCornerShape(24.dp),
        ) {
            Column(
                Modifier.padding(horizontal = 20.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Column(
                    Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val title = when {
                        removing -> R.string.fleet_remove
                        agent != null -> R.string.fleet_edit
                        else -> R.string.fleet_add
                    }
                    Text(stringResource(title), style = MaterialTheme.typography.titleLarge)
                    val hint = when {
                        removing -> R.string.fleet_confirm
                        bound -> R.string.fleet_bound
                        else -> R.string.fleet_hint
                    }
                    Text(stringResource(hint), style = MaterialTheme.typography.bodySmall)
                    if (!removing) {
                        EditField(R.string.fleet_id, id, enabled = agent == null && !saving,
                            invalid = id.isNotEmpty() && !validId) { id = it.take(64) }
                        EditField(R.string.fleet_name, name, !saving) { name = it.take(100) }
                        if (machines.isEmpty()) Text(stringResource(R.string.fleet_no_nodes))
                        val choices = machines.associate { it.id to it.fleetLabel() }
                        ChoiceField(R.string.fleet_machine, machineId, choices, !bound && !saving) { machineId = it }
                        ChoiceField(R.string.fleet_profile, profile, profiles.orEmpty().associateWith { it },
                            !bound && !saving && machine != null) { profile = it }
                        if (profileError != null) Text(profileError.orEmpty(), color = MaterialTheme.colorScheme.error)
                        else if (!bound && machine != null && profiles == null) LinearProgressIndicator(Modifier.fillMaxWidth())
                        else if (!bound && profiles?.isEmpty() == true) Text(stringResource(R.string.fleet_no_profiles))
                        EditField(R.string.fleet_cwd, cwd, !bound && !saving,
                            invalid = cwd.isNotBlank() && !cwd.trim().startsWith("/")) { cwd = it }
                        EditField(R.string.fleet_tmux, tmux, !bound && !saving, invalid = !validTmux) { tmux = it.take(64) }
                        EditField(R.string.fleet_model, model, !bound && !saving) { model = it.take(128) }
                        if (agent != null) TextButton(onClick = { removing = true; error = null }, enabled = !saving && !stale) {
                            Text(stringResource(R.string.fleet_remove), color = MaterialTheme.colorScheme.error)
                        }
                    }
                    if (stale) Text(stringResource(R.string.fleet_conflict), color = MaterialTheme.colorScheme.error)
                    else error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
                if (saving) LinearProgressIndicator(Modifier.fillMaxWidth())
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End, verticalAlignment = Alignment.CenterVertically) {
                    TextButton(enabled = !saving, onClick = onDismiss) { Text(stringResource(R.string.home_cancel)) }
                    Button(enabled = !saving && !stale && (valid || removing), onClick = { save() }) {
                        Text(stringResource(if (removing) R.string.fleet_remove else R.string.fleet_save))
                    }
                }
            }
        }
    }
}

@Composable
private fun EditField(label: Int, text: String, enabled: Boolean, invalid: Boolean = false, onChange: (String) -> Unit) {
    OutlinedTextField(
        text, onChange, Modifier.fillMaxWidth(), enabled = enabled, singleLine = true,
        isError = invalid, label = { Text(stringResource(label)) }, shape = RoundedCornerShape(12.dp),
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChoiceField(label: Int, value: String, options: Map<String, String>, enabled: Boolean, choose: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    val active = enabled && options.isNotEmpty()
    ExposedDropdownMenuBox(expanded && active, onExpandedChange = { expanded = it }) {
        OutlinedTextField(
            value = options[value] ?: value,
            onValueChange = {},
            readOnly = true,
            enabled = active,
            modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable, active),
            singleLine = true,
            shape = RoundedCornerShape(12.dp),
            label = { Text(stringResource(label)) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded && active) },
        )
        ExposedDropdownMenu(expanded && active, onDismissRequest = { expanded = false }, modifier = Modifier.heightIn(max = 260.dp)) {
            options.forEach { (id, text) ->
                DropdownMenuItem(text = { Text(text) }, onClick = { choose(id); expanded = false })
            }
        }
    }
}
