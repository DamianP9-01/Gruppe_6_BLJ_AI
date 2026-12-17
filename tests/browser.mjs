// Run against a local production build with VITE_DEMO=true and a locally installed Chrome.
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { once } from 'node:events'

const server = await preview({preview:{host:'127.0.0.1',port:4173,strictPort:true,open:false}})
let browser
try {
  browser = await chromium.launch({channel:'chrome'})
  const context = await browser.newContext({viewport:{width:390,height:844}})
  const page = await context.newPage()
  const origin = 'http://127.0.0.1:4173'
  page.setDefaultTimeout(10000)
  const click = text=>page.getByText(text,{exact:true}).filter({visible:true}).first().click()
  const switchTo = async name=>{
    await page.locator('.profile').click()
    await click(name)
  }
  await page.goto(origin)
  await page.getByText('Hallo, Max!').waitFor()
  assert.match(await page.locator('.profile').textContent(),/Demomodus/)
  await page.evaluate(async()=>{await navigator.serviceWorker.ready})
  await switchTo('Anika Frei · Admin')
  await click('Admin')
  await page.locator('.row').filter({hasText:'CAM-001'}).getByText('QR-Code').click()
  const label = page.locator('.label img')
  await label.waitFor()
  assert.equal(await page.locator('dialog a').getAttribute('href'),origin+'/?geraet=CAM-001')
  // A full navigation replaces the document and its simulated camera.
  const qr = await label.getAttribute('src')
  assert.ok(qr?.startsWith('data:image/'))
  const installCamera = () => page.evaluate(async src=>{
    const img = new Image()
    img.src=src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width=canvas.height=640
    const ctx=canvas.getContext('2d')
    navigator.mediaDevices.getUserMedia=async()=>{
      const stream=canvas.captureStream(12)
      const timer=setInterval(()=>{
        if(!stream.active) return clearInterval(timer)
        ctx.drawImage(img,0,0,640,640)
      },90)
      return stream
    }
  },qr)
  await installCamera()
  await page.locator('dialog .icon').click()
  await switchTo('Max Keller · Lernende')
  await click('Scannen')
  await click('Jetzt ausleihen')
  assert.equal(page.url(),origin+'/?geraet=CAM-001')
  await page.locator('dialog .primary').click()
  await page.locator('.row').filter({hasText:'CAM-001'}).getByText('Zurückgeben').click()
  await click('Ja, zurückgeben')
  await click('OK')
  await page.goto(origin+'/?geraet=CAM-001')
  await installCamera()
  await click('Jetzt ausleihen')
  await page.locator('dialog .icon').click()
  await click('Scannen')
  await click('Zurückgeben')
  await click('Ja, zurückgeben')
  await click('OK')
  await context.setOffline(true)
  await page.reload()
  await page.getByText(/Offline ·/).waitFor()
  assert.ok(await page.getByText('Jetzt ausleihen').isDisabled())
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('QR-Etikett, ZXing, beide Rückgaben und Offline-Start erfolgreich.')
} finally {
  await browser?.close()
  const closed=once(server.httpServer,'close')
  server.httpServer.close()
  server.httpServer.closeAllConnections()
  await closed
}
