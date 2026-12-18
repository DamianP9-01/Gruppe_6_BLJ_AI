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
  const violations = []
  page.on('console', message=>{
    if (/content security policy/i.test(message.text())) violations.push(message.text())
  })
  const response = await page.goto(origin)
  assert.equal(await response.headerValue('x-frame-options'),'DENY')
  assert.ok(await response.headerValue('content-security-policy'))
  await page.getByText('Hallo, Max!').waitFor()
  assert.match(await page.locator('.profile').textContent(),/Demomodus/)
  await page.evaluate(async()=>{await navigator.serviceWorker.ready})
  await switchTo('Anika Frei · Admin')
  await click('Admin')
  await click('Gerät erfassen')
  const category = page.getByLabel('Kategorie')
  const categories = {camera:'Kamera',lens:'Objektiv',drone:'Drohne',laptop:'Laptop',mic:'Mikrofon',headphones:'Kopfhörer'}
  assert.deepEqual(await category.locator('option').allTextContents(),Object.values(categories))
  for(const [kind,name] of Object.entries(categories)){
    await category.selectOption(kind)
    const preview = page.getByAltText('Standardbild für '+name)
    await preview.evaluate(img=>img.decode())
    assert.equal(await preview.getAttribute('src'),'/devices/'+kind+'.webp')
  }
  await page.getByLabel('Geräte-ID').fill('TEST-001')
  await page.getByLabel('Gerätename').fill('Testgerät')
  await click('Speichern')
  await click('OK')
  const saved = page.locator('.row').filter({hasText:'TEST-001'})
  await saved.locator('img[src="/devices/headphones.webp"]').evaluate(img=>img.decode())
  await saved.getByText('Bearbeiten').click()
  assert.equal(await category.inputValue(),'headphones')
  await category.selectOption('drone')
  await click('Speichern')
  await click('OK')
  await saved.locator('img[src="/devices/drone.webp"]').evaluate(img=>img.decode())
  console.log('Kategoriebilder, Speichern und Kategoriewechsel erfolgreich.')
  await page.getByRole('button',{name:/Konten/}).click()
  const row = email=>page.locator('.row').filter({hasText:email})
  assert.equal(await page.getByText('Testkonto',{exact:true}).count(),0)
  assert.equal(await row('dev@demo.test').getByRole('button').count(),0)
  assert.equal(await row('anika@demo.test').getByText('Löschen').count(),0)
  await click('Einladen')
  assert.equal(await page.locator('option[value=developer]').count(),0)
  await page.getByLabel('Vor- und Nachname').fill('Test Person')
  await page.getByLabel('E-Mail').fill('test@demo.test')
  await click('Demokonto anlegen')
  await click('OK')
  const remove = row('test@demo.test').getByText('Löschen')
  await remove.click()
  await page.getByRole('dialog').getByText(/test@demo.test/).waitFor()
  assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth))
  await click('Abbrechen')
  await remove.click()
  await click('Endgültig löschen')
  await page.getByText('Konto gelöscht').waitFor()
  await click('OK')
  assert.equal(await row('test@demo.test').count(),0)
  await row('max@demo.test').getByText('Löschen').click()
  await click('Endgültig löschen')
  await page.getByRole('alert').filter({hasText:/sperren/}).waitFor()
  await click('Verstanden')
  await page.getByRole('button',{name:/Bestand/}).click()
  console.log('Kontolöschung, Abbrechen und Schutz der Ausleihen erfolgreich.')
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
  for(const [role,label,reserve,admin] of [
    ['student','Test-Lernende',false,false],
    ['office','Test-Geschäftsstelle',true,false],
    ['admin','Test-Admin',true,true]
  ]){
    await switchTo('Sam Weber · Developer')
    await click('Admin')
    await page.getByRole('button',{name:/Konten/}).click()
    await click('Testkonto')
    await page.getByLabel('Testrolle').selectOption(role)
    await click('Testkonto erstellen')
    await page.getByText('Testkonto erstellt').waitFor()
    assert.match(await page.getByLabel('E-Mail').inputValue(),/@demo\.example\.test$/)
    assert.ok(await page.getByLabel('Passwort').inputValue())
    assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth))
    await click('Als Testkonto anmelden')
    await page.locator('.test-banner').filter({hasText:label}).waitFor()
    assert.equal(await page.locator('nav').getByRole('button',{name:'Admin'}).isVisible(),admin)
    assert.equal(await page.locator('nav').getByText('Planen').isVisible(),reserve)
    if(admin){
      await click('Admin')
      await page.getByRole('button',{name:/Konten/}).click()
      assert.equal(await page.getByText('Testkonto',{exact:true}).count(),0)
      assert.equal(await row('dev@demo.test').count(),0)
    }
  }
  console.log('Developer, direkte Testanmeldung und Navigation für alle drei Rollen erfolgreich.')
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
  assert.deepEqual(violations,[])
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
