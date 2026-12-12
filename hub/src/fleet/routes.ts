import { version } from '../../../packaging/package.json'
import { Hono } from 'hono'
import { z } from 'zod'
import { FleetAction, FleetStatus, FleetEdit, FleetProfileNames } from '@gotchagent/protocol/fleet'
import type { SyncEngine } from '../sync/syncEngine'
import type { WebAppEnv } from '../web/middleware/auth'
import { requireMachine } from '../web/routes/guards'
import { availableVersion, editAgent, revision, fleetSessionId, readAgents, readBinding, saveBinding } from './store'

export function createFleetRoutes(dir: string, getEngine: () => SyncEngine | null): Hono<WebAppEnv> {
    const app = new Hono<WebAppEnv>()
    const opening = new Map<string, Promise<unknown>>()
    app.get('/fleet', async c => {
        const rows = await readAgents(dir, c.get('namespace'))
        return c.json({ revision: revision(rows), editable: c.get('namespace') === 'default',
            version, available: await availableVersion(dir, version), agents: await Promise.all(rows.map(async agent => {
            const last = await readBinding(dir, agent)
            return { ...agent, lastSessionId: last?.sessionId, history: last?.history ?? [] }
        })) })
    })
    app.get('/fleet/profiles/:machine', async c => {
        if (c.get('namespace') !== 'default') return c.json({ error: 'Owner only' }, 403)
        const engine = getEngine()
        if (!engine) return c.json({ error: 'Hub offline' }, 503)
        const machine = requireMachine(c, engine, c.req.param('machine'))
        if (machine instanceof Response) return machine
        try {
            return c.json(FleetProfileNames.parse(await engine.fleetProfiles(machine.id)))
        } catch { return c.json({ error: 'Profile list unavailable on this Runner' }, 503) }
    })
    app.put('/fleet', async c => {
        const namespace = c.get('namespace')
        if (namespace !== 'default') return c.json({ error: 'Owner only' }, 403)
        const parsed = FleetEdit.safeParse(await c.req.json().catch(() => null))
        if (!parsed.success) return c.json({ error: 'Invalid agent details' }, 400)
        const edit = parsed.data
        if (edit.action !== 'remove') {
            const { agent } = edit
            if (agent.namespace !== namespace) return c.json({ error: 'Invalid namespace' }, 403)
            const engine = getEngine()
            if (!engine) return c.json({ error: 'Hub offline' }, 503)
            const machine = requireMachine(c, engine, agent.machineId)
            if (machine instanceof Response) return machine
            try {
                const result = FleetProfileNames.parse(await engine.fleetProfiles(agent.machineId, agent.cwd))
                if (!result.profiles.includes(agent.profileId)) return c.json({ error: 'Unknown profile' }, 400)
            } catch { return c.json({ error: 'Check the Runner and its authorized workspace directories' }, 400) }
        }
        try {
            await editAgent(dir, namespace, edit)
            return c.json({ ok: true })
        } catch (error) { return c.json({ error: error instanceof Error ? error.message : 'Edit failed' }, 409) }
    })
    app.post('/fleet/:id', async c => {
        const engine = getEngine()
        if (!engine) return c.json({ error: 'Hub offline' }, 503)
        const agent = (await readAgents(dir, c.get('namespace'))).find(row => row.id === c.req.param('id'))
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
                request = engine.fleet(agent, initialId, action.data)
                if (action.data.action === 'open') {
                    opening.set(initialId, request)
                    void request.finally(() => opening.delete(initialId)).catch(() => {})
                }
            }
            const result = await request
            const err = z.object({ error: z.string() }).safeParse(result)
            if (err.success) return c.json(err.data, 409)
            const state = FleetStatus.parse(result)
            await saveBinding(dir, agent, state, observed)
            return c.json(state)
        } catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Runner unavailable' }, 503) }
    })
    return app
}
