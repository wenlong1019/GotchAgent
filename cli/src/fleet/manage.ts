import { execFileSync } from 'node:child_process'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { withSettingsFileLock } from '@gotchagent/protocol/settingsFileLock'
import { init, login } from './init'
import { atomic, json, latest, selected, update, version } from './updates'
import { control, lock, serve, start, stop } from './supervisor'

function unitString(value: string) {
    if (/[\r\n\0]/.test(value)) throw Error('Invalid systemd value')
    return JSON.stringify(value.replaceAll('%', '%%'))
}

async function service(home: string, action: string) {
    const systemctl = (...args: string[]) => execFileSync('systemctl', ['--user', ...args], { stdio: 'inherit' })
    const folder = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'systemd/user')
    const name = 'gotchagent.service'
    const path = join(folder, name)
    const heading = '# Managed by GotchAgent for ' + home + '\n'
    if (action === 'install') {
        if (await control('status')) throw Error('Stop the existing service with gotchagent stop first')
        const env = ['GOTCHAGENT_HOME', 'GOTCHAGENT_LISTEN_PORT', 'PATH'].filter(key => process.env[key])
            .map(key => 'Environment=' + unitString(key + '=' + process.env[key])).join('\n')
        const contents = heading + `[Unit]
Description=GotchAgent Hub and Runner
After=network.target

[Service]
Type=simple
${env}
ExecStart=:${unitString(process.env.GOTCHAGENT_LAUNCHER!)} serve
Restart=on-failure
RestartSec=5
KillMode=process
UMask=0077

[Install]
WantedBy=default.target
`
        await mkdir(folder, { recursive: true })
        await writeFile(path, contents, { flag: 'wx', mode: 0o600 })
        systemctl('daemon-reload')
        systemctl('enable', '--now', name)
    } else if (action === 'uninstall') {
        if (!(await readFile(path, 'utf8')).startsWith(heading)) throw Error('Not this GotchAgent service')
        systemctl('disable', '--now', name)
        await unlink(path)
        systemctl('daemon-reload')
    } else throw Error('Use service install or service uninstall')
}

export async function manage([command, ...args]: string[]) {
    const home = process.env.GOTCHAGENT_HOME!
    if (!home || !isAbsolute(home) || !process.env.GOTCHAGENT_LAUNCHER) throw Error('Run gotchagent with an absolute GOTCHAGENT_HOME')
    await mkdir(home, { recursive: true, mode: 0o700 })
    if (command === 'login') return login(args)
    if (command === 'init') {
        await init(process.env.GOTCHAGENT_INVOKED_CWD || process.cwd(), ...args)
        return console.log('Use gotchagent login for Codex authentication and gotchagent start to launch. Restart to apply new workspace roots.')
    }
    if (command === 'token') {
        const saved = z.object({ cliApiToken: z.string().optional() }).parse(await json(join(home, 'settings.json')) ?? {})
        const token = process.env.CLI_API_TOKEN || saved.cliApiToken
        if (!token) throw Error('Start the Hub first')
        return console.log(token)
    }
    if (command === 'service') return service(home, args[0])
    if (command === 'serve') return serve()
    if (command === 'status') return console.log(await control('status') ?? 'Stopped')
    if (command === 'check') return console.log('Installed ' + version + ' · npm ' + (await latest(home)).version)
    if (command === 'auto-update') {
        if (!process.env.GOTCHAGENT_BASE_VERSION || !['on', 'off'].includes(args[0])) throw Error('Use auto-update on or off with the npm installation')
        await atomic(join(home, 'auto-update.json'), args[0] === 'on')
        return console.log('Automatic updates ' + args[0])
    }
    await withSettingsFileLock(lock, async () => {
        if (command === 'start') return console.log(await start())
        if (command === 'stop') return console.log(await stop())
        if (command === 'restart') return console.log(await control('restart') ?? await start())
        if (command === 'update' || command === 'rollback') {
            const result = await control(command) ?? await update(home, command, async () => true, async () => {
                const out = execFileSync(process.env.GOTCHAGENT_LAUNCHER!, ['version'], { encoding: 'utf8', timeout: 15000 })
                if (out.trim() !== 'GotchAgent ' + (await selected(home)).current) throw Error('Invalid executable version')
            })
            return console.log(result)
        }
        throw Error('Unknown command. Run gotchagent --help')
    })
}
