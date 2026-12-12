# Deployment

## Hub setup

The [npm installation](../../README.md) runs the Hub and a local Runner together. Initialize the project, sign in to Codex and start the service as the user who owns the workspace.

```bash
gotchagent init workspace /srv/projects/workspace
gotchagent login
gotchagent start
gotchagent status
```

For foreground operation use `gotchagent serve`. For systemd user services stop the manually launched process before installing the unit.

```bash
gotchagent stop
gotchagent service install
systemctl --user status gotchagent
journalctl --user -u gotchagent
```

Use `gotchagent service uninstall` to remove the unit. Service installation preserves `GOTCHAGENT_HOME`, `GOTCHAGENT_LISTEN_PORT` and `PATH`. Supply additional environment settings through the user service manager.

## Remote access

For a desktop browser, forward the default loopback port from the server.

```bash
ssh -N -L 3006:127.0.0.1:3006 user@server
```

Open `http://127.0.0.1:3006` locally. For Android or a remote browser, place an HTTPS reverse proxy in front of the Hub. Set `GOTCHAGENT_PUBLIC_URL` to the external origin, for example `https://hub.example.com`. A minimal Caddy site for a proxy on the same machine is shown below.

```text
hub.example.com {
    reverse_proxy 127.0.0.1:3006
}
```

Use a hostname you control. Keep WebSocket upgrades and unbuffered SSE enabled. Confirm the address is reachable from the phone before creating a pairing QR. Never publish tokens, pairing links or live QR codes.

## Runner setup

Additional machines use the same Hub URL and an access token for the intended [namespace](./namespace.md). Set `GOTCHAGENT_API_URL` and provide `CLI_API_TOKEN` privately on each Runner. For a new remote node, create its Codex profile and start the Runner.

```bash
gotchagent login --profile work
gotchagent runner start-sync --workspace-root /srv/projects
```

From the Hub, select the online machine and its profile when creating an Agent. The working directory must already exist inside the authorized workspace. A change to the allowed roots requires a Runner restart.

## Split hub and remote runner peer discovery

Peer tools operate within a namespace. Use the same Hub and namespace for related sessions. See [peer sessions](./peer-sessions.md).

## Disabling peer tools on a runner

Set `GOTCHAGENT_DISABLE_PEER_TOOLS=1` in the Runner environment and restart it to disable peer tools for its agents.

## Optional tunnel

The Linux npm package omits tunwg. Source builds with the tunnel binary can use `gotchagent hub --relay`. This contacts the configured tunnel provider, whose API domain defaults to `relay.hapi.run`. The Hub serves its own Web UI unless you explicitly set `GOTCHAGENT_WEB_URL` to the HTTPS origin of another trusted GotchAgent build. This setting affects the destination of login links. Native push uses a separate [configuration](./notifications.md).
