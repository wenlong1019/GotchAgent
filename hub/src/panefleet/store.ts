import { createHash, randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { FleetAgent, FleetStatus } from '@hapi/protocol/paneFleet'
import { withSettingsFileLock } from '@hapi/protocol/settingsFileLock'

export async function readAgents(dir: string, namespace: string) {
    const raw = await readFile(join(dir, 'panefleet.json'), 'utf8').catch((e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return '[]'
        throw e
    })
    const rows = FleetAgent.array().parse(JSON.parse(raw)).filter(row => row.namespace === namespace)
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Duplicate PaneFleet agent ID')
    return rows
}

// Stable per namespace, machine and logical Agent, even after an ambiguous RPC timeout.
export function fleetSessionId(agent: FleetAgent) {
    const bytes = createHash('sha256').update(JSON.stringify(['PaneFleet', agent.namespace, agent.machineId, agent.id])).digest()
    bytes[6] = (bytes[6] & 15) | 0x50
    bytes[8] = (bytes[8] & 63) | 128
    const h = bytes.subarray(0, 16).toString('hex')
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-')
}

const Saved = FleetStatus.extend({ observed: z.number() })
async function savedBinding(path: string) {
    try { return Saved.parse(JSON.parse(await readFile(path, 'utf8'))) }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; return undefined }
}
function bindingPath(dir: string, agent: FleetAgent) {
    return join(dir, 'panefleet-bindings', fleetSessionId(agent) + '.json')
}

export function readBinding(dir: string, agent: FleetAgent) {
    return savedBinding(bindingPath(dir, agent))
}

export async function saveBinding(dir: string, agent: FleetAgent, state: FleetStatus, observed: number) {
    const path = bindingPath(dir, agent)
    const equal = (prev?: z.infer<typeof Saved>) => prev && prev.runtimeId === state.runtimeId &&
        prev.sessionId === state.sessionId && prev.version === state.version && prev.ready === state.ready &&
        state.history.every(id => prev.history.includes(id))
    if (equal(await savedBinding(path))) return
    await withSettingsFileLock(path, async () => {
        const prev = await savedBinding(path)
        if (equal(prev) || (prev && (prev.runtimeId === state.runtimeId ? prev.version > state.version : prev.observed > observed))) return
        const history = [...new Set([...(prev?.history ?? []), ...state.history])]
        const tmp = path + '.' + randomUUID()
        await writeFile(tmp, JSON.stringify({ ...state, history, observed }), { mode: 0o600 })
        await rename(tmp, path)
    })
}
