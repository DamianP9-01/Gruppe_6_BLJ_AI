import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

let server, browser, origin

before(async () => {
  // Use a separate build even if the local application points at Supabase.
  const outDir = resolve('.cache/e2e-dist')
  const config = {
    mode: 'demo',
    build: { outDir },
    logLevel: 'warn'
  }
  await build(config)
  execFileSync(process.execPath, ['scripts/service-worker.mjs', outDir, 'demo'])
  server = await preview({ ...config, preview: { host: '127.0.0.1', port: 0, open: false } })
  origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ channel: 'chrome' })
})

after(async () => {
  await browser?.close()
  await server?.close()
})

export function scenario(name, run) {
  test(name, async t => {
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 390, height: 844 },
      timezoneId: 'Europe/Zurich',
      locale: 'de-CH'
    })
    t.after(() => context.close())
    context.setDefaultTimeout(10000)
    const errors = []
    context.on('weberror', event => errors.push(event.error().message))
    context.on('console', message => {
      if (/content security policy/i.test(message.text())) errors.push(message.text())
    })
    const page = await context.newPage()
    const response = await page.goto('/')
    assert.equal(await response.headerValue('x-frame-options'), 'DENY')
    assert.ok(await response.headerValue('content-security-policy'))
    await page.getByText('Hallo, Max!').waitFor()
    assert.match(await page.locator('.profile').textContent(), /Demomodus/)

    const dialog = page.getByRole('dialog')
    const click = name => page.getByRole('button', { name, exact: true }).click()
    const success = async text => {
      await page.getByRole('status').filter({ hasText: text }).waitFor()
      assert.equal(await dialog.count(), 0)
    }
    const switchTo = async name => {
      await page.getByRole('button', { name: 'Konto und Abmeldung' }).click()
      const menu = page.getByRole('group', { name: 'Kontomenü' })
      await menu.getByRole('button', { name, exact: true }).click()
      await menu.waitFor({ state: 'hidden' })
    }
    const row = text => page.locator('.row').filter({ hasText: text })
    await run({ page, context, origin, dialog, click, switchTo, row, success })
    assert.deepEqual(errors, [])
  })
}
