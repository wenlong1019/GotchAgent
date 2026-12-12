import { mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { FleetAgent, FleetId } from '@hapi/protocol/paneFleet'
import { withSettingsFileLock } from '@hapi/protocol/settingsFileLock'

const [invoked, name = 'workspace', path = invoked] = process.argv.slice(2)
const id = FleetId.parse(name)
const cwd = await realpath(resolve(invoked, path))
if (!(await stat(cwd)).isDirectory()) throw new Error('Choose an existing workspace directory')
const dir = process.env.HAPI_HOME!
await mkdir(dir, { recursive: true, mode: 0o700 })
async function edit<T>(file: string, fallback: T, update: (v: T) => T) {
    const path = join(dir, file)
    return withSettingsFileLock(path, async () => {
        let data
        try { data = JSON.parse(await readFile(path, 'utf8')) as T }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; data = fallback }
        const value = update(data)
        const tmp = path + '.' + randomUUID()
        await writeFile(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
        await rename(tmp, path)
        return value
    })
}
const { machineId } = await edit<Record<string, unknown>>('settings.json', {}, s => ({ ...s, machineId: s.machineId ?? randomUUID() }))
const home = join(dir, 'profiles', 'default')
await mkdir(home, { recursive: true, mode: 0o700 })
await edit<Record<string, unknown>>('panefleet-profiles.json', {}, p => ({ default: { home }, ...p }))
const agent = FleetAgent.parse({ id, name, namespace: process.env.CLI_API_TOKEN?.split(':')[1] || 'default', machineId,
    profileId: 'default', cwd, tmux: id })
await edit<FleetAgent[]>('panefleet.json', [], rows => {
    const old = rows.find(a => a.id === id && a.namespace === agent.namespace)
    if (old && (old.cwd !== cwd || old.machineId !== machineId)) throw new Error('Agent already exists with a different directory or machine')
    return old ? rows : [...rows, agent]
})
console.log(`Agent ${id} · ${cwd} · tmux ${id}:0.0\nConfiguration: ${dir}/panefleet.json\nCodex profiles: ${dir}/panefleet-profiles.json`)
