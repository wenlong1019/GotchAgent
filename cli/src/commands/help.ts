import { CREATABLE_AGENT_FLAVORS, getFlavorLabel } from '@gotchagent/protocol'

export function printCliHelp(): void {
    const agents = [...CREATABLE_AGENT_FLAVORS].sort().map((agent) => (
        `  ${`gotchagent ${agent}`.padEnd(26)} ${getFlavorLabel(agent)}`
    )).join('\n')

    console.log(`GotchAgent - Coding agents with remote control

Usage:
  gotchagent                       Choose an agent interactively
  gotchagent <agent> [options]      Start an agent session
  gotchagent <command> [options]    Run a GotchAgent command

Workspace:
  gotchagent init [id] [directory] Register an agent and authorize a workspace
  gotchagent login [--profile ID]  Sign in to an isolated Codex profile
  gotchagent start | restart | stop
                                   Manage the local Hub and Runner
  gotchagent status | token        Show service status or print the Web token
  gotchagent serve                 Run in the foreground
  gotchagent service install | uninstall
                                   Manage the user systemd service
  gotchagent version | check       Show installed or latest npm version
  gotchagent update | rollback     Switch the managed npm release
  gotchagent auto-update on | off  Enable or disable hourly update checks
  gotchagent tmux attach -t NAME   Join a persistent terminal

Agents:
${agents}

Commands:
  gotchagent auth                  Manage authentication
  gotchagent resume [id]           Choose or resume an existing GotchAgent session
  gotchagent attach …              Experimental bridge to an external Codex thread
  gotchagent detach <id>           Detach GotchAgent without stopping the external engine
  gotchagent codex-desktop setup   Automatically sync ChatGPT Codex sessions on macOS
  gotchagent hub                   Start the API + web hub
  gotchagent server                Alias for gotchagent hub
  gotchagent runner                Manage the background runner
  gotchagent doctor                Run diagnostics and troubleshooting
  gotchagent ping-peer             List peers or message another session
  gotchagent inspect-peer <id>     Read another session's metadata and messages
  gotchagent set-mode <id> <mode>  Change a session's permission mode
  gotchagent job                   Manage session jobs
  gotchagent usage [--json]        When agents were working, across machines
  gotchagent mcp                   Start the MCP stdio bridge

Options:
  -h, --help                 Show GotchAgent help
  -v, --version              Show GotchAgent version

Examples:
  gotchagent                       Choose an installed agent
  gotchagent claude --resume       Resume a Claude session
  gotchagent codex --yolo          Start Codex with automatic approvals
  gotchagent auth login            Configure authentication

Agent options belong after the agent name; supported options vary by agent.
Scripts and non-interactive shells must specify an agent explicitly.`)
}
