import { createHash, randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { extract } from 'tar'
import { z } from 'zod'
import manifest from '../../../packaging/package.json'

export const version = manifest.version
const stable = z.string().regex(/^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/)
const selection = z.object({ base: stable, current: stable, previous: stable.optional(), held: stable.optional() })
const registry = 'https://registry.npmjs.org/gotchagent'
const release = z.object({
    version: stable, name: z.literal('gotchagent'),
    repository: z.object({ url: z.string().regex(/^(git\+)?https:\/\/github\.com\/wenlong1019\/GotchAgent(\.git)?$/i) }),
    dist: z.object({ tarball: z.string(), integrity: z.string().regex(/^sha512-[a-zA-Z0-9+/]+={0,2}$/) })
})
type Release = z.infer<typeof release>
export type Selection = z.infer<typeof selection>

export async function json(path: string) {
    try { return JSON.parse(await readFile(path, 'utf8')) as unknown }
    catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
    }
}

export async function atomic(path: string, data: unknown) {
    const tmp = path + '.' + randomUUID()
    await writeFile(tmp, JSON.stringify(data, null, 4) + '\n', { mode: 0o600 })
    await rename(tmp, path)
}

export function newer(candidate: string, current: string) {
    const old = stable.parse(current).split('.').map(Number)
    for (const [i, part] of stable.parse(candidate).split('.').entries()) {
        if (Number(part) !== old[i]) return Number(part) > old[i]
    }
    return false
}

export async function latest(home: string): Promise<Release> {
    const response = await fetch(registry + '/latest', { redirect: 'error', signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw Error('npm lookup failed (' + response.status + ')')
    const data = release.parse(await response.json())
    if (data.dist.tarball !== registry + '/-/gotchagent-' + data.version + '.tgz') throw Error('Unexpected npm archive URL')
    await atomic(join(home, 'gotchagent-latest.json'), { latest: data.version })
    return data
}

// Only extract this architecture's single, regular executable. No lifecycle
// scripts, registry overrides, links, or files outside the release directory.
async function stage(dir: string, data: Release) {
    const file = 'bin/gotchagent-' + process.arch
    const target = join(dir, data.version)
    const path = join('node_modules/gotchagent', file)
    const cached = await json(join(target, 'integrity.json'))
    if (cached === data.dist.integrity) return
    const tmp = await mkdtemp(join(dir, '.stage-'))
    try {
        const response = await fetch(data.dist.tarball, { redirect: 'error', signal: AbortSignal.timeout(180000) })
        if (!response.ok) throw Error('npm download failed (' + response.status + ')')
        const archive = Buffer.from(await response.arrayBuffer())
        if ('sha512-' + createHash('sha512').update(archive).digest('base64') !== data.dist.integrity) {
            throw Error('npm integrity check failed')
        }
        await writeFile(join(tmp, 'package.tgz'), archive)
        const root = join(tmp, 'node_modules/gotchagent')
        await mkdir(root, { recursive: true })
        await extract({ cwd: root, file: join(tmp, 'package.tgz'), strip: 1, strict: true, preserveOwner: false,
            filter: (name, entry) => name === 'package/' + file && 'type' in entry && entry.type === 'File' })
        await chmod(join(tmp, path), 0o755)
        await rm(join(tmp, 'package.tgz'))
        await atomic(join(tmp, 'integrity.json'), data.dist.integrity)
        await rename(tmp, target)
    } finally { await rm(tmp, { recursive: true, force: true }) }
}

export async function selected(home: string): Promise<Selection> {
    const base = stable.parse(process.env.GOTCHAGENT_BASE_VERSION ?? version)
    const old = selection.optional().parse(await json(join(home, 'releases/selection.json')))
    return old?.base === base ? old : { base, current: base }
}

export async function activate(path: string, old: Selection, next: Selection, restart: () => Promise<void>) {
    await atomic(path, next)
    try {
        await restart()
    } catch (error) {
        await atomic(path, { ...old, held: next.current })
        await restart()
        throw Error('Restored GotchAgent ' + old.current + ' after failed update: ' + String(error))
    }
}

export async function update(home: string, mode: 'update' | 'rollback' | 'auto',
    idle: () => Promise<boolean>, restart: () => Promise<void>) {
    if (!process.env.GOTCHAGENT_BASE_VERSION) throw Error('Source checkout: update with git pull --ff-only, bun install and ./gotchagent build')
    const old = await selected(home)
    const dir = join(home, 'releases')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    let target = old.previous
    if (mode !== 'rollback') {
        const data = await latest(home)
        target = data.version
        if (!newer(target, old.current)) return 'Already current: ' + old.current
        if (mode === 'auto' && old.held === target) return 'Skipped a rolled-back release'
        if (!await idle()) return 'Update deferred until sessions are idle'
        await stage(dir, data)
    }
    if (!target) throw Error('No previous release available')
    if (!await idle()) return 'Update deferred until sessions are idle'
    const next = { base: old.base, current: target, previous: old.current,
        held: mode === 'rollback' ? old.current : undefined }
    await activate(join(dir, 'selection.json'), old, next, restart)
    return 'GotchAgent ' + target
}
