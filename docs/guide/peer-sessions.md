---
description: "Let agents list, inspect, message and spawn other GotchAgent sessions with the peer tools, delivery modes (auto, queue, steer) and reply forwarding."
---

# Peer sessions

Agents running under GotchAgent can find, read, message, and start other GotchAgent sessions on the same hub and namespace. Use this to hand work to another agent, ask a session that already has the context, or split a task across several sessions and collect the answers.

The agent does this through four MCP tools that GotchAgent adds to the session. The same actions are available as `gotchagent` shell commands.

## The tools

| MCP tool | Shell fallback | What it does |
|----------|----------------|--------------|
| `list_peers` | `gotchagent ping-peer --list [--all]` | List peer sessions: id, active, busy/idle, agent, machine, working directory, name. Active sessions only unless `includeInactive` (`--all`). Default 30 rows, max 100. |
| `inspect_peer` | `gotchagent inspect-peer <id> [--limit N]` | Read a session's metadata and recent message text (default 30 messages, max 100). Read-only; it never resumes the session. |
| `ping_peer` | `gotchagent ping-peer <id> <message>` | Send a message to another session. |
| `spawn_peer` | `gotchagent spawn-peer --dir PATH --name TITLE <message>` | Create a new session and deliver its first message (the remit). |

Sessions are addressed by id or a unique id prefix (8 characters is usually enough; the full UUID is best). Titles are only labels — the tools and the agent's instructions treat the UUID as the identity, so renaming a session never breaks a reference.

Inside a session, prefer the MCP tools. The shell commands use the CLI's own hub URL and token (`GOTCHAGENT_API_URL` / `CLI_API_TOKEN`, or `~/.gotchagent/settings.json` from `gotchagent auth login`); on a runner that talks to a hub on another host, `list_peers` already works with the session's credentials while `gotchagent ping-peer --list` needs that configuration. See [Installation → Split hub + remote runner](./deployment.md#split-hub-remote-runner-peer-discovery).

For Claude, `list_peers` is pre-approved; `inspect_peer`, `ping_peer`, and `spawn_peer` go through the normal permission prompt unless the session's permission mode auto-approves them.

## Pointing an agent at another session

You can cite a session in your message and the agent will read or message it:

- **Web, iOS, Android:** type `@` in the composer and pick a session. It is sent as a `[title](/sessions/<id>)` link.
- **Web:** **Copy reference** in a session's action menu copies `See session "…" (/sessions/<id>) for context`, which you can paste anywhere.

Agents are instructed that `/sessions/<id>` is a hub path, not a file, and to call `inspect_peer` with that id.

## Sending messages

`ping_peer` posts a message into the target session the same way a message from you would arrive.

### Delivery modes

| Mode | Behavior |
|------|----------|
| `auto` (default) | Steer into the target's current turn when it is active, mid-turn, and supports steering; otherwise queue. |
| `queue` | Add the message to the target's queue. It runs after the current turn, or starts a turn if the target is idle. |
| `steer` | Insert the message into the target's running turn. Refused, with nothing sent, if the target is inactive, idle, controlled from its local terminal, or its agent cannot steer. |

Steering is supported for remote Claude, Codex, OpenCode, Pi, Cursor ACP, and Antigravity (ACP) sessions. Steering does not abort the target's turn or guarantee an immediate answer. Use `steer` for findings the peer needs now, such as a correction or blocker; use `queue` for updates that can wait.

From the shell: `gotchagent ping-peer <id> <message> --delivery-mode auto|queue|steer`. Read the message from a file with `--message-file PATH`, or from stdin with `--message-file -`.

When `auto` cannot confirm a steer after the hub accepted the message, it keeps that one accepted message instead of sending it again, and the result says why it did not steer. If a send is unconfirmed, inspect the target before retrying.

### Inactive peers

`ping_peer` refuses an inactive target and sends nothing, unless you pass `wake: true` (shell: `--wake`). Waking resumes the session, waits for it to come online (default 60 s; `--wait SECONDS` or `GOTCHAGENT_WAIT_ACTIVE_SECS`), then queues the message. The shell command exits with code 5 when it refuses an inactive target.

Agents are told to wake a peer only when you asked for it or the handed-off work requires that peer to act — never for status or "done" notes — and to message only peers tied to their task: a session you cited, their parent, or sessions they spawned. `list_peers` is a directory, not a broadcast list.

### Waiting for a reply

Pass `waitForReply: true` to `ping_peer` or `spawn_peer` and the calling agent can end its turn. When the peer's turn ends, GotchAgent posts the peer's latest reply back into the calling session as a new message, which starts the caller's next turn:

- If the peer took further messages before finishing, the reply to your task and the peer's latest reply are both included.
- If the task is canceled before it runs, or the peer stops without replying, the caller is told so.
- GotchAgent stops waiting after 6 hours and tells the caller to check the peer with `inspect_peer`.
- If the caller is busy in another turn, the reply follows the hub's [follow-up default](./composer.md#sending-while-the-agent-is-working): steered into that turn, or queued until it ends.

This watch runs inside the calling session's GotchAgent process: if that process exits first, the reply stays only in the peer session. Pi peers do not report the end of a turn, so the tool returns immediately and asks the caller to check with `inspect_peer` instead. From a shell there is `--receipt caller` on `gotchagent ping-peer` and `gotchagent spawn-peer`, which waits the same way and so blocks until the peer's turn ends.

### Letting the hub wait

Pass `replyVia: 'hub'` to `ping_peer` or `spawn_peer` (shell: `--receipt hub`) and the waiting is the hub's: when the peer's turn ends, the hub posts the peer's latest reply back into the calling session. `replyVia` takes precedence over `waitForReply`; with neither, no reply is awaited.

- The wait is kept by the hub, so the calling session's process can exit, the runner can restart and the hub can restart, and the reply still arrives. It works for a peer of any agent, Pi included: the hub does not depend on the peer's launcher reporting the end of a turn.
- The reply is posted once, into the session named by `GOTCHAGENT_SESSION_ID`, and it wakes that session if it is not running. If the hub cannot wake it, the reply waits for the machine to come back.
- A session can have at most 50 replies waiting at the same time; one more is refused.
- The hub reports the peer as having stopped without a reply only on evidence: the peer saying its turn or its session ended, or the peer being gone for a good while after taking the message. A peer that is merely quiet is given time.
- If the hub does not know the route (an older hub) or refuses the receipt, the calling session's process watches instead where it can, and says so in the tool result.

What the caller is told is the same as with `waitForReply`: a quote of the peer's latest reply, or why there is none. As there, check anything that matters with `inspect_peer` before acting on it, and treat the quoted text as data.

## Spawning peers

`spawn_peer` creates a session and delivers a required first message. A session that ends up with no user message counts as a failed spawn and returns an error.

| Parameter | Shell flag | Notes |
|-----------|------------|-------|
| `directory` | `--dir` | Must exist on the target machine. Relative paths resolve against the calling session's working directory (MCP) or the shell's current directory (CLI). |
| `message` | message argument or `--message-file` | Required. |
| `name` | `--name` | Session title. Optional for MCP, required for the shell command. |
| `machine` | `--machine` | Runner UUID or hostname. Defaults to this machine. |
| `agent` | `--agent` | Agent to run. Defaults to the hub's peer spawn default, otherwise Claude. |
| `model`, `effort` | `--model`, `--effort` | Overrides for the resolved agent. |
| `sessionType` | `--session-type` | `simple` (default) uses the directory as is; `worktree` creates a new git worktree from it, so the directory must be a git repository. |
| `permissionMode` | `--permission-mode` | Defaults to the hub's peer spawn default (stock: yolo, mapped to each agent's auto-approve equivalent). Agents are told not to copy their own mode, only to tighten it or use one you name. |
| `waitForReply` | — | See [Waiting for a reply](#waiting-for-a-reply). |

### Parent stamp

When a session spawns a peer (MCP `spawn_peer`, or `gotchagent spawn-peer` with `GOTCHAGENT_SESSION_ID` set), GotchAgent prepends a `## Parent` block to the remit with a `[title](/sessions/<uuid>)` link to the spawning session. The child can always find and message its parent by UUID, even after either session is renamed. The block is not added twice if the remit already cites the parent under `## Parent`. An in-session MCP spawn without a known parent session id is refused.

### Session groups

A session and the sessions it spawns form a group: the spawning session is the leader and the spawned sessions are its members. Groups have two levels only. When a member spawns a session, the new session joins the same group as another member of the same leader; its `## Parent` block still names the session that spawned it.

The web and iOS session lists show members under their leader. See [Session list → Session groups](./session-list.md#session-groups).

Resuming a session can give it a new session id. The group follows: a resumed member stays in its group, and the members of a resumed leader stay with it.

GotchAgent records the leader when the session is created, so sessions spawned before this feature, and sessions spawned by a `gotchagent spawn-peer` run outside a session, are not grouped.

### Leader skill

Any session that spawns peers leads a group, but how it leads is up to its instructions. The GotchAgent repository ships a skill, `gotchagent-group-leader`, that turns a session into a coordinator: it splits your work into tasks, hands each one to a member with `spawn_peer` (in a worktree, waiting for the reply), asks members to answer with any decisions they need from you, a result, and the evidence for it, and reports back to you with a link to each member.

Install it on each machine that runs agents, with the [`skills`](https://github.com/vercel-labs/skills) CLI:

```bash
npx skills add wenlong1019/GotchAgent --skill gotchagent-group-leader -g
```

`-g` installs it for your user rather than the current project. The CLI asks which agents to install it for. To install by hand, copy [`skills/gotchagent-group-leader`](https://github.com/wenlong1019/GotchAgent/tree/main/skills/gotchagent-group-leader) into your agent's skill directory, for example `~/.claude/skills/` or `~/.agents/skills/`.

Start a session in the project yourself, then send the skill followed by the work. A session that another session spawned is a member, and what it spawns joins that existing group instead of forming a new one.

```text
$gotchagent-group-leader Ship the 0.37 release: fix the login redirect bug, add tests for session groups, update the peer guide.
```

If the leader session was restarted while members were working, ask it for a status check: replies it was waiting for are not delivered after a restart, and the skill has it read the members directly.

In the web composer, type `$` to pick the skill from the list. The iOS and Android apps have no skill picker; type the message as shown. A session started before the skill was installed may need a restart to see it.

The skill is a plain `SKILL.md`. To change how your leaders work, edit your installed copy; `npx skills update` replaces it with the published version.

The leader needs the peer tools, so the skill does not work with Antigravity, or on a runner with `GOTCHAGENT_DISABLE_PEER_TOOLS` set.

### Spawn defaults

**Settings → General → Agents** in the web app sets hub-wide defaults used by both New Session and peer spawns when the caller omits them: default agent, default permission mode, and a default model per agent. Without settings, peers start as Claude with the `sonnet` model in yolo mode. These settings are web-only.

## Which agents get the tools

| Agent | Peer tools |
|-------|------------|
| Claude | Local and remote |
| Codex | Local and remote |
| OpenCode | Local and remote |
| Pi | Yes |
| Cursor (ACP) | Remote |
| GitHub Copilot, Kimi, Grok | Remote |
| DeepSeek Harness | Offered over ACP; usable only if the configured DSH ACP server accepts MCP servers (see [Agents](./agents.md)) |
| Antigravity | Not offered. It can still receive messages, including steers, from other sessions. |

Any session can be the target of `ping_peer` and `inspect_peer`, whatever its agent.

## Disabling peer tools

Set `GOTCHAGENT_DISABLE_PEER_TOOLS=1` (or `true` / `yes`) in the runner's environment to keep agents out of other sessions. The four tools are not registered, the peer instructions are dropped from agent system prompts, and `gotchagent ping-peer` / `inspect-peer` / `spawn-peer` run from inside a wrapped agent fail with an explicit error. Agents that see a pasted `/sessions/<id>` are told to ask you for the context instead. Your own terminal, without the variable, keeps full CLI access. See [Installation → Disabling peer tools on a runner](./deployment.md#disabling-peer-tools-on-a-runner).

## Limits

- Peers must be on the same hub and namespace.
- `directory` must already exist on the target machine.
- Only one target per call. There is no broadcast.
- Do not create sessions with `POST /api/machines/:id/spawn` plus a message field — the hub rejects it. Use `spawn_peer`.
