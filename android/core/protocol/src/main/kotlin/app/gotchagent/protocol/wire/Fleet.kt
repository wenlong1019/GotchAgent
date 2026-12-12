package app.gotchagent.protocol.wire

import kotlinx.serialization.Serializable

/** Mirrors shared/src/fleet.ts. A catalog revision is scoped to the signed-in namespace. */
@Serializable
data class FleetCatalog(
    val agents: List<FleetAgent>,
    val revision: String,
    val editable: Boolean,
    val version: String,
    val available: String? = null,
)

@Serializable
data class FleetAgent(
    val id: String,
    val name: String,
    val namespace: String,
    val machineId: String,
    val cwd: String,
    val profileId: String,
    val tmux: String,
    val model: String? = null,
    val lastSessionId: String? = null,
    val history: List<String> = emptyList(),
) {
    companion object {
        val validId = Regex("[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
    }
}

@Serializable
data class FleetProfiles(val profiles: List<String>)

@Serializable
data class FleetStatus(
    val runtimeId: String,
    val sessionId: String,
    val threadId: String,
    val version: Long,
    val ready: Boolean,
    val history: List<String>,
    val manual: Boolean = false,
) {
    fun sameBinding(other: FleetStatus): Boolean =
        ready && other.ready && !manual && !other.manual &&
            sessionId == other.sessionId && runtimeId == other.runtimeId && version == other.version
}

@Serializable
@ConsistentCopyVisibility
data class FleetAction private constructor(
    val action: String,
    val runtimeId: String? = null,
    val sessionId: String? = null,
    val version: Long? = null,
    val target: String? = null,
) {
    companion object {
        val Open = FleetAction("open")
        val Status = FleetAction("status")
        fun switch(from: FleetStatus, target: String?) = FleetAction(
            if (target == null) "new" else "resume", from.runtimeId, from.sessionId, from.version, target,
        )
    }
}
