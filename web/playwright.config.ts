import { defineConfig } from '@playwright/test'
import { desktopChrome } from './e2e/config/chromium'

export default defineConfig({
    testDir: './e2e',
    timeout: 45_000,
    expect: { timeout: 15_000 },
    fullyParallel: false,
    workers: 1,
    reporter: [['list']],
    use: {
        ...desktopChrome,
        baseURL: 'http://127.0.0.1:5173',
        viewport: { width: 1440, height: 900 },
    },
    webServer: {
        command: 'npm run dev',
        url: 'http://127.0.0.1:5173',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe',
    },
})
