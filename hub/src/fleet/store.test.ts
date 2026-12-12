import { afterEach, beforeEach, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { editAgent, readAgents, readBinding, revision, saveBinding } from './store'

const agent = { id: 'a', name: 'A', namespace: 'default', machineId: 'machine', profileId: 'default', cwd: '/work', tmux: 'a' }
const other = { ...agent, namespace: 'elsewhere', cwd: '/private' }
let home: string
beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'fleet-catalog-'))
    await writeFile(join(home, 'gotchagent.json'), JSON.stringify([other]))
})
afterEach(async () => { await rm(home, { recursive: true, force: true }) })

test('catalog edits respect namespaces, concurrent edits and unique tmux targets', async () => {
    const add = { action: 'create' as const, agent, revision: revision([]) }
    await editAgent(home, 'default', add)
    await expect(editAgent(home, 'default', add)).rejects.toThrow('changed')
    const current = revision([agent])
    await expect(editAgent(home, 'default', { ...add, revision: current, agent: { ...other, id: 'b' } })).rejects.toThrow('namespace')
    await expect(editAgent(home, 'default', { ...add, revision: current, agent: { ...agent, id: 'b' } })).rejects.toThrow('tmux')
    await editAgent(home, 'default', { action: 'remove', id: 'a', revision: current })
    expect(await readAgents(home, 'default')).toEqual([])
    expect(await readAgents(home, 'elsewhere')).toEqual([other])
})

test('a bound agent can be renamed and removed without changing its saved session', async () => {
    await editAgent(home, 'default', { action: 'create', agent, revision: revision([]) })
    await saveBinding(home, agent, { sessionId: 's', runtimeId: 'r', threadId: 't', version: 1, ready: true, history: ['s'] }, 1)
    const rename = { action: 'edit' as const, revision: revision([agent]), agent: { ...agent, name: 'B' } }
    await expect(editAgent(home, 'default', { ...rename, agent: { ...agent, cwd: '/other' } })).rejects.toThrow('bound')
    await editAgent(home, 'default', rename)
    await editAgent(home, 'default', { action: 'remove', revision: revision([rename.agent]), id: 'a' })
    expect((await readBinding(home, agent))?.sessionId).toBe('s')
    const restore = { action: 'create' as const, revision: revision([]), agent }
    await expect(editAgent(home, 'default', { ...restore, agent: { ...agent, cwd: '/other' } })).rejects.toThrow('bound')
    await editAgent(home, 'default', restore)
    expect((await readBinding(home, agent))?.history).toEqual(['s'])
})
