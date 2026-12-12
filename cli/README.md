# GotchAgent CLI

Choose a supported coding agent from your terminal and control its sessions remotely through the gotchagent hub. See the [supported agents](../docs/guide/agents.md).

## What it does

- Starts Claude Code sessions and registers them with gotchagent-hub.
- Starts Codex mode for OpenAI-based sessions.
- Starts Cursor Agent mode for Cursor CLI sessions.
- Starts Grok Build locally or via ACP for remote sessions.
- Starts OpenCode mode via ACP and its plugin hook system.
- Starts DeepSeek Harness through an external ACP stdio server.
- Provides an MCP stdio bridge for external tools.
- Manages a background runner for long-running sessions.
- Includes diagnostics and auth helpers.

## Managed workspace

Run `gotchagent init`, `gotchagent login` and `gotchagent start` from a workspace.
Use `gotchagent token` for Web sign-in. The [project guide](../README.md)
covers node registration, profiles, updates and the systemd user service.

## Individual agents and services

1. Start the hub and set env vars (see ../hub/README.md).
2. Set the same CLI_API_TOKEN on this machine or run `gotchagent auth login`.
3. Run `gotchagent` to choose an agent, or `gotchagent <agent>` to start one directly.
4. Use the web app or Telegram Mini App to monitor and control.

## Commands

### Session commands

- `gotchagent` - Choose an agent interactively. Unavailable agents are shown with a reason and cannot be selected.
- `gotchagent claude` - Start a Claude Code session (passes through Claude CLI flags).
- `gotchagent codex` - Start Codex mode. See `src/codex/runCodex.ts`.
- `gotchagent codex resume <native-thread-id>` - Resume a Codex conversation by its native thread ID. For a GotchAgent session ID, use `gotchagent resume <id>`.
- `gotchagent codex-desktop setup [--restart]` - Opt in once on macOS to sync loaded ChatGPT Codex conversations with GotchAgent automatically. `gotchagent codex-desktop remove [--restart]` stops that sync without stopping the daemon.
- `gotchagent attach <native-thread-id> --socket /absolute/private/engine.sock` - Experimental macOS foreground bridge to an already-loaded external Codex thread. Independent of owned `gotchagent codex`; no server launch, native config injection or automatic Runner discovery. `--list` lists eligible loaded threads; `--new-view` explicitly replaces a history-rewrite-frozen projection.
- `gotchagent detach <gotchagent-session-id>` - Disconnect an attached worker only; leave the external server, turn and native queue intact. See [external bridge limits and acceptance status](../docs/guide/codex-shared-sessions.md#experimental-external-desktop-bridge-macos).
- `gotchagent cursor` - Start Cursor Agent mode. See `src/cursor/runCursor.ts`.
  Supports `gotchagent cursor resume <chatId>`, `gotchagent cursor --continue`, `--mode plan|ask`, `--yolo`, `--model`.
  Local and remote modes supported; new remote sessions use `agent acp`. Pre-ACP sessions retain the legacy `agent -p` stream-json resume path.
- `gotchagent grok` - Start Grok Build mode. See `src/grok/runGrok.ts`.
- `gotchagent copilot` - Start GitHub Copilot mode.
- `gotchagent kimi` - Start Kimi mode.
- `gotchagent agy` - Start Antigravity mode (remote-only).
- `gotchagent pi` - Start Pi mode (remote-only).
- `gotchagent opencode` - Start OpenCode mode via ACP. See `src/opencode/runOpencode.ts`.
  Note: OpenCode supports local and remote modes; local mode streams via OpenCode plugins.
- `gotchagent dsh` - Start DeepSeek Harness through ACP. See `src/dsh/runDsh.ts`.
  DSH is remote-only and its ACP server must be configured separately.
- `gotchagent resume [sessionId]` - List resumable sessions for this machine or resume one locally.
- `gotchagent ping-peer <session-id-prefix> <message>` - Message another session. Inactive targets are refused (exit 5) unless `--wake` resumes them first. Prefer this or MCP `ping_peer` / `list_peers` over reinventing JWT+curl. Also `--message-file` / `--list [--all]` (active sessions with machine and cwd; `--all` includes inactive).
- `gotchagent spawn-peer --dir PATH --name TITLE --message-file -` - Spawn a session and deliver a required first message. Optional `--machine ID|hostname` targets another runner (resolved via GET /api/machines); `--dir` must exist on the target, and `--session-type worktree` requires it to be a git repository. Machine spawn HTTP 200 is not a working peer; this command fails if the remit does not land. Prefer MCP `spawn_peer`.
- `gotchagent usage [--since 24h|7d|<ISO>|<ms>] [--until …] [--json]` - When agents were working across every machine on the hub, from `GET /api/activity`. `--json` prints one `gotchagent.activity.v1` report for other tools (time trackers); errors go to stderr with exit codes 2 (arguments), 3 (no token or refused), 4 (hub too old), 1 (other).
- `gotchagent inspect-peer <session-id-or-prefix>` - Read-only peer metadata + recent message text (no resume). Prefer this or MCP `inspect_peer` when a user cites `[title](/sessions/<id>)` or Copy-reference `See session "…" (/sessions/<id>) for context`. `/sessions/<id>` is a hub path, not a local file. Optional `--limit`.
- `gotchagent set-mode <session-id-or-prefix> <mode>` - Change the permission mode of an existing session, like the web permission picker. Active sessions switch immediately; inactive ones use it on next resume. An invalid mode prints the modes allowed for that agent.
- `gotchagent job set|update|clear|list|run` - Attach long-running outliving work to a session so the list UI shows progress while the agent is idle (`tiann/hapi#1404`). Prefer `"$GOTCHAGENT_SESSION_ID"`. Heartbeat via `update` (or `run`); honest `--remaining` or `--done`/`--total` (omit counts if unknown — never invent a percent). Late-attach clock fix: `set --started-at <epoch-ms>` or clear+set. See `docs/guide/session-jobs.md` and `gotchagent job --help`.

Peer messages default to `auto`: use the target's live capabilities and turn
state to steer an active, eligible turn; otherwise queue. Inactive peers require explicit `wake: true`; awakened peers enter the ordinary queue. This applies to every steering-supported
flavor: remote Claude, Pi, Codex, OpenCode, Antigravity on agy acp, and Cursor ACP.
Unsupported agents and legacy Cursor sessions queue instead. Prefer auto for routine collaboration
when queueing is an acceptable fallback.

Use explicit `queue` for non-urgent updates that can wait. Use `steer` for
important, time-sensitive findings the peer needs to know now, not after its
current turn: a correction that invalidates its assumptions, a blocker, or a
result that changes its next action. State why it matters now and what the peer
should adjust.
Explicit steer rejects unsupported agents, idle targets, and inactive targets
before sending. It does not abort the current turn or guarantee an immediate
response. MCP `ping_peer` accepts the same optional
`deliveryMode: "auto" | "queue" | "steer"` field. Auto is a peer-sender policy;
ordinary web/native chat delivery is unchanged.

Peer messages never wake an inactive session by default: `ping_peer` refuses
with `inactive` and sends nothing. Pass MCP `wake: true` (CLI `--wake`) only
when the user asked or the handed-off work requires that peer to act. Agents
should message only peers tied to their task (a cited session, their Parent,
peers they spawned or were handed off to), `inspect_peer` an unfamiliar peer's
machine, cwd, and recent work before messaging it, and never broadcast.
`list_peers` returns active sessions only unless `includeInactive: true`.

```bash
gotchagent ping-peer <session-id> 'The dependency is ready' --delivery-mode auto
gotchagent ping-peer <session-id> 'Run the next check' --delivery-mode queue
gotchagent ping-peer <session-id> 'Use the corrected input path' --delivery-mode steer
```

Every submission retains one `ping-peer-` localId. Auto first stores an ordinary
queued message, then tries the existing queued-message Steer action when the
live target is eligible. A steer rejection or unconfirmed steer response retains
that same accepted message without resending or retrying the action. The
receipt and progress output say whether steering was not attempted, rejected by
the Hub, or not confirmed with delivery unresolved. An
`accepted` receipt proves Hub acceptance, not whether the message remains queued
or has already been consumed. Actual runtime acknowledgements determine delivery.

Steer success reports `steered`, or `invoked` when consumption won the race.
Explicit steer still reports an error if steering cannot be confirmed after
acceptance, including the original localId. Initial send failures or ACK loss
are never converted into successful auto fallback. Inspect the target before
retrying an unconfirmed send; do not automatically resend the prompt.

The picker lists agents alphabetically by command name. Use Up/Down and Enter
to choose; Esc or Ctrl-C cancels. It appears on every bare invocation, even
when only one agent is available. No default agent or selection is saved.

Scripts and non-interactive shells must specify an agent. Old implicit-Claude
commands such as `gotchagent --yolo`, `gotchagent --resume`, and `gotchagent "prompt"` now report
an error; use `gotchagent claude --yolo`, `gotchagent claude --resume`, or
`gotchagent claude "prompt"` instead.

`gotchagent --help`, `gotchagent -h`, and `gotchagent help` show only GotchAgent's help, without starting
a session or requiring an installed agent. `gotchagent --version` / `gotchagent -v` show
GotchAgent's version. Flags after an agent name are handled by that agent's existing
integration; supported flags vary by agent. GotchAgent does not translate or append
agent help text.

### Resume a remote session locally

```bash
gotchagent resume
gotchagent resume <session-id>
```

`gotchagent resume` lists resumable sessions for the current machine. `gotchagent resume <session-id>` hands off an active remote session and opens the same GotchAgent session in the local terminal.

For Codex, the terminal and Web stay usable at the same time. Closing the
original terminal stops a terminal-started run, but its history remains
resumable. Sessions started from the Web run under the Runner; closing a
terminal attached later does not stop them. **End session** archives the
selected conversation. See [Codex usage and limits](../docs/guide/codex-shared-sessions.md)
for details.

### Answer local Claude prompts from GotchAgent

In a local Claude session started by `gotchagent claude`, main-session `AskUserQuestion`
questions and tool permission prompts can also be answered from the web app.
The terminal dialog stays usable; answering does not restart Claude or switch
the session to remote mode. Claude arbitrates terminal/web races, and GotchAgent
records the native result rather than assuming the web response won.

The bridge uses Claude's `PermissionRequest` hook, not a blocking
`PreToolUse` approval gate. An unanswered remote request expires after one
hour; expiration, disconnection, or bridge failure leaves the native prompt
available. Local answers/cancellation, session changes, and mode switches
withdraw stale web controls. Cancellation detection may wait for the next
transcript scan.

Verified with Claude Code **2.1.221**. Background subagents, `ExitPlanMode`,
and requests that cannot be unambiguously matched to a native tool call remain
terminal-only. Earlier Claude versions have not been verified.

### Authentication

- `gotchagent auth status` - Show authentication configuration and token source.
- `gotchagent auth login` - Interactively enter and save CLI_API_TOKEN.
- `gotchagent auth logout` - Clear saved credentials.

See `src/commands/auth.ts`.

### Runner management

- `gotchagent runner start` - Replace any existing runner and start a detached process with the supplied flags/environment.
- `gotchagent runner stop` - Stop runner gracefully; agent sessions stay alive.
- `gotchagent runner start-sync` - Run in the foreground (for a process supervisor).
- `gotchagent runner status` - Show runner diagnostics.
- `gotchagent runner list` - List active sessions managed by runner.
- `gotchagent runner stop-session <sessionId>` - Terminate specific session.
- `gotchagent runner logs` - Print path to latest runner log file.

Both `start` and `start-sync` accept repeatable `--workspace-root <path>` (or `--workspace-root=<path>`). When set:

- The web `/browse` page surfaces scoped file trees rooted at those paths.
- The runner refuses `list-directory` and `spawn-session` requests for paths outside the configured roots.
- The runner can serve read-only file, Git, and ripgrep requests for inactive
  sessions through its machine-scoped `workspace-file-access` capability.
- `~` and `~/foo` are expanded.

Omitting the flag keeps manual session spawning unrestricted and leaves the
web `/browse` feature disabled. Machine directory lookups used by session
autocomplete and native pickers are still available, but are limited to the
runner's home directory.

See `src/runner/run.ts`.

### Diagnostics

- `gotchagent doctor` - Show full diagnostics (version, runner status, logs, processes).
- `gotchagent doctor clean` - Kill runaway GotchAgent processes.

See `src/ui/doctor.ts`.

### Other

- `gotchagent mcp` - Start MCP stdio bridge. See `src/codex/happyMcpStdioBridge.ts`.
- `gotchagent hub` - Start the bundled hub (single binary workflow).
- `gotchagent server` - Alias for `gotchagent hub`.

### Codex round timing

Completed live Codex turns persist their duration in the message stream, so Web
and PWA response details keep the same Round duration after refresh or a cached
tail reload. Local transcript timing uses the original start and completion
timestamps; imported history and turns without an observed live start do not
receive a new duration.

### Codex model catalog

To use an existing static Codex model catalog, set
`GOTCHAGENT_CODEX_MODEL_CATALOG_JSON` on the CLI/runner machine to an absolute path
or `~/...`. GotchAgent passes it as `-c model_catalog_json=...` to standalone and
shared app-servers, including resumed sessions. This explicit GotchAgent setting
has precedence over Codex configuration files; an explicit launch
`-c 'model_catalog_json="/path/to/catalog.json"'` takes precedence over GotchAgent.

When unset, GotchAgent adds no catalog override and Codex uses its normal configuration
and discovery. You can also configure `model_catalog_json` directly in Codex's
`config.toml`. GotchAgent does not inspect, generate, refresh or copy catalogs or
credentials, and does not start extra processes to prepare them. Codex validates
catalog contents during its normal startup and reports invalid files itself.
Use a complete catalog appropriate for the current provider/account and update
it when availability changes; a static catalog bypasses native discovery.

Paths support macOS, Linux and Windows, including spaces. Restart the runner
after changing its environment; existing servers use the new setting after
they are safely stopped and resumed. Inference traffic is unaffected.

### Codex MCP servers

Codex sessions keep the MCP servers configured in the user's Codex
`config.toml`. GotchAgent adds its own `gotchagent` bridge without replacing other user
servers. When a runner spawn supplies a Codex auth token, it copies only
`config.toml` into a temporary `CODEX_HOME` and writes the supplied `auth.json`,
preserving MCP settings without copying unrelated authentication state.
Without a supplied token, Codex uses the runner's normal Codex home/auth.
The `gotchagent` server name is reserved by GotchAgent.

On Windows, known package-manager shims (`uvx`, `npx`, `npm`, `pnpm`, `yarn`,
`bunx`, and `.cmd`/`.bat` commands) use a short-lived GotchAgent stdio compatibility
proxy before reaching the configured MCP server. The proxy keeps the original
command and arguments in a session-temporary file and forwards MCP JSON-RPC
bytes without putting environment-variable values into arguments or that file.
Secret and network variables still need to be listed in the MCP entry's
`env_vars` (or supplied through `env`); GotchAgent does not forward the whole host
environment automatically.

## Configuration

See `src/configuration.ts` for all options.

DeepSeek Harness ACP uses the official `dsh` CLI with `--profile acp` by default
(the ACP profile ships with `@deepseek-ai/dsh` since 0.2.0). Override the
executable or its arguments without shell parsing:

```bash
export GOTCHAGENT_DSH_ACP_COMMAND=dsh-acp-demo
export GOTCHAGENT_DSH_ACP_CONFIG=/path/to/deepseek-harness/examples/acp-agent/cordis.yml
gotchagent dsh
```

`GOTCHAGENT_DSH_ACP_CONFIG` maps to `--config` for the configured server. Without
`GOTCHAGENT_DSH_ACP_COMMAND` it instead applies to the official CLI, which has no
`--config` flag — the path is passed as a `--patch` overlay on top of
`--profile acp`.

For a source checkout, use JSON arguments:

```bash
export GOTCHAGENT_DSH_ACP_COMMAND=pnpm
export GOTCHAGENT_DSH_ACP_ARGS_JSON='["--dir", "/path/to/deepseek-harness", "run", "demo:acp"]'
```

The DSH ACP profile can restore native context through `session/resume` when
advertised; Hub history remains the transcript source. A legacy server may
fall back to a fresh session with a visible notice. Model catalogs are exposed
through `ListDshModels` and selected per turn via `session/set_config_option`.
DSH owns MCP injection, live tool/reasoning telemetry and permission policy.

### Required

- `CLI_API_TOKEN` - Shared secret; must match the hub. Can be set via env or `~/.gotchagent/settings.json` (env wins).

### Optional

- `GOTCHAGENT_API_URL` - Hub base URL (default: http://localhost:3006; also configurable as `apiUrl` in settings).
- `GOTCHAGENT_HOME` - Config/data directory (default: ~/.gotchagent).
- `GOTCHAGENT_EXPERIMENTAL` - Enable experimental features (true/1/yes).
- `GOTCHAGENT_EXTRA_HEADERS_JSON` - JSON object of extra headers to send on CLI → hub requests, e.g. `{"Cookie":"CF_Authorization=..."}`. Can also be set as the `extraHeaders` object in `~/.gotchagent/settings.json` (environment variable wins).
- `GOTCHAGENT_CLAUDE_PATH` - Path to a specific `claude` executable.
- `GOTCHAGENT_DSH_ACP_COMMAND` - ACP server executable for `gotchagent dsh` (default: `dsh` with `--profile acp`).
- `GOTCHAGENT_DSH_ACP_CONFIG` - Optional config path for the configured DSH ACP server (`--config` with `GOTCHAGENT_DSH_ACP_COMMAND`, `--patch` overlay on the default official CLI).
- `GOTCHAGENT_DSH_ACP_ARGS_JSON` - Optional JSON array of ACP server arguments.
- `GOTCHAGENT_HTTP_MCP_URL` - Default MCP target for `gotchagent mcp`.

### Runner

- `GOTCHAGENT_RUNNER_HEARTBEAT_INTERVAL` - Heartbeat interval in ms (default: 60000).
- `GOTCHAGENT_RUNNER_HTTP_TIMEOUT` - HTTP timeout for runner control in ms (default: 10000).
- `GOTCHAGENT_RUNNER_WEBHOOK_TIMEOUT_MS` - Session-start webhook timeout in ms (default: 15000); raise for slow agent startup/resume.
- `GOTCHAGENT_DISABLE_VERSION_HANDOFF` - Set to `1` to disable automatic runner replacement on CLI binary changes.
- `GOTCHAGENT_RUNNER_SUPERVISED` - Set to `1` only when a supervisor restarts the runner after exit; enables the web Restart control's supervised path.

### Worktree (set by runner)

- `GOTCHAGENT_WORKTREE_BASE_PATH` - Base repository path.
- `GOTCHAGENT_WORKTREE_BRANCH` - Current branch name.
- `GOTCHAGENT_WORKTREE_NAME` - Worktree name.
- `GOTCHAGENT_WORKTREE_PATH` - Full worktree path.
- `GOTCHAGENT_WORKTREE_CREATED_AT` - Creation timestamp (ms).

### Set for the wrapped agent

- `GOTCHAGENT_SESSION_ID` - The current GotchAgent session ID, available inside agent shells. Use it in scripts that target the current conversation without listing sessions.
- An explicitly configured `GOTCHAGENT_API_URL` is also made available to agent shells. GotchAgent does not copy settings-backed `CLI_API_TOKEN` secrets into the agent environment; credentials already present in the parent environment may still be inherited. Web Terminal PTYs (session Terminal button) strip hub secrets and agent-context markers (`GOTCHAGENT_AGENT_CONTEXT`, `CURSOR_AGENT`, …) and set `GOTCHAGENT_USER_TERMINAL=1` so operator tools treat that shell as human-facing.

For peer discovery and messaging, use the session's MCP `list_peers`,
`inspect_peer`, and `ping_peer` tools, or the corresponding CLI commands.
To create a new peer with work attached, use MCP `spawn_peer` or `gotchagent spawn-peer`.
The first message is required and verified in the transcript before success;
machine-spawn HTTP 200 alone does not prove the task was delivered. In-session
spawns add a Parent `[title](/sessions/<uuid>)` citation so parent renames do not
change its identity.
With `waitForReply` on `ping_peer` or `spawn_peer`, the peer's reply is posted
back into the calling session when the peer's turn ends (Pi peers are not
supported). The caller's CLI process does the polling, so if that process exits
first, the reply is not posted back; it stays in the peer session.
On a remote runner host, configure the matching hub URL and token so shell
commands reach the same hub (`gotchagent auth login` saves the token).

For example, this source-checkout helper displays an image in the current
session when MCP is unavailable:

```bash
bun scripts/tooling/gotchagent-display-image.mjs /absolute/path/to/image.png "optional title"
```

## Session lifecycle invariants

- Runner waits up to 30 seconds for Codex startup (15 seconds for other agents),
  overridable with `GOTCHAGENT_RUNNER_WEBHOOK_TIMEOUT_MS`. A Codex startup deadline
  returns an unconfirmed result and keeps its process tracked; a late webhook
  completes the same session. Wait for that row or explicitly stop it rather
  than creating duplicates. Process exit and explicit stop still clean up the
  child. The Hub gives Codex spawn RPCs 60 seconds for preflight plus startup.
- On macOS, when the spawner's responsible process goes away with it (a runner
  started by launchd, directly or through the npm launcher `bin/gotchagent.cjs`,
  which passes `GOTCHAGENT_LAUNCHER_PID`), every detached `spawnHappyCLI` child
  (sessions, runner handoff, runner start) is started with
  `GOTCHAGENT_DISCLAIM_RESPONSIBILITY=<spawner pid>`. In a direct child of that pid,
  the entry hook clears the variable and re-executes the same executable in
  place so the child becomes its own responsible process; the pid, stdio and
  cwd are unchanged. Without this, a session kept alive across a runner restart
  loses LAN access for every new process in its tree (macOS Local Network
  check, `EHOSTUNREACH`) once the old runner is gone. Spawners started from
  Terminal or SSH keep the inherited responsibility (and its implicit LAN
  allowance). Binaries without the hook ignore the variable; any failure in the
  hook falls back to a plain exec or to continuing in-process, and is logged.
  Implementation: `src/runtime/disclaimExec.ts`, `src/runtime/responsibility.ts`.

When changing agent bootstrap, handoff, or shared-session plumbing:

- One conversation keeps one GotchAgent session id. `GOTCHAGENT_SESSION_ID` is exported into the agent process at bootstrap and cannot change afterwards, so a resume must pick the GotchAgent session *before* the agent starts. Terminal `gotchagent claude --resume <id>` / `--continue` look up the owning session (`GET /cli/sessions/resume-target-by-agent`, which also matches rotated-away ids in `claudeSessionIdHistory`) and reopen it with `--existing-session-id`, handing an active remote session over first, asking the hub to clear a hub-authored archive on an inactive one (`POST /cli/sessions/:id/prepare-local-resume`; bootstrap still refuses hub-archived rows), and refusing one already controlled by another terminal; bare `--resume` uses the `gotchagent resume` picker filtered to Claude. `--fork-session` and conversations unknown to GotchAgent start a new session. Implementation: `src/claude/resumeIdentity.ts`, `src/commands/resume.ts` (`prepareLocalResume`).
- Hub agent-id dedup remains the safety net for older CLIs and races. Every merge that deletes a row writes a `session_redirects` entry, so a merged-away id keeps resolving to the survivor for callers that rebind to the returned id: CLI REST always, web `/api` requests via the `x-gotchagent-follow-session-redirects: 1` opt-in (native clients omit it and get the plain 404). Sockets and job ownership use the strict lookup.
- Handoff-capable integrations use `local` (terminal) and `remote` (web-controlled) ownership modes. Codex instead supports concurrent clients without ownership switching; see [Codex shared sessions](../docs/guide/codex-shared-sessions.md).
- Ordinary wrappers export `GOTCHAGENT_SESSION_ID` after bootstrap. Shared Codex uses a per-root MCP bridge and `shell_environment_policy.set.GOTCHAGENT_SESSION_ID`; never put one root's ID into the shared app-server environment. Implementation: `src/codex/shared/root.ts`, `src/codex/shared/runtime.ts`.
- Gemini remains a historical wire flavor, not a launchable integration. Use the [supported-agent guide](../docs/guide/agents.md) for the launchable set.

## Storage

Data is stored in `~/.gotchagent/` (or `$GOTCHAGENT_HOME`):

- `settings.json` - User settings (machineId, token, onboarding flag). See `src/persistence.ts`.
- `runner.state.json` - Runner state (pid, port, version, heartbeat).
- `logs/` - Log files.

## Requirements

- Install and authenticate the agent you want to use. Claude CLI (`claude` on PATH) is required only for `gotchagent claude`.
- Cursor Agent CLI installed (`agent` on PATH) for `gotchagent cursor`. Install: `curl https://cursor.com/install -fsS | bash` (macOS/Linux), `irm 'https://cursor.com/install?win32=true' | iex` (Windows).
- Grok Build CLI installed (`grok` on PATH) for `gotchagent grok`. Authenticate with `grok login --device-auth` on headless runner machines, or set `XAI_API_KEY`.
- OpenCode CLI installed (`opencode` on PATH).
- Bun 1.4.4 for building from source.

## Build from source

From the repo root:

```bash
bun install --frozen-lockfile --ignore-scripts
bun run build:cli                 # Type-check the CLI; no executable output
bun run --cwd cli build:exe       # Host-platform executable in cli/dist-exe/<target>/
```

For an all-in-one binary that also embeds the web app:

```bash
bun run build:single-exe
```

## Large Codex thread recovery

Cold resumes and established internal subscriptions exclude inline turns; GotchAgent
reads history separately. The initial root subscription retains the existing
response behavior so empty native threads can initialize their history source.
This does not truncate the native rollout or reduce the context restored by Codex.

Set `GOTCHAGENT_CODEX_LAZY_HISTORY_IDS` in the Runner environment before starting the
Runner. Use `GOTCHAGENT_CODEX_LAZY_HISTORY_IDS=*` for all GOTCHAGENT-managed Codex sessions, or
a comma-separated list of native Codex thread IDs for selected sessions. An unset
or empty value keeps full replay. During recovery, selected paginated roots
replay only their newest turn. Selected legacy roots without pagination still
replay all of their own turns. Selected roots in either mode skip replaying
historical child transcripts to the Hub. External desktop bridges are unaffected.
Descendant discovery and subscriptions to loaded children are retained, including
after reconnect, so pending questions and live child events can still reach GotchAgent.

This option favors recovery latency over Hub history completeness. It does not
implement UI-driven pagination or asynchronous backfill. Older turns and child
traces missing from the Hub may remain missing after reconnect; messages with an
uncertain delivery state may need manual inspection if their acceptance evidence
is in an older turn. Native rollout files remain intact. Historical fork checks
still read complete history when the message-to-turn mapping is already known;
older messages without that mapping cannot be forked through the Hub. A single
turn can still be large, so this is a turn limit rather than a byte limit.

## Source structure

- `src/api/` - Hub communication (Socket.IO + REST).
- `src/claude/` - Claude Code integration.
- `src/codex/` - Codex mode integration.
- `src/cursor/` - Cursor Agent integration.
- `src/grok/` - Grok Build native TUI + ACP integration.
- `src/agent/` - Shared support for ACP-compatible agents.
- `src/opencode/` - OpenCode ACP + hook integration.
- `src/runner/` - Background service.
- `src/commands/` - CLI command handlers.
- `src/ui/` - User interface and diagnostics.
- `src/modules/` - Tool implementations (ripgrep, difftastic, git).

## Releasing

See [packaging](../CONTRIBUTING.md#packaging) for Linux x64 and arm64.
The npm package includes the Hub and Web UI and omits the optional tunnel binary.

## Related docs

- `../hub/README.md`
- `../web/README.md`
