import { createHash, randomUUID } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Hono } from 'hono'
import { z } from 'zod'
import { FleetAction, FleetAgent, FleetStatus } from '@hapi/protocol/paneFleet'
import type { SyncEngine } from '../../sync/syncEngine'
import type { WebAppEnv } from '../middleware/auth'
import { withSettingsFileLock } from '@hapi/protocol/settingsFileLock'
import { requireMachine } from './guards'

async function agents(dir: string, namespace: string) {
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

async function saveBinding(path: string, state: FleetStatus, observed: number) {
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

export function registerFleetRoutes(app: Hono<WebAppEnv>, dir: string, getEngine: () => SyncEngine | null) {
    const opening = new Map<string, Promise<unknown>>()
    app.get('/fleet', async c => {
        const rows = await agents(dir, c.get('namespace'))
        return c.json({ agents: await Promise.all(rows.map(async agent => {
            const last = await savedBinding(bindingPath(dir, agent))
            return { ...agent, lastSessionId: last?.sessionId, history: last?.history ?? [] }
        })) })
    })
    app.post('/fleet/:id', async c => {
        const engine = getEngine()
        if (!engine) return c.json({ error: 'Hub offline' }, 503)
        const agent = (await agents(dir, c.get('namespace'))).find(row => row.id === c.req.param('id'))
        if (!agent) return c.json({ error: 'Unknown agent' }, 404)
        const machine = requireMachine(c, engine, agent.machineId)
        if (machine instanceof Response) return machine
        const action = FleetAction.safeParse(await c.req.json().catch(() => null))
        if (!action.success) return c.json({ error: 'Invalid agent action' }, 400)
        try {
            const observed = Date.now()
            const initialId = fleetSessionId(agent)
            let request = action.data.action === 'open' ? opening.get(initialId) : undefined
            if (!request) {
                request = engine.paneFleet(agent, initialId, action.data)
                if (action.data.action === 'open') {
                    opening.set(initialId, request)
                    void request.finally(() => opening.delete(initialId)).catch(() => {})
                }
            }
            const result = await request
            const err = z.object({ error: z.string() }).safeParse(result)
            if (err.success) return c.json(err.data, 409)
            const state = FleetStatus.parse(result)
            await saveBinding(bindingPath(dir, agent), state, observed)
            return c.json(state)
        } catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Runner unavailable' }, 503) }
    })
}
