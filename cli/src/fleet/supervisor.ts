import { type ChildProcess, spawn } from 'node:child_process'
import { chmod, mkdir, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { withSettingsFileLock } from '@gotchagent/protocol/settingsFileLock'
import { json, latest, selected, update } from './updates'

const home = process.env.GOTCHAGENT_HOME!
const launcher = process.env.GOTCHAGENT_LAUNCHER!
const socketDir = join(home, 'control')
const socket = join(socketDir, 'supervisor.sock')
const log = join(home, 'gotchagent.log')
const port = Number(process.env.GOTCHAGENT_LISTEN_PORT || '3006')
const url = 'http://127.0.0.1:' + port
export const lock = join(home, 'gotchagent-service')
const check = z.object({ supervisor: z.string(), fleetVersion: z.string(), online: z.boolean(), busy: z.boolean() })
const alive = (child: ChildProcess) => !!child.pid && child.exitCode === null && child.signalCode === null

async function stopChild(child: ChildProcess) {
    if (!alive(child)) return
    child.kill('SIGTERM')
    for (let i = 0; alive(child) && i < 100; i++) await delay(100)
    if (alive(child)) child.kill('SIGKILL')
}

async function waitUntil(test: () => Promise<boolean>, message: string) {
    for (let i = 0; i < 150; i++) {
        if (await test()) return
        await delay(200)
    }
    throw Error(message)
}

export async function control(action: string) {
    let response: Response
    try {
        response = await fetch('http://localhost/' + action, {
            unix: socket, method: 'POST', signal: AbortSignal.timeout(action === 'status' ? 2000 : 360000)
        })
    } catch (error) {
        if (['ENOENT', 'ECONNREFUSED', 'ConnectionRefused'].includes((error as NodeJS.ErrnoException).code ?? '')) return
        throw error
    }
    const result = await response.text()
    if (!response.ok) throw Error(result)
    return result
}

export async function start() {
    const status = await control('status')
    if (status) return status
    const output = await open(log, 'a', 0o600)
    await output.chmod(0o600)
    const proc = spawn(launcher, ['serve'], { detached: true, stdio: ['ignore', output.fd, output.fd] })
    await output.close()
    proc.unref()
    let result: string | undefined
    await waitUntil(async () => {
        if (!alive(proc)) throw Error('GotchAgent startup failed. Check ' + log)
        result = await control('status')
        return !!result && result.startsWith('Running')
    }, 'Startup timed out. Check ' + log).catch(error => {
        if (alive(proc)) proc.kill()
        throw error
    })
    return result + '\nUse gotchagent token to show the Web login token.'
}

export async function serve() {
    if (!Number.isInteger(port) || port < 1 || port > 65535 || process.env.GOTCHAGENT_API_URL !== url) {
        throw Error('Use the loopback GOTCHAGENT_API_URL for start, or run hub and runner separately.')
    }
    await mkdir(socketDir, { recursive: true, mode: 0o700 })
    await chmod(socketDir, 0o700)
    // A lease spans startup, supervision and teardown, even under systemd.
    await withSettingsFileLock(join(socketDir, 'owner'), async () => {
        await unlink(socket).catch(error => { if (error.code !== 'ENOENT') throw error })
        const children = new Set<ChildProcess>()
        let stopping = false
        let changing = false
        let running = ''
        let probe = ''
        let failure: Error | undefined
        let finish!: () => void
        const done = new Promise<void>(resolve => { finish = resolve })
        function shutdown(error?: Error) {
            stopping = true
            failure ??= error
            finish()
        }
        function child(args: string[], env: NodeJS.ProcessEnv) {
            const proc = spawn(launcher, args, { env, stdio: 'inherit' })
            children.add(proc)
            proc.once('error', error => shutdown(error))
            proc.once('exit', () => {
                if (children.has(proc) && !changing) shutdown(Error(args[0] + ' exited'))
            })
            return proc
        }
        async function stopPair() {
            for (const proc of [...children].reverse()) {
                children.delete(proc)
                await stopChild(proc)
            }
            running = ''
        }
        async function health() {
            const response = await fetch(url + '/health', {
                headers: { 'X-GotchAgent-Probe': probe }, redirect: 'error', signal: AbortSignal.timeout(1200)
            })
            const result = check.parse(await response.json())
            if (result.supervisor !== probe) throw Error('Wrong Hub')
            return result
        }
        async function boot() {
            await stopPair()
            if (stopping) throw Error('Stopping')
            const roots = z.array(z.string().startsWith('/')).min(1).safeParse(await json(join(home, 'gotchagent-roots.json')))
            if (!roots.success) throw Error('No local workspace roots. Run gotchagent init first.')
            const machine = z.object({ machineId: z.string().min(1) }).parse(await json(join(home, 'settings.json')))
            const state = z.object({ pid: z.number().int().positive() }).optional().parse(await json(join(home, 'runner.state.json')))
            if (state) {
                try { process.kill(state.pid, 0); throw Error('An independent Runner is already running') }
                catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error }
            }
            const target = (await selected(home)).current
            probe = randomUUID()
            const hub = child(['hub', '--host', '127.0.0.1', '--port', String(port)], {
                ...process.env, GOTCHAGENT_PROBE: probe, GOTCHAGENT_MACHINE: machine.machineId
            })
            await waitUntil(async () => {
                if (stopping || !alive(hub)) throw Error('Hub stopped during startup')
                const state = await health().catch(() => null)
                if (state && state.fleetVersion !== target) throw Error('Hub version mismatch')
                return !!state
            }, 'Hub not ready')
            const runner = child(['runner', 'start-sync', ...roots.data.flatMap(root => ['--workspace-root', root])],
                { ...process.env, GOTCHAGENT_DISABLE_VERSION_HANDOFF: '1' })
            await waitUntil(async () => {
                if (stopping || !alive(hub) || !alive(runner)) throw Error('Hub or Runner stopped during startup')
                return (await health().catch(() => null))?.online === true
            }, 'Runner did not connect')
            running = target
        }
        async function change(action: 'update' | 'rollback' | 'auto' | 'restart') {
            if (changing || stopping || !running) throw Error('Service is changing, retry later')
            changing = true
            try {
                if (action === 'restart') {
                    await boot()
                    return 'Restarted GotchAgent ' + running
                }
                return await update(home, action, async () => {
                    const state = await health()
                    return state.online && !state.busy && !stopping
                }, boot)
            } finally {
                changing = false
                if (!running || [...children].some(proc => !alive(proc))) shutdown(Error('Service unavailable'))
            }
        }
        const server = Bun.serve({
            unix: socket,
            async fetch(req, server) {
                server.timeout(req, 0)
                if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
                try {
                    const action = new URL(req.url).pathname.slice(1)
                    if (action === 'status') {
                        if (stopping) return new Response('Stopping')
                        if (!running) return new Response('Starting')
                        const state = await health().catch(() => null)
                        return new Response((state?.online ? 'Running' : 'Degraded') + ' GotchAgent ' + running +
                            ' · Hub ' + (state ? url : 'offline') + ' · Runner ' + (state?.online ? 'online' : 'offline'))
                    }
                    if (action === 'stop' && !changing) {
                        setTimeout(() => shutdown(), 50)
                        return new Response('Stopping')
                    }
                    if (action === 'update' || action === 'rollback' || action === 'restart') return new Response(await change(action))
                    return new Response('Service busy or unknown command', { status: 409 })
                } catch (error) { return new Response(String(error), { status: 500 }) }
            }
        })
        const stop = () => shutdown()
        process.on('SIGTERM', stop)
        process.on('SIGINT', stop)
        async function checkUpdates() {
            if (!process.env.GOTCHAGENT_BASE_VERSION || stopping || changing) return
            try {
                if (await json(join(home, 'auto-update.json')) === true) console.log(await change('auto'))
                else await latest(home)
            } catch (error) { console.warn('Update check:', String(error)) }
        }
        let timer: ReturnType<typeof setInterval> | undefined
        try {
            await boot()
            console.log('GotchAgent ' + running + ' · ' + url)
            void checkUpdates()
            timer = setInterval(() => void checkUpdates(), 3600000)
            await done
            if (failure) throw failure
        } finally {
            if (timer) clearInterval(timer)
            stopping = true
            while (changing) await delay(100)
            await stopPair()
            await server.stop()
            process.off('SIGINT', stop)
            process.off('SIGTERM', stop)
        }
    })
}

export async function stop() {
    if (!await control('stop')) return 'Already stopped'
    await waitUntil(async () => !await control('status').catch(() => undefined), 'Service did not stop')
    // The socket closes just before child teardown. Wait for the lease too.
    await withSettingsFileLock(join(socketDir, 'owner'), async () => {})
    return 'Stopped'
}
