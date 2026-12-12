import { defineConfig, devices } from '@playwright/test'
import { resolve } from 'node:path'
import base from '../../playwright.config.mjs'

export default defineConfig({
    ...base,
    testMatch: '**/attachment-removal.spec.ts',
    retries: 0,
    timeout: 60_000,
    reporter: 'list',
    outputDir: resolve(import.meta.dirname, '../..', process.env.GOTCHAGENT_E2E_ARTIFACT_DIR ?? 'test-results/attachments'),
    use: { ...base.use, serviceWorkers: 'block', video: process.env.GOTCHAGENT_RECORD_E2E ? 'on' : 'retain-on-failure' },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
        { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
        { name: 'webkit', use: { ...devices['Desktop Safari'] } },
        { name: 'chromium-mobile', use: { ...devices['Pixel 5'] } },
        { name: 'webkit-mobile', use: { ...devices['iPhone 13'] } },
        ...(process.env.GOTCHAGENT_TEST_EDGE ? [{ name: 'edge', use: { channel: 'msedge' as const } }] : []),
    ],
})
