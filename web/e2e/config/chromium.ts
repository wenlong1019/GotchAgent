import { devices } from '@playwright/test'

const executablePath = process.env.PLAYWRIGHT_CHROME_PATH

export const desktopChrome = {
    ...devices['Desktop Chrome'],
    ...(executablePath && {
        launchOptions: {
            executablePath,
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
        },
    }),
}
