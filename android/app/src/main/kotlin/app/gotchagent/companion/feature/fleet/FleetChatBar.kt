package app.gotchagent.companion.feature.fleet

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.gotchagent.companion.R
import kotlinx.coroutines.launch

@Composable
internal fun FleetChatBar(follower: FleetFollower) {
    val binding by follower.state.collectAsState()
    val error by follower.error.collectAsState()
    val picker by follower.showHistory.collectAsState()
    val scope = rememberCoroutineScope()
    var busy by remember(follower) { mutableStateOf(false) }
    val ready = binding?.let { it.ready && it.sessionId == follower.sessionId && !it.manual } == true
    fun runAction(action: suspend () -> Unit) {
        if (busy) return
        busy = true
        scope.launch {
            try { action() } finally { busy = false }
        }
    }
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(painterResource(R.drawable.ic_sym_terminal), null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
            Text(
                if (ready) follower.agentId else error ?: stringResource(R.string.fleet_connecting),
                Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (ready) {
                TextButton(enabled = !busy, onClick = { follower.showHistory.value = true }) {
                    Text(stringResource(R.string.fleet_history))
                }
                TextButton(enabled = !busy, onClick = { runAction { follower.switchTo(null) } }) {
                    Text(stringResource(R.string.fleet_new))
                }
            } else {
                TextButton(enabled = !busy, onClick = { runAction { follower.reconnect() } }) {
                    Text(stringResource(R.string.fleet_reconnect))
                }
            }
        }
    }
    if (picker) {
        val ids = binding?.history.orEmpty().filter { it != follower.sessionId }.distinct().asReversed()
        AlertDialog(
            onDismissRequest = { follower.showHistory.value = false },
            title = { Text(stringResource(R.string.fleet_history)) },
            text = {
                if (ids.isEmpty()) Text(error ?: stringResource(R.string.fleet_no_history))
                else LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    items(ids, key = { it }) { id ->
                        Column(Modifier.fillMaxWidth().clickable(enabled = ready && !busy) {
                            runAction { follower.switchTo(id) }
                        }.padding(vertical = 12.dp)) {
                            Text(follower.label(id), maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(id.take(10), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { follower.showHistory.value = false }) { Text(stringResource(R.string.home_cancel)) }
            },
        )
    }
}
