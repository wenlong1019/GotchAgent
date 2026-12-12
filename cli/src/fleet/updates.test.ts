import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { create } from 'tar'
import { newer, selected, update } from './updates'

let home: string
const idle = async () => true
const noop = async () => {}
beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'fleet-release-'))
    vi.stubEnv('GOTCHAGENT_BASE_VERSION', '0.1.0')
})
afterEach(async () => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    await rm(home, { recursive: true, force: true })
})
async function fixture(tamper = false) {
    await mkdir(join(home, 'package/bin'), { recursive: true })
    await writeFile(join(home, 'package/bin/gotchagent-' + process.arch), 'executable')
    await writeFile(join(home, 'package/extra'), 'do not install')
    await create({ file: join(home, 'mock.tgz'), cwd: home, gzip: true }, ['package'])
    const archive = await readFile(join(home, 'mock.tgz'))
    const tarball = 'https://registry.npmjs.org/gotchagent/-/gotchagent-0.2.0.tgz'
    const integrity = 'sha512-' + createHash('sha512').update(archive).digest('base64')
    const fetcher = vi.fn(async (url: string) => url === tarball
        ? new Response(tamper ? 'invalid' : new Uint8Array(archive))
        : Response.json({ name: 'gotchagent', version: '0.2.0', dist: { integrity, tarball },
            repository: { url: 'git+https://github.com/wenlong1019/GotchAgent.git' } }))
    vi.stubGlobal('fetch', fetcher)
    return fetcher
}

it('compares stable versions numerically and ignores prerelease names', () => {
    expect(newer('0.10.0', '0.9.9')).toBe(true)
    expect(newer('0.9.9', '0.10.0')).toBe(false)
    expect(() => newer('0.10.0-beta', '0.9.9')).toThrow()
})
it('defers while busy, installs only the selected binary and respects rollback', async () => {
    const fetcher = await fixture()
    expect(await update(home, 'auto', async () => false, noop)).toContain('deferred')
    expect(fetcher).toHaveBeenCalledTimes(1)
    await update(home, 'auto', idle, noop)
    expect((await selected(home)).current).toBe('0.2.0')
    const root = join(home, 'releases/0.2.0/node_modules/gotchagent')
    expect(await readFile(join(root, 'bin/gotchagent-' + process.arch), 'utf8')).toBe('executable')
    await expect(readFile(join(root, 'extra'))).rejects.toThrow()
    await update(home, 'rollback', idle, noop)
    expect(await update(home, 'auto', idle, noop)).toContain('Skipped')
    expect((await selected(home)).current).toBe('0.1.0')
})
it('restores the old release after a failed health check and suppresses retries', async () => {
    await fixture()
    const restart = vi.fn().mockRejectedValueOnce(Error('bad health')).mockResolvedValueOnce(undefined)
    await expect(update(home, 'update', idle, restart)).rejects.toThrow('Restored')
    expect(restart).toHaveBeenCalledTimes(2)
    expect((await selected(home)).current).toBe('0.1.0')
    expect(await update(home, 'auto', idle, noop)).toContain('Skipped')
})
it('never activates a corrupt release', async () => {
    await fixture(true)
    await expect(update(home, 'update', idle, noop)).rejects.toThrow('integrity')
    expect((await selected(home)).current).toBe('0.1.0')
})
