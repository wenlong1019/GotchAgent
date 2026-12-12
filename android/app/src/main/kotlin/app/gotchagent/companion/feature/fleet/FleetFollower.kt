package app.gotchagent.companion.feature.fleet

import app.gotchagent.data.api.FleetActions
import app.gotchagent.protocol.wire.FleetAction
import app.gotchagent.protocol.wire.FleetStatus
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * One follower per Agent-opened chat. Reading history directly never starts a follower.
 * Serialize polls, reconnects and navigation so an old status cannot win a switch.
 */
class FleetFollower(
    val agentId: String,
    val sessionId: String,
    private val api: FleetActions,
    val label: (String) -> String = { it.take(8) },
) {
    private val lock = Mutex()
    private val binding = MutableStateFlow<FleetStatus?>(null)
    val state = binding.asStateFlow()
    private val failure = MutableStateFlow<String?>(null)
    val error = failure.asStateFlow()
    val showHistory = MutableStateFlow(false)

    private suspend fun request(action: FleetAction): FleetStatus? = try {
        api.fleetAction(agentId, action).also {
            binding.value = it
            failure.value = null
        }
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (error: Exception) {
        binding.value = null
        failure.value = error.fleetMessage()
        null
    }

    suspend fun refresh() = lock.withLock { request(FleetAction.Status) }
    suspend fun reconnect() = lock.withLock { request(FleetAction.Open) }

    /** Require a fresh, unchanged binding immediately before sending, including retries. */
    suspend fun canSend(): Boolean {
        val displayed = state.value ?: return false
        if (displayed.sessionId != sessionId || !displayed.ready || displayed.manual) return false
        return lock.withLock {
            val live = request(FleetAction.Status) ?: return@withLock false
            displayed.sameBinding(live)
        }
    }

    suspend fun switchTo(target: String?): Boolean {
        val displayed = state.value ?: return false
        return lock.withLock {
            if (displayed.sessionId != sessionId || !displayed.sameBinding(binding.value ?: return@withLock false)) {
                return@withLock false
            }
            val result = request(FleetAction.switch(displayed, target))
            if (result != null) showHistory.value = false
            result != null
        }
    }
}
