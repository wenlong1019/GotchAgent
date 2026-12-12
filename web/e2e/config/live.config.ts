import { defineConfig } from '@playwright/test'
import { desktopChrome } from './chromium'

/** Live hub session tests — no Vite; hits GOTCHAGENT_URL with GOTCHAGENT_LIVE=1. */
export default defineConfig({
    testDir: '..',
    testMatch: [
        'mermaid-lightbox-session.spec.ts',
        'session-list-filter-session.spec.ts',
        'latex-bracket-math-session.spec.ts',
        'codex-fork-while-running.spec.ts',
        'codex-list-completed-fork.spec.ts',
        'codex-archived-fork.spec.ts',
        'codex-session-list-fork.spec.ts',
        'late-codex-command-session.spec.ts',
        'image-preview-back-session.spec.ts',
    ],
    timeout: 120_000,
    expect: { timeout: 20_000 },
    fullyParallel: false,
    workers: 1,
    reporter: [['list']],
    use: {
        ...desktopChrome,
        viewport: { width: 1440, height: 1100 },
    },
})
