import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from 'hono'
import type { SyncEngine } from '../sync/syncEngine'
import type { WebAppEnv } from '../web/middleware/auth'
import { createFleetRoutes } from './routes'
import { revision } from './store'

let dir: string
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'fleet-api-')) })
afterEach(async () => { await rm(dir, { force: true, recursive: true }) })

function client(namespace: string) {
    const app = new Hono<WebAppEnv>()
    app.use('*', async (c, next) => {
        c.set('namespace', namespace)
        await next()
    })
    const engine = {
        getMachine: (id: string) => ({ id, namespace: id === 'foreign' ? 'other' : 'default' }),
        fleetProfiles: async (_id: string, cwd?: string) => {
            if (cwd && !cwd.startsWith('/work/')) throw Error('outside roots')
            return { profiles: ['work'], extra: 'sensitive' }
        }
    } as unknown as SyncEngine
    app.route('/api', createFleetRoutes(dir, () => engine))
    return app
}

const agent = { id: 'one', name: 'One', namespace: 'default', cwd: '/work/one', tmux: 'one', profileId: 'work', machineId: 'local' }
function save(body = agent) {
    return { method: 'PUT', body: JSON.stringify({ action: 'create', agent: body, revision: revision([]) }) }
}

test('only the default owner may edit or list profile IDs, within their own namespace', async () => {
    const other = client('other')
    expect((await other.request('/api/fleet', save())).status).toBe(403)
    expect((await other.request('/api/fleet/profiles/local')).status).toBe(403)
    const app = client('default')
    expect((await app.request('/api/fleet/profiles/foreign')).status).toBe(403)
    expect((await app.request('/api/fleet', save({ ...agent, machineId: 'foreign' }))).status).toBe(403)
    expect((await app.request('/api/fleet', save({ ...agent, namespace: 'other' }))).status).toBe(403)
    expect(await (await app.request('/api/fleet/profiles/local')).json()).toEqual({ profiles: ['work'] })
})

test('catalog saves require an authorized directory, a known profile and a current revision', async () => {
    const app = client('default')
    expect((await app.request('/api/fleet', save({ ...agent, cwd: '/denied' }))).status).toBe(400)
    expect((await app.request('/api/fleet', save({ ...agent, profileId: 'other' }))).status).toBe(400)
    expect((await app.request('/api/fleet', save())).status).toBe(200)
    expect((await app.request('/api/fleet', save())).status).toBe(409)
    expect(await (await app.request('/api/fleet')).json()).toMatchObject({ editable: true, agents: [agent] })
})
