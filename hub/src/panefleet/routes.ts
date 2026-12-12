import { Hono } from 'hono'
import { z } from 'zod'
import { FleetAction, FleetStatus } from '@hapi/protocol/paneFleet'
import type { SyncEngine } from '../sync/syncEngine'
import type { WebAppEnv } from '../web/middleware/auth'
import { requireMachine } from '../web/routes/guards'
import { fleetSessionId, readAgents, readBinding, saveBinding } from './store'

export function createFleetRoutes(dir: string, getEngine: () => SyncEngine | null): Hono<WebAppEnv> {
    const app = new Hono<WebAppEnv>()
    const opening = new Map<string, Promise<unknown>>()
    app.get('/fleet', async c => {
        const rows = await readAgents(dir, c.get('namespace'))
        return c.json({ agents: await Promise.all(rows.map(async agent => {
            const last = await readBinding(dir, agent)
            return { ...agent, lastSessionId: last?.sessionId, history: last?.history ?? [] }
        })) })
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
            await saveBinding(dir, agent, state, observed)
            return c.json(state)
        } catch (e) { return c.json({ error: e instanceof Error ? e.message : 'Runner unavailable' }, 503) }
    })
    return app
}
