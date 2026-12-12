---
description: "Every gotchagent command and its main flags: agent launchers, hub, runner, auth, resume, peer tools, jobs, usage and diagnostics."
---

# CLI Reference

Every `gotchagent` command, its purpose and its main flags. Options for agent
commands go after the agent name. For environment variables, see
[Configuration](./configuration.md).

```bash
gotchagent                       # Choose an installed agent interactively
gotchagent <agent> [options]     # Start an agent session
gotchagent <command> [options]   # Run a GotchAgent command
gotchagent --help                # Short help (-h, help)
gotchagent --version             # Print the version (-v)
```

Running `gotchagent` with no arguments needs an interactive terminal. Scripts and
services must name the agent or command explicitly.

## Managed workspace

Run `gotchagent init`, `gotchagent login`, `gotchagent start` and `gotchagent token` for a local workspace.
The [setup guide](../../README.md) lists service, profile and update commands.

## Agent sessions

Each command starts the agent in the current directory and registers the
session with the hub. If `GOTCHAGENT_API_URL` and `apiUrl` are unset, this machine
has run a hub before (its token is in `settings.json`), and nothing listens
on port 3006, the CLI starts a hub in the background for the duration of the
session. `gotchagent claude` also starts the runner if it is not running the
installed version.

| Command | Agent |
|---------|-------|
| `gotchagent claude` | Claude Code |
| `gotchagent codex` | OpenAI Codex |
| `gotchagent cursor` | Cursor Agent |
| `gotchagent copilot` | GitHub Copilot |
| `gotchagent grok` | Grok Build |
| `gotchagent opencode` | OpenCode |
| `gotchagent kimi` | Kimi Code |
| `gotchagent pi` | Pi |
| `gotchagent dsh` | DeepSeek Harness (ACP) |
| `gotchagent agy` | Antigravity |

`gotchagent gemini` only prints a notice: the Gemini CLI was retired in June 2026.
Existing Gemini sessions remain viewable.

See [Supported Agents](./agents.md) for installation, permission modes and
agent-specific behavior.

### Common flags

Support varies by agent. Claude, Codex and Cursor pass unknown flags through
to the agent; the other agents ignore them.

| Flag | Description |
|------|-------------|
| `--permission-mode <mode>` | Initial permission mode. Allowed values depend on the agent (for example Claude `default`, `acceptEdits`, `auto`, `bypassPermissions`, `plan`). Pi has none. |
| `--yolo` | Shortcut for the agent's auto-approve mode (`bypassPermissions`, `yolo` or `always-proceed`). Ignored when `--permission-mode` is given. |
| `--model <id>` | Model to start with. |
| `--effort <level>` | Reasoning effort, where the agent supports it. Codex uses `--model-reasoning-effort`; `gotchagent dsh` rejects it. |
| `--resume <id>` | Resume a native agent conversation. Codex uses `gotchagent codex resume` instead. |

### Per-agent flags

| Agent | Flags |
|-------|-------|
| Claude | Unknown flags pass through to `claude`, so `gotchagent claude --resume` and `--continue` work; when GotchAgent already owns that conversation, the existing GotchAgent session is reopened. `--dangerously-skip-permissions` is treated as `--yolo`. `--model=<id>` is accepted. |
| Codex | `--model-reasoning-effort <level>`, `--service-tier fast\|standard`, `--collaboration-mode default\|plan`, `--dangerously-bypass-approvals-and-sandbox` (same as `--yolo`). `gotchagent codex resume <thread-id>` or `gotchagent codex resume --last [--all]` resumes a native thread. `fork`, `exec`, `review`, `login` and `logout` must be run with native `codex`. |
| Cursor | `--mode <mode>`, `--plan`, `--force` (same as `--yolo`), `--auto-review`, `--cursor-worktree [name]`, `--cursor-add-dir <dir>` (repeatable), `--continue`. `gotchagent cursor resume <chat-id>` or `--resume <chat-id>` resumes a chat. |
| Copilot | `--copilot-agent-mode interactive\|plan\|autopilot` (alias `--mode`). |
| OpenCode | `-s` / `--session <id>` resumes an OpenCode session. |
| Pi | `--session-id <id>` resumes a Pi session. |
| DeepSeek Harness, Antigravity | Remote-only; there is no local terminal UI. The ACP server for `gotchagent dsh` is set with `GOTCHAGENT_DSH_ACP_*`. |

Flags beginning with `--gotchagent-` and `--started-by`, `--existing-session-id`
are used internally when the runner spawns a session.

## Hub

### `gotchagent hub`

Starts the hub: API, web app, Socket.IO and notifications. `gotchagent server` is an
alias.

| Flag | Description |
|------|-------------|
| `--host <addr>` | Bind address (sets `GOTCHAGENT_LISTEN_HOST`). Default `127.0.0.1`. |
| `--port <port>` | Port (sets `GOTCHAGENT_LISTEN_PORT`). Default `3006`. |
| `--relay` | Start the optional tunnel on builds that include tunwg. The npm archive omits tunwg. |
| `--no-relay` | Disable the relay (the default). The last of `--relay` / `--no-relay` wins. |

`--host` and `--port` also accept `--host=<addr>` / `--port=<port>`. Like the
environment variables they set, they are saved to `settings.json` when
`listenHost` / `listenPort` is not set there yet, and later runs without the
flag keep the saved value. A flag always wins over the file for its run.

```bash
gotchagent hub --relay
gotchagent hub --host 0.0.0.0 --port 8080
```

See [Installation → Hub setup](./deployment.md#hub-setup) and
[Deployment](./deployment.md).

## Runner

### `gotchagent runner`

Manages the background service that spawns sessions on request from the web
or native apps.

| Subcommand | Description |
|------------|-------------|
| `start` | Start the runner in the background. Stops an existing runner first, so new flags and environment take effect. |
| `start-sync` | Run the runner in the foreground. Use this under systemd, launchd or pm2. |
| `stop` | Stop the runner. Sessions keep running. |
| `status` | Show runner diagnostics. |
| `list` | List sessions the runner is tracking. |
| `stop-session <session-id>` | Stop one runner-managed session. |
| `logs` | Print the path of the latest runner log. |

`--workspace-root <path>` (repeatable, `~` expanded) restricts directory
browsing and spawning to the given directories. It applies to `start` and
`start-sync`. Running `gotchagent runner` without a subcommand prints help.

See [Installation → Runner setup](./deployment.md#runner-setup).

## Sessions

### `gotchagent resume [session-id]`

Reopens an existing GotchAgent session on this machine in the terminal, with its
original agent and settings. Without an ID, it opens a picker where you can
search by title, first message, or directory. In a non-interactive shell,
it prints the resumable sessions and exits. If the
session is running remotely, control is handed back to this terminal.

### `gotchagent set-mode <session> <mode>`

Changes the permission mode of a session, like the web permission picker.
Active sessions switch immediately; inactive sessions use it on next resume.
`<session>` may be an id prefix (8 characters is usually enough). An invalid
mode prints the allowed list.

### `gotchagent usage`

Shows when agents were working across every machine on the hub.

| Flag | Description |
|------|-------------|
| `--since <time>` | Window start: `30m`, `24h`, `7d`, an ISO date, or epoch milliseconds. Default: 24 hours ago. |
| `--until <time>` | Window end. Windows are at most 31 days. |
| `--json` | Machine-readable output (schema `gotchagent.activity.v1`). |

Exit codes: `2` bad arguments, `3` not signed in or refused, `4` hub too old,
`1` other errors.

### `gotchagent attach` / `gotchagent detach` (experimental, macOS)

Bridges GotchAgent to a thread already loaded in an external Codex app-server, such
as Codex Desktop, without taking ownership of it.

```bash
gotchagent attach --socket /absolute/path.sock --list           # List attachable threads
gotchagent attach <thread-id> --socket /absolute/path.sock [--new-view]
gotchagent detach <gotchagent-session-id>
```

`attach` runs in the foreground. Ctrl-C, `detach`, and ending the session in
GotchAgent disconnect GotchAgent only; the external thread keeps running.

### `gotchagent codex-desktop setup` / `gotchagent codex-desktop remove` (experimental, macOS)

Syncs loaded Codex conversations from the official ChatGPT desktop app to the
configured GotchAgent Hub. Open a Codex chat in ChatGPT and it appears in GotchAgent without
running `gotchagent attach`. Requires a saved GotchAgent connection.

```bash
gotchagent codex-desktop setup             # Set up this login and future GUI logins
gotchagent codex-desktop setup --restart   # Also quit and reopen ChatGPT normally
gotchagent codex-desktop remove            # Undo the setup without stopping the daemon
gotchagent codex-desktop remove --restart  # Undo and reopen ChatGPT to apply the change
```

See [desktop shared sessions](./codex-shared-sessions.md#experimental-external-desktop-bridge-macos)
for prerequisites and troubleshooting.

## Peer sessions

These commands let one session, script or agent work with another session on
the same hub and namespace. Inside a session, agents should prefer the
equivalent MCP tools (`list_peers`, `inspect_peer`, `ping_peer`,
`spawn_peer`). All of them fail when `GOTCHAGENT_DISABLE_PEER_TOOLS` is set.

### `gotchagent ping-peer`

Sends a message to another session, or lists sessions.

```bash
gotchagent ping-peer --list [--all]                    # Active sessions; --all adds inactive
gotchagent ping-peer <session> "<message>"
gotchagent ping-peer <session> --message-file <path|->  # - reads stdin
```

| Flag | Description |
|------|-------------|
| `--delivery-mode auto\|queue\|steer` | `auto` (default) steers an active turn when the target supports it, otherwise queues. `steer` requires an active turn; `queue` waits for the current turn. |
| `--wake` | Resume an inactive target first. Without it, inactive targets are refused (exit code 5). |

### `gotchagent inspect-peer <session>`

Reads another session's metadata and recent messages without changing it.
`--limit <n>` sets the number of messages. It does not resume inactive
sessions.

### `gotchagent spawn-peer`

Spawns a new session through a runner and delivers its first message, then
verifies the message arrived.

```bash
gotchagent spawn-peer --dir ~/project --name "Fix flaky test" --message-file -
```

| Flag | Description |
|------|-------------|
| `--dir <path>` | Working directory on the target machine (required). |
| `--name <title>` | Session name, 1–255 characters (required). |
| `--message-file <path\|->` | First message; or pass the text as a positional argument. |
| `--machine <id\|hostname>` | Target runner. Default: this machine. |
| `--agent <flavor>` | Agent. Default: the hub's peer spawn default, otherwise `claude`. |
| `--model <id>`, `--effort <level>` | Model and effort overrides. |
| `--session-type simple\|worktree` | `worktree` creates a new git worktree from `--dir`. Default `simple`. |
| `--permission-mode <mode>` | Default: the hub's peer spawn default (`yolo` unless changed). |
| `--wait <seconds>` | How long to wait for the session to become active. Default `60` or `GOTCHAGENT_WAIT_ACTIVE_SECS`. |

When run inside a GotchAgent session, the first message is stamped with a link to
the parent session.

## Jobs

### `gotchagent job`

Attaches long-running work that outlives an agent turn to a session, so the
session list shows its progress while the agent is idle.

```bash
gotchagent job run <session> <key> --label <text> --progress unknown|fraction|until [...] -- <command>
gotchagent job set <session> <key> --label <text> --progress unknown|fraction|until [...]
gotchagent job update <session> <key> [--done N] [--total N] [--remaining N] [--status running|completed|failed]
gotchagent job clear <session> <key>
gotchagent job list <session>
```

`run` supervises the command, sends heartbeats and reports its exit status.
`--wake-on-terminal` resumes the owning session when the job completes or
fails. See [Session-attached jobs](./session-jobs.md) for when to attach a job,
which session id to use, and every flag.

## Setup and diagnostics

### `gotchagent auth`

| Subcommand | Description |
|------------|-------------|
| `login` | Prompt for the access token and save it to `settings.json`. Requires a terminal. |
| `status` | Show the hub URL, whether a token is set and where it comes from, the machine ID and host name. |
| `logout` | Remove the saved token and this machine's ID. |

See [Authentication](./authentication.md#cli-and-runner).

### `gotchagent doctor`

| Command | Description |
|---------|-------------|
| `gotchagent doctor` | Diagnostics report: versions, configuration, runner status, logs and relevant environment. |
| `gotchagent doctor clean` | Kill runaway GotchAgent processes. |
| `gotchagent doctor inline-media` | Check the image and media display bridge used by `display_image` / `display_media`. |

### `gotchagent mcp`

Starts a stdio MCP server that forwards GotchAgent tools (`change_title`,
`display_image`, `display_video`, `display_media`, the peer tools and
`session_job`) to a session's HTTP MCP endpoint.

| Flag | Description |
|------|-------------|
| `--url <url>` | Target HTTP MCP URL. Default: `GOTCHAGENT_HTTP_MCP_URL`. |
| `--tools <a,b,...>` | Expose only these tools. |

GotchAgent configures this automatically for the agents it wraps; run it yourself
only to connect another MCP client.

## Internal and retired commands

| Command | Status |
|---------|--------|
| `gotchagent mcp-proxy`, `gotchagent hook-forwarder` | Used internally by wrapped agents. Not for direct use. |
| `gotchagent connect`, `gotchagent notify` | Retired; they print an error. Use the hub's [notifications](./notifications.md) instead of `notify`. |
| `gotchagent gemini` | Retired; prints a notice. |
