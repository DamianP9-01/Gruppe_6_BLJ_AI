import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'

const workerSource = await readFile('scripts/worker.js', 'utf8')
const origin = 'https://material.example'
const assets = ['/index.html', '/assets/app.js', '/devices/camera.webp']
const cacheName = 'material-current'

function startWorker(t) {
  const listeners = {}
  const clients = { claim: t.mock.fn() }
  const cache = {
    addAll: t.mock.fn(async () => {}),
    match: t.mock.fn(async () => undefined)
  }
  const caches = {
    open: t.mock.fn(async () => cache),
    keys: async () => ['material-old', 'other-app', cacheName, 'material-older'],
    delete: t.mock.fn(async () => true)
  }
  const fetch = t.mock.fn(async () => { throw new TypeError('offline') })
  runInNewContext(workerSource, {
    self: { clients, addEventListener: (name, fn) => { listeners[name] = fn } },
    URL, location: { origin }, assets, cacheName, caches, fetch
  })
  function lifecycle(name) {
    let pending
    listeners[name]({ waitUntil: promise => { pending = promise } })
    assert.equal(typeof pending?.then, 'function', name + ' muss waitUntil aufrufen')
    return pending
  }
  function dispatchFetch(path, mode = 'cors', method = 'GET') {
    const request = { url: new URL(path, origin).href, mode, method }
    let response
    listeners.fetch({ request, respondWith: promise => { response = promise } })
    return response
  }
  return { lifecycle, request: dispatchFetch, clients, cache, caches, fetch }
}

test('Installation speichert genau die statischen Dateien im aktuellen Cache', async t => {
  const { lifecycle, caches, cache } = startWorker(t)
  await lifecycle('install')
  assert.deepEqual(caches.open.mock.calls.map(call => call.arguments[0]), [cacheName])
  assert.deepEqual(cache.addAll.mock.calls.map(call => call.arguments[0]), [assets])
})

test('Fehlender Download lässt die Installation scheitern', async t => {
  const { lifecycle, cache } = startWorker(t)
  cache.addAll.mock.mockImplementation(async () => { throw new Error('Download abgebrochen') })
  await assert.rejects(lifecycle('install'), /Download abgebrochen/)
})

test('Aktivierung entfernt nur ältere Material-Caches und übernimmt offene Seiten', async t => {
  const { lifecycle, clients, caches } = startWorker(t)
  await lifecycle('activate')
  assert.deepEqual(caches.delete.mock.calls.map(call => call.arguments[0]), ['material-old', 'material-older'])
  assert.equal(clients.claim.mock.callCount(), 1)
})

test('Offline nutzen Navigationen die gecachte Startseite und Bilder ihren eigenen Pfad', async t => {
  const { request, cache, fetch } = startWorker(t)
  const html = new Response('Startseite')
  const image = new Response('Kamerabild')
  const entries = new Map([['/index.html', html], ['/devices/camera.webp', image]])
  cache.match.mock.mockImplementation(async path => entries.get(path))
  for (const path of ['/', '/?geraet=CAM-001', '/?seite=ausleihen']) {
    assert.equal(await request(path, 'navigate'), html)
  }
  assert.equal(await request('/devices/camera.webp?v=2'), image)
  assert.equal(fetch.mock.callCount(), 0)
})

test('Bei Cache-Lücken geht die vollständige Anfrage ans Netz, offline schlägt sie fehl', async t => {
  const { request, fetch } = startWorker(t)
  const response = new Response('Netzwerk')
  fetch.mock.mockImplementationOnce(async () => response)
  assert.equal(await request('/assets/app.js?v=3'), response)
  assert.equal(fetch.mock.calls[0].arguments[0].url, origin + '/assets/app.js?v=3')
  await assert.rejects(request('/assets/app.js'), /offline/)
})

test('API, Auth, fremde Quellen und Schreibzugriffe umgehen den Worker vollständig', t => {
  const { request, caches, fetch } = startWorker(t)
  for (const path of [
    '/rest/v1/rpc/inventory', '/rest/v1/rpc/book', '/auth/v1/token', '/functions/v1/admin',
    'https://other.example/assets/app.js', '/?geraet=CAM-001', '/sw.js'
  ]) {
    assert.equal(request(path), undefined, path)
  }
  assert.equal(request('/index.html', 'navigate', 'POST'), undefined)
  assert.equal(caches.open.mock.callCount(), 0)
  assert.equal(fetch.mock.callCount(), 0)
})

test('Build caches nested assets and deep links but never intercepts API requests',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'material-worker-'))
  try{
    await mkdir(join(cwd,'dist/assets'),{recursive:true})
    await mkdir(join(cwd,'scripts'))
    await writeFile(join(cwd,'dist/assets/app.js'),'')
    await writeFile(join(cwd,'dist/index.html'),'')
    await writeFile(join(cwd,'scripts/worker.js'),workerSource)
    execFileSync(process.execPath,[join(process.cwd(),'scripts/service-worker.mjs')],{cwd})
    const listeners={}
    const ctx={URL,location:{origin},self:{addEventListener:(name,fn)=>listeners[name]=fn},
      caches:{open:async()=>({match:async path=>path})}}
    runInNewContext(await readFile(join(cwd,'dist/sw.js'),'utf8'),ctx)
    const request=(url,method='GET',mode='navigate')=>{
      let response
      listeners.fetch({request:{url,method,mode},respondWith:p=>response=p})
      return response
    }
    assert.equal(await request(origin+'/?geraet=CAM-001'),'/index.html')
    assert.equal(await request(origin+'/assets/app.js','GET','cors'),'/assets/app.js')
    assert.equal(request(origin+'/','POST'),undefined)
    assert.equal(request('https://example.supabase.co/'),undefined)
    assert.equal(request(origin+'/auth/v1/token'),undefined)
  } finally {await rm(cwd,{recursive:true,force:true})}
})
