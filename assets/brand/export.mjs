// One vector mark for the PWA, Android launcher and notifications, and Apple assets.
// Run with the repo's Playwright installation after installing Chromium.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../..', import.meta.url)))
const teal = '#09695E'
const mark = [
    ['M48.4 20.6 A20 20 0 1 0 51.8 35 H38', 6, '#FFFFFF'],
    ['M24 26 L30 32 L24 38', 4.6, '#A4F3CE']
]
function vector(radius, mono = false, scale = 1) {
    const strokes = mark.map(([path, width, color]) =>
        `<path d="${path}" stroke="${mono ? '#000000' : color}" stroke-width="${width}"/>`).join('')
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
${radius === null ? '' : `  <rect width="64" height="64" rx="${radius}" fill="${teal}"/>\n`}  <g stroke-linecap="round" stroke-linejoin="round" transform="translate(32 32) scale(${scale}) translate(-32 -32)">${strokes}</g>
</svg>\n`
}
const icon = vector(15)
await writeFile('web/public/icon.svg', icon)
await writeFile('web/public/mask-icon.svg', vector(null, true))
await writeFile('ios/GotchAgent/AppIcon.icon/Assets/gotchagent-optical-mark.svg', vector(null))
const android = 'android/app/src/main/res'
for (const [name, size, viewport, offset] of [
    ['ic_launcher_foreground', 108, 108, 22],
    ['ic_launcher_monochrome', 108, 108, 22],
    ['ic_stat_gotchagent', 24, 56, -4]
]) {
    const paths = mark.map(([path, width, color]) =>
        `        <path android:strokeColor="${name === 'ic_launcher_foreground' ? color : '#FFFFFF'}" android:strokeWidth="${width}"
            android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="${path}" />`).join('\n')
    await writeFile(`${android}/drawable/${name}.xml`, `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="${size}dp" android:height="${size}dp"
    android:viewportWidth="${viewport}" android:viewportHeight="${viewport}">
    <group android:translateX="${offset}" android:translateY="${offset}">
${paths}
    </group>
</vector>
`)
}
const browser = await chromium.launch({ executablePath: process.env.GOTCHAGENT_CHROMIUM })
try {
    const page = await browser.newPage()
    async function render(file, svg, size) {
        const data = await page.evaluate(async ({ svg, size }) => {
            const image = new Image(size, size)
            image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = canvas.height = size
            const ctx = canvas.getContext('2d', { alpha: size !== 1024 })
            ctx.drawImage(image, 0, 0, size, size)
            return canvas.toDataURL().split(',')[1]
        }, { svg, size })
        const png = Buffer.from(data, 'base64')
        await writeFile(file, png)
        return png
    }
    for (const size of [16, 24, 32, 48, 64, 192, 512]) {
        const png = await render(`web/public/pwa-${size}x${size}.png`, icon, size)
        if (size === 48) {
            const header = Buffer.from([0,0,1,0,1,0,48,48,0,0,1,0,32,0,0,0,0,0,22,0,0,0])
            header.writeUInt32LE(png.length, 14)
            await writeFile('web/public/favicon.ico', Buffer.concat([header, png]))
        }
        if (size >= 192) await render(`web/public/pwa-maskable-${size}x${size}.png`, vector(0, false, .9), size)
    }
    await render('web/public/apple-touch-icon-180x180.png', vector(0), 180)
    await render('ios/GotchAgent/Assets.xcassets/AppIcon.appiconset/AppIcon.png', vector(0), 1024)
} finally {
    await browser.close()
}
