// Real production UI and PostgreSQL migrations, synthetic Auth and Edge transport.
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {PGlite} from '@electric-sql/pglite'
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist'
import {chromium} from 'playwright-core'
import {build,preview} from 'vite'

process.env.VITE_DEMO='false'
process.env.VITE_SUPABASE_URL='https://example.supabase.co'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY='sb_publishable_test_only'
const mode='live'
const outDir='.cache/organisation-browser'
await build({mode,logLevel:'error',build:{outDir:process.cwd()+'/'+outDir}})
const db=new PGlite({extensions:{btree_gist}})
const server=await preview({mode,build:{outDir:process.cwd()+'/'+outDir},preview:{host:'127.0.0.1',port:0}})
const origin='http://127.0.0.1:'+server.httpServer.address().port
let browser
try {
  await db.exec(`
    create role authenticated;
    create role service_role bypassrls;
    create role anon;
    create schema auth;
    create schema extensions;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql as $$
      select current_setting('request.jwt.claim.sub')::uuid
    $$;
  `)
  for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())
    await db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
  const user={id:crypto.randomUUID(),email:'dev@example.test',role:'authenticated'}
  await db.query('insert into auth.users values ($1,$2)',[user.id,user.email])
  await db.exec(`update profiles set role='admin',name='Test Developer',is_developer=true;
    select set_config('request.jwt.claim.sub','${user.id}',false);
    insert into devices(org,id,name,kind) select id,'CAM-001','Canon','camera' from organisations;`)
  const member=crypto.randomUUID()
  await db.query('insert into auth.users values ($1,$2)',[member,'member@example.test'])
  await db.query("update profiles set name='Robin Test' where id=$1",[member])
  await db.query("insert into memberships(org,user_id,role,state) select id,$1,'admin','active' from organisations",[member])
  browser=await chromium.launch({channel:'chrome'})
  const page=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:'block'})
  page.setDefaultTimeout(12000)
  await page.route('https://example.supabase.co/**',async route=>{
    const req=route.request()
    const path=new URL(req.url()).pathname
    const fields=req.postDataJSON()||{}
    if(path==='/auth/v1/token') return route.fulfill({json:{access_token:'test',refresh_token:'test',expires_in:3600,token_type:'bearer',user}})
    if(path==='/rest/v1/rpc/inventory'){
      const result=await db.query('select public.inventory($1) as data',[fields.selected??null])
      return route.fulfill({json:result.rows[0].data})
    }
    if(path==='/functions/v1/admin'){
      await db.query('select public.manage($1,$2)',[user.id,fields])
      return route.fulfill({json:{ok:true}})
    }
    return route.abort()
  })
  const click=name=>page.getByRole('button',{name}).first().click()
  await page.goto(origin)
  await page.getByLabel('E-Mail').fill(user.email)
  await page.getByLabel('Passwort').fill('test')
  await click('Anmelden')
  await click(/Admin/)
  await click('Organisationen verwalten')
  await click('Neue Organisation')
  await page.getByLabel('Neue Organisation').fill('Informatik')
  await click('Organisation erstellen')
  await page.getByText('Zurzeit sind keine Geräte verfügbar.').waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  const created=await db.query("select id from organisations where name='Informatik'")
  assert.equal(new URL(page.url()).searchParams.get('org'),created.rows[0].id)
  const profile=page.getByRole('button',{name:'Konto und Abmeldung'})
  const panel=page.getByRole('group',{name:'Kontomenü'})
  for(const width of [1280,375]){
    await page.setViewportSize({width,height:812})
    await profile.click()
    assert.equal(await panel.getByRole('button',{name:/Informatik/}).getAttribute('aria-current'),'true')
    const menu=await panel.boundingBox()
    const anchor=await profile.boundingBox()
    assert.ok(menu.y>=anchor.y+anchor.height && menu.y<anchor.y+anchor.height+20)
    assert.ok(menu.x>=0 && menu.x+menu.width<=width)
    assert.equal(await page.getByRole('dialog').count(),0)
    await page.screenshot({path:'.cache/kontomenue-'+width+'.png'})
    await page.keyboard.press('Escape')
    await panel.waitFor({state:'hidden'})
  }
  await click(/Admin/)
  await click('Gerät erfassen')
  await page.getByLabel('Geräte-ID').fill('CAM-001')
  await page.getByLabel('Gerätename').fill('Canon R6 · Informatik')
  await click('Speichern')
  const saved=page.getByRole('status').filter({hasText:'Gerät gespeichert'})
  await saved.waitFor()
  assert.equal(await page.getByRole('dialog').count(),0)
  const note=await saved.boundingBox()
  const nav=await page.getByRole('navigation').boundingBox()
  assert.ok(note.y+note.height<nav.y)
  await page.screenshot({path:'.cache/geraet-gespeichert.png'})
  await saved.waitFor({state:'hidden'})
  await click('QR-Code')
  const link=await page.locator('dialog a').getAttribute('href')
  assert.match(link,/org=.+&geraet=CAM-001/)
  await page.goto(origin)
  await page.getByText('Canon R6 · Informatik').waitFor()
  await profile.click()
  await panel.getByRole('button',{name:/Basislehrjahr Mediamatik/}).click()
  await page.getByText('Canon',{exact:true}).waitFor()
  await page.goto(link)
  await page.getByRole('heading',{name:'Canon R6 · Informatik'}).waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:'.cache/organisation-mobile.png'})
  await profile.click()
  await panel.getByRole('button',{name:'Organisationen verwalten'}).click()
  const orgCard=name=>page.getByRole('article',{name})
  await orgCard('Informatik').waitFor()
  for(const width of [375,1280]){
    await page.setViewportSize({width,height:812})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.screenshot({path:'.cache/organisationen-'+width+'.png'})
  }
  for(const [name,expired] of [['Nina',true],['Noah',false]]){
    const id=crypto.randomUUID()
    await db.query('insert into auth.users values ($1,$2)',[id,name.toLowerCase()+'@example.test'])
    await db.query('update profiles set name=$1 where id=$2',[name,id])
    await db.query(`insert into memberships(org,user_id,role,state,invitation_expires)
      select id,$1,'student','pending',now()+$2::interval from organisations where name='Basislehrjahr Mediamatik'`,
      [id,expired?'-1 hour':'1 hour'])
  }
  await orgCard('Basislehrjahr Mediamatik').getByRole('button',{name:'Mitglieder'}).click()
  await page.getByRole('heading',{name:'Benutzerkonten'}).waitFor()
  await page.setViewportSize({width:375,height:812})
  const sent=page.getByRole('region',{name:'Versendete Einladungen'})
  await sent.getByText(/Abgelaufen am/).waitFor()
  assert.equal(await page.getByText('Nina',{exact:true}).count(),1)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await sent.scrollIntoViewIfNeeded()
  await page.screenshot({path:'.cache/einladungen-mobile.png'})
  await click('Zurückziehen')
  await click('Bestätigen')
  await sent.getByText('Noah',{exact:true}).waitFor({state:'hidden'})
  await click('Erneut senden')
  await sent.getByText(/Gültig bis/).waitFor()
  await click('Zurückziehen')
  await click('Bestätigen')
  await sent.getByText('Keine ausstehenden Einladungen.').waitFor()
  const role=page.getByLabel('Rolle von Robin Test')
  await role.selectOption('office')
  await click('Abbrechen')
  assert.equal(await role.inputValue(),'admin')
  assert.equal(await page.getByRole('button',{name:'Speichern'}).count(),0)
  for(const value of ['office','student','admin']){
    await role.selectOption(value)
    await click('Speichern')
    await page.getByRole('button',{name:'Speichern'}).waitFor({state:'detached'})
    assert.equal(await role.inputValue(),value)
    assert.equal(await page.getByRole('dialog').count(),0)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    const result=await db.query('select role from memberships where user_id=$1',[member])
    assert.equal(result.rows[0].role,value)
  }
  await click('Organisationen verwalten')
  await orgCard('Informatik').getByRole('button',{name:'Wechseln'}).click()
  await page.getByText('Canon R6 · Informatik').waitFor()
  await profile.click()
  await panel.getByRole('button',{name:'Organisationen verwalten'}).click()
  await page.setViewportSize({width:375,height:812})
  const selected=created.rows[0].id
  const book=type=>db.query('select public.book($1)',[{type,org:selected,device:'CAM-001'}])
  await book('borrow')
  await page.reload()
  const locked=orgCard('Informatik')
  await locked.getByText(/Erst nach Rückgabe/).waitFor()
  assert.ok(await locked.getByRole('button',{name:'Organisation löschen'}).isDisabled())
  await book('return')
  await page.reload()
  const remove=async name=>{
    const card=orgCard(name)
    await card.getByRole('button',{name:'Organisation löschen'}).click()
    const input=page.getByLabel('Organisationsname zur Bestätigung')
    const confirm=page.getByRole('button',{name:'Endgültig löschen'})
    await input.fill('Falscher Name')
    assert.ok(await confirm.isDisabled())
    await click('Abbrechen')
    await card.getByRole('button',{name:'Organisation löschen'}).click()
    assert.equal(await input.inputValue(),'')
    assert.ok(await confirm.isDisabled())
    if(name==='Informatik'){
      const modal=page.getByRole('dialog')
      assert.match(await modal.innerText(),/Ausleihen inkl. Kontrollen\s*1/)
      assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth))
      await page.screenshot({path:'.cache/organisation-loeschen.png'})
    }
    await input.fill(name)
    assert.ok(await confirm.isEnabled())
    await confirm.click()
    await card.waitFor({state:'detached'})
  }
  await remove('Informatik')
  assert.equal((await db.query('select id from loans where org=$1',[selected])).rows.length,0)
  assert.notEqual(new URL(page.url()).searchParams.get('org'),created.rows[0].id)
  await orgCard('Basislehrjahr Mediamatik').getByText('Aktiv').waitFor()
  await remove('Basislehrjahr Mediamatik')
  await page.getByLabel('Neue Organisation').fill('Neustart')
  await click('Organisation erstellen')
  await page.getByText('Zurzeit sind keine Geräte verfügbar.').waitFor()
  await profile.click()
  await panel.getByRole('button',{name:/Neustart/}).waitFor()
  console.log('Mitglieder, bestätigte Löschung, automatischer Wechsel und Neuerstellung erfolgreich.')
  console.log('Organisation erstellt, gleiche Geräte-ID, Wechsel, gespeicherte Auswahl und QR-Link erfolgreich.')
} finally {
  await browser?.close()
  server.httpServer.close()
  await db.close()
}
