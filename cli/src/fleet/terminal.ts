import { spawn } from 'node:child_process'
import { open, readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { RuntimeSchema, runtimeAlive } from '@/codex/shared/registry'
import { releaseStdinForChild } from '@/utils/stdinLifecycle'
import { killProcessByChildProcess } from '@/utils/process'

// Replacing this small pointer is a request to attach. A TUI exit leaves
// the supervisor in the pane until the operator opens the Agent again.
async function attachment(path: string) {
    const file = await open(path, 'r').catch((e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e
        return undefined
    })
    if (!file) return
    try {
        const stat = await file.stat({ bigint: true })
        return { path: await file.readFile('utf8'), revision: stat.ino + '-' + stat.mtimeNs }
    } finally { await file.close() }
}

export async function followPane(pointer: string) {
    if (!process.stdin.isTTY) throw new Error('GotchAgent needs a terminal')
    let detachedAt: string | undefined
    console.log('GotchAgent · Waiting for the shared Codex runtime…')
    for (;;) {
        const link = await attachment(pointer)
        if (!link || detachedAt === link.revision) { await delay(300); continue }
        const read = async () => RuntimeSchema.parse(JSON.parse(await readFile(link.path, 'utf8')))
        const runtime = await read()
        const fleet = runtime.fleet
        if (!fleet || !runtimeAlive(runtime) || !runtime.sessions[fleet.current]?.active) {
            detachedAt = link.revision
            continue
        }
        releaseStdinForChild()
        const child = spawn(runtime.command, [...runtime.args, '--remote', fleet.endpoint, 'resume', runtime.sessions[fleet.current].threadId],
            { cwd: fleet.cwd, env: { ...process.env, CODEX_HOME: runtime.codexHome }, stdio: 'inherit' })
        let exited = false
        const done = new Promise<void>((resolve, reject) => {
            child.once('exit', () => { exited = true; resolve() })
            child.once('error', e => { exited = true; reject(e) })
        })
        let version = fleet.version
        try {
            while (!exited) {
                await Promise.race([delay(350), done])
                if (exited) {
                    detachedAt = (await attachment(pointer))?.revision
                    console.log('GotchAgent · Terminal closed. Open this Agent to reconnect.')
                    break
                }
                const next = await read()
                if (!next.fleet || !runtimeAlive(next)) break
                if (next.fleet.ready) version = next.fleet.version
                if (next.fleet.version !== version) break
            }
        } finally {
            if (!exited) await killProcessByChildProcess(child)
        }
        await done
    }
}
