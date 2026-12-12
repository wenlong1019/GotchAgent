# Native apps

## Install

The [Android APK](https://github.com/wenlong1019/GotchAgent/releases/latest) supports Android 8.0 and newer. See [Android development](../../android/README.md) for build and signing instructions. The [iOS and Mac Catalyst client](../../ios/README.md) is available as source.

## Pair with your hub

1. Start the Hub and Runner using [the setup guide](../../README.md).
2. Configure an HTTPS origin reachable from the phone. Proxy REST, SSE and WebSocket traffic to the Hub. Set `GOTCHAGENT_PUBLIC_URL` to the external origin.
3. Scan the pairing QR in the Web settings, or enter the Hub origin and the token shown by `gotchagent token`. Treat the QR code, token and `gotchagent://bind` link as credentials.

The Android client uses the Hub token for normal setup. Native passkeys require domain association with the signed application.

## Sessions and everyday use

Android shows online nodes and agents above the session list. Owners can add, rename and remove agents. Only the target Runner can authorize a workspace directory or provision a Codex profile. Open an agent card to follow its terminal, or select a conversation in the session list to read that session independently. The chat includes approvals, tool output, history, files and a terminal.

## Multiple hubs and sign-out

Switch Hub profiles in settings. Check the address and node name before sending a message. Signing out clears the local connection. The Hub retains its session history.

## Notifications

The distributed APK uses live updates in the foreground. Background push requires a build configured for your Firebase project and a matching Hub transport. See [notifications](./notifications.md) and [privacy](../privacy.md).

## Troubleshooting

- Check that the phone can reach the HTTPS origin and trusts the certificate.
- If an agent is unavailable, check `gotchagent status` on its server and refresh the node list.
- If pairing reports a protocol mismatch, use matching versions of the Hub and app.
