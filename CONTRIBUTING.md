# Contributing to GotchAgent

Start from the [setup guide](README.md). Explain the user-visible change, include reproduction steps for bugs and attach screenshots for interface changes. Use test data and redact tokens, pairing codes, paths and private messages.

## Development

Use Bun 1.4.4 and Node.js 22.16 or later. From the repository root, run the following commands.

```bash
bun install --frozen-lockfile --ignore-scripts
bun run dev
```

Use `./gotchagent build` and `./gotchagent start` to try the integrated service after initializing a workspace. Keep new work focused and include regression tests where appropriate.

## Verification

- Run the affected package tests. For cross-package changes run `bun typecheck` and `bun run test`.
- Regenerate shared client samples with `bun run gen:fixtures` after changing inputs. Review generated changes with the corresponding web and native tests.
- For Agent lifecycle changes, run `bun run test:gotchagent --recovery --browser`. See [Android](android/README.md) and [iOS](ios/README.md) for platform checks.
- Check Markdown links and examples directly in the repository.

## Packaging

`bun run pack:gotchagent:all` produces the Linux x64 and arm64 npm archive in `dist/npm/`. Install that archive into a clean prefix and test the installed command before publishing. The release tag format is `gotchagent-vX.Y.Z`. The [release workflow](.github/workflows/release.yml) verifies the tag and tarball. It publishes only when npm trusted publishing is configured and the repository variable `NPM_TRUSTED_PUBLISHING` is `true`.
