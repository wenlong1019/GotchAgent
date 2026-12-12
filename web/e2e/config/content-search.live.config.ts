import { defineConfig } from '@playwright/test'
import { desktopChrome } from './chromium'
import live from './live.config'

export default defineConfig({
    ...live,
    testMatch: 'session-content-search-jump.spec.ts',
    use: desktopChrome,
})
