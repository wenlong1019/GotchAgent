import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { FleetId, FleetProfileQuery, FleetRequest, type FleetStatus } from '@gotchagent/protocol/fleet'
import { withSettingsFileLock } from '@gotchagent/protocol/settingsFileLock'
import { configuration } from '@/configuration'
import { readRuntimes, runtimeAlive, runtimeAuthHash, runtimeDirectory, runtimeMayBeAlive } from '@/codex/shared/registry'
import { ApiClient } from '@/api/api'
import { getProcessStartMarker } from '@/utils/process'
import { runtimeControl } from '@/codex/shared/frontend'
import { getHappyCliCommand } from '@/utils/spawnHappyCLI'
import type { SpawnSessionOptions, SpawnSessionResult } from '@/modules/common/rpcTypes'

const exec = promisify(execFile)
const profiles = z.record(z.string(), z.object({
    home: z.string().startsWith('/'), apiKeyEnv: z.string().regex(/^[A-Za-z_][A-Za-z_0-9]*$/).optional()
}))
const journalSchema = z.object({
    config: z.string(), pending: z.boolean(), pane: z.string().optional(), runtime: z.string().optional()
})
async function atomic(path: string, value: string) {
    const temp = path + '.' + randomUUID()
    await writeFile(temp, value, { mode: 0o600 })
    await rename(temp, path)
}
async function load(path: string) {
    try { return await readFile(path, 'utf8') }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; return undefined }
}
async function tmux(...args: string[]) {
    return (await exec('tmux', args, { timeout: 5000 })).stdout.trim()
}
async function inspect(name: string) {
    try { await tmux('has-session', '-t', '=' + name) }
    catch (e) {
        if ((e as {code?: number}).code === 1 && /no server running|no sessions|can't find session|No such file/.test((e as {stderr: string}).stderr)) return
        throw e
    }
    const line = await tmux('display-message', '-p', '-t', '=' + name + ':0.0', '#{session_name} #{window_index} #{pane_index} #{pane_id} #{pane_pid}')
    const [actual, win, idx, pane, pid] = line.split(' ')
    if (actual !== name || win !== '0' || idx !== '0' || !pane || !pid) throw new Error('tmux target conflicts with an existing session')
    return { pane, pid }
}
async function ensurePane(name: string, pointer: string, cwd: string, prior?: string) {
    const existing = await inspect(name)
    const cli = getHappyCliCommand(['gotchagent-pane', pointer])
    if (existing) {
        const argv = (await readFile('/proc/' + existing.pid + '/cmdline', 'utf8')).split('\0')
        const i = argv.indexOf('gotchagent-pane')
        if (i < 0 || argv[i + 1] !== pointer || (prior && existing.pane !== prior)) {
            throw new Error('目标 tmux pane 已有其他程序或未受管的 Codex。请检查现场或配置另一个 tmux 名称。')
        }
        return existing.pane
    }
    const created = await tmux('new-session', '-d', '-P', '-F', '#{pane_id} #{window_index}', '-s', name, '-c', cwd, cli.command, ...cli.args)
    const [pane, win] = created.split(' ')
    await tmux('set-option', '-t', pane, 'base-index', '0')
    await tmux('set-window-option', '-t', pane, 'pane-base-index', '0')
    if (win !== '0') await tmux('move-window', '-s', pane, '-t', name + ':0')
    if ((await inspect(name))?.pane !== pane) throw new Error('Could not verify the new fixed tmux pane')
    return pane
}

// A manually launched GotchAgent wrapper is reusable only when its official remote TUI
// is in this pane's foreground group and exactly one live native root is bound.
async function manualBinding(agent: z.infer<typeof FleetRequest>['agent'], cwd: string, home: string, apiKey: string | undefined): Promise<FleetStatus | undefined> {
    const pane = await inspect(agent.tmux)
    if (!pane) return
    const { stdout } = await exec('ps', ['-eo', 'pid=,ppid=,pgid=,tpgid='])
    const processes = stdout.trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
    const parents = new Map(processes.map(([pid, parent]) => [pid, parent]))
    const under = (pid: number, parent: number) => {
        while (pid > 1 && pid !== parent) pid = parents.get(pid) ?? 0
        return pid === parent
    }
    for (const runtime of await readRuntimes({ strict: true })) {
        if (runtime.kind || runtime.fleet || runtime.hub !== configuration.apiUrl || runtime.authHash !== runtimeAuthHash()
            || runtime.codexHome !== home || !under(runtime.pid, Number(pane.pid)) || !runtimeAlive(runtime)
            || !runtime.serverPid || getProcessStartMarker(runtime.serverPid) !== runtime.serverMarker) continue
        const env = (await readFile('/proc/' + runtime.pid + '/environ', 'utf8')).split('\0')
        if (env.find(value => value.startsWith('OPENAI_API_KEY='))?.slice('OPENAI_API_KEY='.length) !== apiKey ||
            env.some(value => /^(CODEX_API_KEY|OPENAI_BASE_URL|CODEX_ACCESS_TOKEN|CODEX_AUTH_JSON)=.+/.test(value))) continue
        const active = Object.entries(runtime.sessions).filter(([, v]) => v.active)
        if (active.length !== 1) continue
        const [sessionId, binding] = active[0]
        if (binding.namespace !== agent.namespace) continue
        for (const [pid, , group, foreground] of processes) {
            if (group !== foreground || !under(pid, runtime.pid)) continue
            const argv = (await load('/proc/' + pid + '/cmdline'))?.split('\0') ?? []
            const remote = argv.indexOf('--remote')
            if (remote < 0 || argv[remote + 1] !== runtime.endpoint || !argv.includes(binding.threadId)) continue
            const session = await (await ApiClient.create()).getSession(sessionId)
            if (session.active && session.namespace === agent.namespace && session.metadata?.machineId === agent.machineId
                && session.metadata.codexSessionId === binding.threadId && session.metadata.hostPid === runtime.pid
                && await realpath(session.metadata.path) === cwd) {
                return { manual: true, ready: true, runtimeId: runtime.id, sessionId, threadId: binding.threadId, version: 0, history: [sessionId] }
            }
        }
    }
    return undefined
}

export async function runFleetAction(raw: unknown, machineId: string, allows: (cwd: string) => Promise<boolean>,
    spawn: (options: SpawnSessionOptions) => Promise<SpawnSessionResult>): Promise<FleetStatus | { profiles: string[] }> {
    const query = FleetProfileQuery.safeParse(raw)
    if (query.success) {
        if (query.data.directory) {
            const path = await realpath(query.data.directory)
            if (!await allows(path) || !(await stat(path)).isDirectory()) throw Error('Directory outside workspace roots')
        }
        const entries = profiles.parse(JSON.parse(await readFile(join(configuration.happyHomeDir, 'gotchagent-profiles.json'), 'utf8')))
        return { profiles: Object.keys(entries).filter(id => FleetId.safeParse(id).success) }
    }
    const { agent, initialId, intent } = FleetRequest.parse(raw)
    if (process.platform !== 'linux' || machineId !== agent.machineId) throw new Error('Agent requires its configured Linux node')
    const dir = configuration.happyHomeDir
    const cwd = await realpath(agent.cwd)
    if (!await allows(cwd) || !(await stat(cwd)).isDirectory()) throw new Error('Agent directory is outside workspace roots or unavailable')
    const profile = profiles.parse(JSON.parse(await readFile(join(dir, 'gotchagent-profiles.json'), 'utf8')))[agent.profileId]
    if (!profile) throw new Error('Profile is not configured on this runner')
    const home = await realpath(profile.home)
    const apiKey = profile.apiKeyEnv ? process.env[profile.apiKeyEnv] : undefined
    if (profile.apiKeyEnv && !apiKey && intent.action === 'open') throw new Error('Missing API key in runner environment for profile ' + agent.profileId)
    const root = join(dir, 'gotchagent', initialId)
    const journal = join(root, 'binding.json')
    const pointer = join(root, 'runtime-path')
    await mkdir(root, { recursive: true, mode: 0o700 })
    const bindings = async () => (await readRuntimes({ strict: true })).filter(r => r.fleet?.initialId === initialId || initialId in r.sessions)
    return withSettingsFileLock(join(dir, 'gotchagent', 'tmux-' + agent.tmux), async () => {
        const fingerprint = JSON.stringify([agent.machineId, agent.namespace, cwd, home, agent.profileId, agent.tmux, agent.model])
        const old = await load(journal)
        const state = journalSchema.parse(old ? JSON.parse(old) : { config: fingerprint, pending: false })
        if (state.config !== fingerprint) throw new Error('Configuration conflicts with a recorded binding. Use a new agent ID.')
        const save = () => atomic(journal, JSON.stringify(state))
        const records = await bindings()
        const candidates = records.filter(r => runtimeMayBeAlive(r))
        if (candidates.length > 1) throw new Error('Multiple possible owners. Inspect the node before restarting.')
        let runtime = candidates[0]
        if (runtime && (!runtimeAlive(runtime) || runtime.authHash !== runtimeAuthHash() || runtime.hub !== configuration.apiUrl || runtime.codexHome !== home)) {
            throw new Error('Runtime ownership or profile cannot be verified')
        }
        if (intent.action === 'open') {
            if (!old && !runtime) {
                const manual = await manualBinding(agent, cwd, home, apiKey)
                if (manual) return manual
            }
            // Refuse unrelated foreground processes before asking Runner to create anything.
            state.pane = await ensurePane(agent.tmux, pointer, cwd, state.pane)
            await save()
            if (!runtime && !state.pending) {
                const oldRuntime = records.find(r => r.id === state.runtime)
                if (state.runtime && !oldRuntime?.fleet) throw new Error('Previous runtime binding is missing')
                if (oldRuntime?.fleet && (oldRuntime.hub !== configuration.apiUrl || oldRuntime.authHash !== runtimeAuthHash()
                    || oldRuntime.codexHome !== home || oldRuntime.fleet.profileId !== agent.profileId || oldRuntime.fleet.cwd !== cwd
                    || oldRuntime.sessions[oldRuntime.fleet.current]?.namespace !== agent.namespace)) {
                    throw new Error('Previous runtime uses a different profile or GotchAgent identity')
                }
                const existingSessionId = oldRuntime?.fleet?.current
                state.pending = true; await save()
                const result = await spawn({ agent: 'codex', directory: cwd, machineId, model: agent.model,
                    approvedNewDirectoryCreation: false, validateDirectory: allows,
                    ...(existingSessionId ? { existingSessionId } : { reservedSessionId: initialId }),
                    fleet: { initialId, home, profileId: agent.profileId, apiKey } })
                if (result.type !== 'success') {
                    if (result.childStarted === false) { state.pending = false; await save() }
                    throw new Error(result.type === 'error' ? result.errorMessage : 'Directory approval required')
                }
            }
            for (let i = 0; !runtime?.fleet?.endpoint && i < 100; i++) {
                await delay(100)
                runtime = (await bindings()).find(r => runtimeAlive(r) && r.fleet?.initialId === initialId)!
            }
        }
        if (!runtime?.fleet?.endpoint || !runtimeAlive(runtime)) throw new Error(state.pending ? '启动结果尚未确认，请重试打开以接入已有实例' : 'Agent is offline')
        if (!runtime.serverPid || !runtime.serverMarker || getProcessStartMarker(runtime.serverPid) !== runtime.serverMarker) throw new Error('Cannot verify the Codex engine process')
        if (runtime.fleet.profileId !== agent.profileId || runtime.fleet.cwd !== cwd || runtime.codexHome !== home ||
            runtime.hub !== configuration.apiUrl || runtime.authHash !== runtimeAuthHash() ||
            runtime.sessions[runtime.fleet.current]?.namespace !== agent.namespace) throw new Error('Agent binding mismatch')
        if (intent.action === 'open') {
            state.runtime = runtime.id; state.pending = false; await save()
            await atomic(pointer, join(runtimeDirectory(), runtime.id + '.json'))
        } else if (intent.action !== 'status') {
            if (runtime.id !== intent.runtimeId) throw new Error('The runtime changed. Refresh before switching.')
            await runtimeControl(runtime, 'gotchagent/fleetSwitch', intent.sessionId, {
                version: intent.version, ...(intent.action === 'resume' ? { target: intent.target } : {})
            })
            runtime = (await bindings()).find(r => r.id === runtime.id)!
        }
        const fleet = runtime.fleet!
        const binding = runtime.sessions[fleet.current]
        return { runtimeId: runtime.id, sessionId: fleet.current, threadId: binding.threadId, version: fleet.version,
            ready: binding.active && fleet.ready, history: Object.keys(runtime.sessions).filter(sid => runtime.sessions[sid].active) }
    })
}
