import { createHash, randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { FleetAgent, FleetStatus, type FleetEdit } from '@gotchagent/protocol/fleet'
import { withSettingsFileLock } from '@gotchagent/protocol/settingsFileLock'

async function allAgents(dir: string) {
    const raw = await readFile(join(dir, 'gotchagent.json'), 'utf8').catch((e: NodeJS.ErrnoException) => {
        if (e.code === 'ENOENT') return '[]'
        throw e
    })
    return FleetAgent.passthrough().array().parse(JSON.parse(raw))
}

export async function readAgents(dir: string, namespace: string) {
    const rows = (await allAgents(dir)).filter(row => row.namespace === namespace).map(row => FleetAgent.parse(row))
    if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Duplicate GotchAgent agent ID')
    return rows
}

// Stable per namespace, machine and logical Agent, even after an ambiguous RPC timeout.
export function fleetSessionId(agent: FleetAgent) {
    const bytes = createHash('sha256').update(JSON.stringify(['GotchAgent', agent.namespace, agent.machineId, agent.id])).digest()
    bytes[6] = (bytes[6] & 15) | 0x50
    bytes[8] = (bytes[8] & 63) | 128
    const h = bytes.subarray(0, 16).toString('hex')
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-')
}

const Saved = FleetStatus.extend({ observed: z.number(), workspace: z.string() })
async function savedBinding(path: string) {
    try { return Saved.parse(JSON.parse(await readFile(path, 'utf8'))) }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; return undefined }
}
function bindingPath(dir: string, agent: FleetAgent) {
    return join(dir, 'gotchagent-bindings', fleetSessionId(agent) + '.json')
}

export function readBinding(dir: string, agent: FleetAgent) {
    return savedBinding(bindingPath(dir, agent))
}

export async function saveBinding(dir: string, agent: FleetAgent, state: FleetStatus, observed: number) {
    const path = bindingPath(dir, agent)
    const workspace = workspaceRevision(agent)
    const equal = (prev?: z.infer<typeof Saved>) => prev && prev.runtimeId === state.runtimeId &&
        prev.sessionId === state.sessionId && prev.version === state.version && prev.ready === state.ready &&
        state.history.every(id => prev.history.includes(id))
    if (equal(await savedBinding(path))) return
    await withSettingsFileLock(path, async () => {
        const prev = await savedBinding(path)
        if (equal(prev) || (prev && (prev.runtimeId === state.runtimeId ? prev.version > state.version : prev.observed > observed))) return
        const history = [...new Set([...(prev?.history ?? []), ...state.history])]
        const tmp = path + '.' + randomUUID()
        await writeFile(tmp, JSON.stringify({ ...state, history, observed, workspace }), { mode: 0o600 })
        await rename(tmp, path)
    })
}

export function revision(agents: FleetAgent[]) {
    return createHash('sha256').update(JSON.stringify(agents.map(a => [
        a.id, a.name, a.namespace, a.machineId, a.profileId, a.cwd, a.tmux, a.model
    ]))).digest('hex')
}

// Removing a catalog row keeps its terminal and history. Only the display name
// may change if the same ID is later added back on that node.
function workspaceRevision(agent: FleetAgent) {
    return revision([{ ...agent, name: '' }])
}

export async function editAgent(dir: string, namespace: string, edit: FleetEdit) {
    const path = join(dir, 'gotchagent.json')
    await withSettingsFileLock(path, async () => {
        const all = await allAgents(dir)
        const rows = all.filter(a => a.namespace === namespace).map(a => FleetAgent.parse(a))
        if (revision(rows) !== edit.revision) throw Error('Catalog changed. Reopen the editor.')
        const id = edit.action === 'remove' ? edit.id : edit.agent.id
        const index = all.findIndex(a => a.namespace === namespace && a.id === id)
        if ((edit.action === 'create') !== (index === -1)) throw Error('Agent ID already exists or no longer available')
        if (edit.action === 'remove') {
            all.splice(index, 1)
        } else {
            const agent = edit.agent
            if (agent.namespace !== namespace) throw Error('Invalid namespace')
            if (rows.some(a => a.id !== id && a.machineId === agent.machineId && a.tmux === agent.tmux)) {
                throw Error('Choose a different tmux session on this machine')
            }
            const prior = rows.find(a => a.id === id)
            const binding = await readBinding(dir, prior ?? agent)
            if (binding && binding.workspace !== workspaceRevision(agent)) {
                throw Error('Use a new Agent ID to change a bound workspace')
            }
            if (index === -1) all.push({ ...agent })
            else all[index] = { ...agent }
        }
        const tmp = path + '.' + randomUUID()
        await writeFile(tmp, JSON.stringify(all, null, 4) + '\n', { mode: 0o600 })
        await rename(tmp, path)
    })
}

export async function availableVersion(dir: string, current: string) {
    const path = join(dir, 'gotchagent-latest.json')
    try {
        const { latest } = z.object({ latest: z.string().regex(/^\d+\.\d+\.\d+$/) }).parse(JSON.parse(await readFile(path, 'utf8')))
        return latest.localeCompare(current, 'en', { numeric: true }) > 0 ? latest : undefined
    } catch { return undefined }
}
