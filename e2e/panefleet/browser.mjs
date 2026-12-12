import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const { url, token, sessionId } = JSON.parse(readFileSync(0, 'utf8'))
const browser = await chromium.launch({ executablePath: process.env.PANEFLEET_CHROMIUM, args: ['--no-sandbox'] })
try {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: 'block' })
    // Exercise the self-hosted UI without loading external services.
    await context.route('**/*', route => new URL(route.request().url()).origin === url ? route.continue() : route.abort())
    const page = await context.newPage()
    page.setDefaultTimeout(30_000)
    await page.goto(url + '/#token=' + encodeURIComponent(token))
    await page.getByRole('button', { name: /workspace.*workspace:0\.0/i }).click()
    await page.waitForURL(u => u.pathname === '/sessions/' + sessionId && u.searchParams.get('fleet') === 'workspace')
    const composer = page.locator('[data-testid="rich-composer-input"]:visible, textarea:visible').last()
    await composer.fill('FROM_BROWSER')
    await composer.press('Enter')
    await page.getByText('FROM_BROWSER', { exact: true }).last().waitFor()
    await page.getByText('ACK_WEB', { exact: true }).last().waitFor()
    await composer.fill('/new')
    await composer.press('Enter')
    await page.waitForURL(u => u.pathname.startsWith('/sessions/') && u.pathname !== '/sessions/' + sessionId && u.searchParams.get('fleet') === 'workspace')
    await composer.fill('/resume ' + sessionId)
    await composer.press('Enter')
    await page.waitForURL(u => u.pathname === '/sessions/' + sessionId && u.searchParams.get('fleet') === 'workspace')
    console.log('browser Agent click, composer, /new and /resume passed')
} finally { await browser.close() }
