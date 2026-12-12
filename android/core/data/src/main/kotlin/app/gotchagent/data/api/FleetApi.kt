package app.gotchagent.data.api

import app.gotchagent.protocol.wire.FleetAction
import app.gotchagent.protocol.wire.FleetAgent
import app.gotchagent.protocol.wire.FleetCatalog
import app.gotchagent.protocol.wire.FleetStatus

fun interface FleetActions {
    suspend fun fleetAction(agentId: String, action: FleetAction): FleetStatus
}

interface FleetApi : FleetActions {
    suspend fun fleetAgents(): FleetCatalog
    suspend fun fleetProfiles(machineId: String): List<String>
    suspend fun saveFleetAgent(revision: String, agent: FleetAgent, create: Boolean)
    suspend fun removeFleetAgent(revision: String, agentId: String)
}
