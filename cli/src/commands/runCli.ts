import packageJson from '../../package.json'
import { getCliArgs } from '@/utils/cliArgs'
import { ensureLoopbackProxyBypass } from '@/utils/proxyEnv'
import { printCliHelp } from './help'

// Keep the native and npm launchers on the same command surface. Everything
// else goes through the regular adapter / utility registry.
const managementCommands = new Set([
    'init', 'login', 'start', 'stop', 'restart', 'status', 'token', 'serve',
    'service', 'check', 'update', 'rollback', 'auto-update'
])

export async function runCli(): Promise<void> {
    const args = getCliArgs()

    if (managementCommands.has(args[0])) {
        try {
            const { manage } = await import('@/fleet/manage')
            await manage(args)
        } catch (error) {
            console.error(error instanceof Error ? error.message : error)
            process.exitCode = 1
        }
        return
    }

    if (args[0] === 'gotchagent-pane') {
        const { followPane } = await import('@/fleet/terminal')
        return followPane(args[1])
    }

    if (args[0] === '--help' || args[0] === '-h' || args[0] === 'help') {
        printCliHelp()
        return
    }

    if (args[0] === 'version' || args[0] === '-v' || args[0] === '--version') {
        console.log(`GotchAgent ${packageJson.version}`)
        return
    }

    if (args.length === 0) {
        if (!process.stdin.isTTY || !process.stdout.isTTY) {
            console.error('Agent selection requires an interactive terminal. Run: gotchagent <agent> [options]')
            printCliHelp()
            process.exitCode = 1
            return
        }

        const { selectAgent } = await import('@/ui/selectAgent')
        const selection = await selectAgent()
        if (selection.type === 'exit') {
            process.exitCode = selection.exitCode
            return
        }
        args.push(selection.agent)
    }

    const { resolveCommand } = await import('./registry')
    const resolved = await resolveCommand(args)
    if (!resolved) {
        console.error(`Unknown ${args[0].startsWith('-') ? 'option' : 'command'}: ${args[0]}`)
        console.error('Run gotchagent to choose an agent, or use gotchagent <agent> [options]. See gotchagent --help.')
        process.exitCode = 1
        return
    }

    ensureLoopbackProxyBypass()
    const { isBunCompiled } = await import('@/projectPath')
    if (isBunCompiled()) {
        process.env.DEV = 'false'
    }

    const { command, context } = resolved

    if (command.requiresRuntimeAssets) {
        const { ensureRuntimeAssets } = await import('@/runtime/assets')
        await ensureRuntimeAssets()
        const { logger } = await import('@/ui/logger')
        logger.debug('Starting gotchagent CLI with args: ', args)
    }

    await command.run(context)
}
