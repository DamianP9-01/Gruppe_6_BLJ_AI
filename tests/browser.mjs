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
  const success = async text=>{
    await page.getByRole('status').filter({hasText:text}).waitFor()
    assert.equal(await page.getByRole('dialog').count(),0)
  }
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
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 390, 360]) {
    await page.setViewportSize({ width, height: 844 })
    const rows = await page.locator('.row').evaluateAll(elements => elements.map(row =>
      Array.from(row.querySelectorAll('button'), button => button.getBoundingClientRect().toJSON())
    ))
    assert.ok(rows.length > 1)
    for (const [edit, qr, remove] of rows) {
      assert.equal(remove.right, rows[0][2].right)
      assert.ok(qr.left - edit.right >= 8 && remove.left - qr.right >= 8)
      assert.equal(edit.top + edit.height / 2, remove.top + remove.height / 2)
      assert.equal(qr.top + qr.height / 2, remove.top + remove.height / 2)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Gerät erfassen')
  const category = page.getByLabel('Kategorie')
  const categories = {camera:'Kamera',lens:'Objektiv',drone:'Drohne',laptop:'Laptop',mic:'Mikrofon',headphones:'Kopfhörer',tripod:'Stativ'}
  assert.deepEqual(await category.locator('option').allTextContents(),Object.values(categories))
  for(const [kind,name] of Object.entries(categories)){
    await category.selectOption(kind)
    const preview = page.getByAltText('Standardbild für '+name)
    await preview.evaluate(img=>img.decode())
    assert.equal(await preview.getAttribute('src'),kind==='tripod'?'/tripod.svg':'/devices/'+kind+'.webp')
  }
  await category.selectOption('tripod')
  await page.getByLabel('Geräte-ID').fill('TEST-001')
  await page.getByLabel('Gerätename').fill('Testgerät')
  await click('Speichern')
  await success('Gerät gespeichert')
  const saved = page.locator('.row').filter({hasText:'TEST-001'})
  await saved.locator('img[src="/tripod.svg"]').evaluate(img=>img.decode())
  await saved.getByText('Bearbeiten').click()
  assert.equal(await category.inputValue(),'tripod')
  await category.selectOption('drone')
  await click('Speichern')
  await success('Gerät gespeichert')
  await saved.locator('img[src="/devices/drone.webp"]').evaluate(img=>img.decode())
  console.log('Kategoriebilder, Speichern und Kategoriewechsel erfolgreich.')
  const dialog=page.getByRole('dialog')
  await saved.getByText('Löschen').click()
  await dialog.getByText('Testgerät').waitFor()
  await dialog.getByText('TEST-001').waitFor()
  await click('Abbrechen')
  await saved.getByText('Löschen').click()
  await click('Endgültig löschen')
  await success('Gerät gelöscht')
  assert.equal(await saved.count(),0)
  await page.locator('.row').filter({hasText:'LAP-002'}).getByText('Löschen').click()
  await dialog.getByText(/Gerät kann nicht gelöscht werden/).waitFor()
  assert.equal(await dialog.getByText('Endgültig löschen').count(),0)
  await dialog.getByRole('button',{name:'Bearbeiten'}).click()
  assert.equal(await page.getByLabel('Geräte-ID').inputValue(),'LAP-002')
  await dialog.getByRole('button',{name:'Schliessen'}).click()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('Gerätelöschung, Abbrechen und Schutz der Ausleihen erfolgreich.')
  await page.getByRole('button',{name:/Konten/}).click()
  const row = email=>page.locator('.row').filter({hasText:email})
  assert.equal(await page.getByText('Testkonto',{exact:true}).count(),0)
  assert.equal(await row('dev@demo.test').count(),0)
  assert.equal(await row('anika@demo.test').getByText('Löschen').count(),0)
  await click('Einladen')
  assert.equal(await page.locator('option[value=developer]').count(),0)
  await page.getByLabel('Vor- und Nachname').fill('Test Person')
  await page.getByLabel('E-Mail').fill('test@demo.test')
  await click('Demokonto anlegen')
  await success('Demokonto angelegt')
  const remove = row('test@demo.test').getByText('Löschen')
  await remove.click()
  await page.getByRole('dialog').getByText(/test@demo.test/).waitFor()
  assert.ok(await page.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth))
  await click('Abbrechen')
  await remove.click()
  await click('Endgültig löschen')
  await success('Konto gelöscht')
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
  assert.equal(await page.locator('dialog a').getAttribute('href'),origin+'/?org=demo&geraet=CAM-001')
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
    assert.equal(await page.getByText(/Sam Weber|dev@demo.test/).count(),0)
    // Exercise existing test roles without granting a Developer login.
    await page.evaluate(({role,label})=>{
      const key='material-demo-v1'
      const db=JSON.parse(localStorage.getItem(key))
      db.profiles.push({id:'test-'+role,name:label,email:role+'@demo.example.test',role,is_test:true,blocked:false})
      localStorage.setItem(key,JSON.stringify(db))
    },{role,label})
    if (admin) await switchTo('Anika Frei · Admin')
    let editor
    if (admin) {
      editor = await context.newPage()
      await editor.goto(origin+'/?seite=admin')
      await editor.locator('.row').filter({ hasText: 'CAM-001' }).getByText('Bearbeiten').click()
      await editor.getByLabel('Beschreibung').fill('Interne Angaben')
    }
    await switchTo(label)
    await page.locator('.test-banner').filter({hasText:label}).waitFor()
    assert.equal(await page.locator('nav').getByRole('button',{name:'Admin'}).isVisible(),admin)
    assert.equal(await page.locator('nav').getByText('Planen').isVisible(),reserve)
    if(admin){
      await editor.locator('.test-banner').filter({ hasText: 'Test-Admin' }).waitFor()
      assert.equal(await editor.getByRole('dialog').count(), 0)
      assert.equal(await editor.getByLabel('Beschreibung').count(), 0)
      await editor.close()
      await click('Admin')
      await page.getByRole('button',{name:/Konten/}).click()
      assert.equal(await page.getByText('Testkonto',{exact:true}).count(),0)
      assert.equal(await row('dev@demo.test').count(),0)
    }
  }
  console.log('Testanmeldung und Navigation für alle drei Rollen erfolgreich.')
  await switchTo('Max Keller · Lernende')
  await click('Scannen')
  await click('Jetzt ausleihen')
  assert.equal(page.url(),origin+'/?org=demo&geraet=CAM-001')
  await success('Ausleihe erfolgreich')
  await click('Ausleihen')
  await page.locator('.row').filter({hasText:'CAM-001'}).getByText('Zurückgeben').click()
  await click('Ja, zurückgeben')
  await success('Rückgabe erfolgreich')
  await page.goto(origin+'/?org=demo&geraet=CAM-001')
  await installCamera()
  await click('Jetzt ausleihen')
  await success('Ausleihe erfolgreich')
  await click('Scannen')
  await click('Zurückgeben')
  await click('Ja, zurückgeben')
  await success('Rückgabe erfolgreich')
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
