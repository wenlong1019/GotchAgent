import { execFileSync } from 'node:child_process'
import { mkdir, realpath, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { FleetAgent, FleetId } from '@gotchagent/protocol/fleet'
import { withSettingsFileLock } from '@gotchagent/protocol/settingsFileLock'
import { randomUUID } from 'node:crypto'
import { atomic, json } from './updates'

async function edit<T>(file: string, schema: z.ZodType<T>, fallback: T, update: (v: T) => T) {
    const path = join(process.env.GOTCHAGENT_HOME!, file)
    return withSettingsFileLock(path, async () => {
        const existing = await json(path)
        const value = update(schema.parse(existing === undefined ? fallback : existing))
        await atomic(path, value)
        return value
    })
}

async function profileHome(id: string) {
    const home = join(process.env.GOTCHAGENT_HOME!, 'profiles', id)
    const profiles = await edit('gotchagent-profiles.json',
        z.record(z.string(), z.object({ home: z.string().startsWith('/') }).passthrough()), {},
        entries => ({ [id]: { home }, ...entries }))
    if (profiles[id].home === home) await mkdir(home, { recursive: true, mode: 0o700 })
    return profiles[id].home
}

export async function login(args: string[]) {
    const named = args[0] === '--profile'
    const id = named ? FleetId.parse(args[1]) : 'default'
    const home = await profileHome(id)
    execFileSync('codex', ['login', ...args.slice(named ? 2 : 0)], {
        env: { ...process.env, CODEX_HOME: home }, stdio: 'inherit'
    })
}

export async function init(invoked: string, name = 'workspace', path = invoked) {
    const id = FleetId.parse(name)
    const cwd = await realpath(resolve(invoked, path))
    if (!(await stat(cwd)).isDirectory()) throw new Error('Choose an existing workspace directory')
    const dir = process.env.GOTCHAGENT_HOME!
    const { machineId } = await edit('settings.json', z.record(z.string(), z.unknown()), {},
        s => ({ ...s, machineId: s.machineId ?? randomUUID() }))
    await profileHome('default')
    const agent = FleetAgent.parse({ id, name, namespace: process.env.CLI_API_TOKEN?.split(':')[1] || 'default', machineId,
        profileId: 'default', cwd, tmux: id })
    await edit('gotchagent.json', FleetAgent.passthrough().array(), [], rows => {
        const old = rows.find(a => a.id === id && a.namespace === agent.namespace)
        if (old && (old.cwd !== cwd || old.machineId !== machineId)) throw new Error('Agent already exists with a different directory or machine')
        if (!old && rows.some(a => a.machineId === machineId && a.tmux === id)) throw Error('tmux name already registered')
        return old ? rows : [...rows, { ...agent }]
    })
    // Only a local invocation can expand the runner's workspace allowlist.
    await edit('gotchagent-roots.json', z.array(z.string().startsWith('/')), [], roots => [...new Set([...roots, cwd])])
    console.log(`Agent ${id} · ${cwd}\nConfiguration: ${dir}/gotchagent.json\nCodex profiles: ${dir}/gotchagent-profiles.json`)
}
