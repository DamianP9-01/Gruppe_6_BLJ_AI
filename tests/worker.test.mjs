import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { runInNewContext } from 'node:vm'

test('Build caches nested assets and deep links but never intercepts API requests',async()=>{
  const cwd=await mkdtemp(join(tmpdir(),'material-worker-'))
  try{
    await mkdir(join(cwd,'dist/assets'),{recursive:true})
    await mkdir(join(cwd,'scripts'))
    await writeFile(join(cwd,'dist/assets/app.js'),'')
    await writeFile(join(cwd,'dist/index.html'),'')
    await writeFile(join(cwd,'scripts/worker.js'),await readFile('scripts/worker.js'))
    execFileSync(process.execPath,[join(process.cwd(),'scripts/service-worker.mjs')],{cwd})
    const listeners={}
    const origin='https://material.example'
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
