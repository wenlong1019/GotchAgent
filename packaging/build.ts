import { chmodSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import manifest from './package.json'
import cli from '../cli/package.json'
import workspace from '../package.json'
import web from '../web/package.json'
import hub from '../hub/package.json'

if ([cli, workspace, web, hub].some(pkg => pkg.version !== manifest.version)) {
    throw new Error('CLI, Hub, Web, root and npm versions must match before packaging')
}

const root = resolve(import.meta.dir, '..')
const output = resolve(root, 'dist/npm')
const platforms = process.argv.includes('--all') ? ['x64', 'arm64'] : [process.arch]
if (process.platform !== 'linux' || platforms.some(p => !manifest.cpu.includes(p))) throw Error('Build on Linux x64 or arm64')
mkdirSync(resolve(output, 'bin'), { recursive: true })

for (const arch of platforms) {
    const target = arch === 'x64' && process.argv.includes('--all') ? 'bun-linux-x64-baseline' : 'bun-linux-' + arch
    const proc = Bun.spawn([process.execPath, 'run', '--cwd', 'cli', 'build:exe:allinone', '--without-tunnel', '--target', target],
        { cwd: root, stdout: 'inherit', stderr: 'inherit' })
    if (await proc.exited) throw Error('Failed to compile ' + target)
    const bin = resolve(output, 'bin/gotchagent-' + arch)
    copyFileSync(resolve(root, 'cli/dist-exe', target, 'gotchagent'), bin)
    chmodSync(bin, 0o755)
}
for (const path of ['packaging/gotchagent.cjs', 'cli/NOTICE', 'LICENSE', 'packaging/README.md']) {
    copyFileSync(resolve(root, path), resolve(output, path.split('/').pop()!))
}
const files = [...manifest.files.filter(file => file !== 'bin'), ...platforms.map(arch => 'bin/gotchagent-' + arch)]
writeFileSync(resolve(output, 'package.json'), JSON.stringify({ ...manifest, files, cpu: platforms }, null, 4) + '\n')
