import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

test('Präsentationsupload bindet Ordner, Build und Dienst an dasselbe Ziel', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'material-deploy-'))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const run = target => spawnSync(process.execPath, [resolve('scripts/deploy.mjs'), target, '--dry-run'], {
    cwd, encoding: 'utf8', env: { PATH: '' }
  })
  assert.match(run('production').stderr, /Nur demo oder landing/)
  for (const target of ['demo', 'landing']) {
    const dir = join(cwd, '.cache', 'material-' + target)
    await mkdir(join(dir, 'site'), { recursive: true })
    await writeFile(join(dir, 'Dockerfile'), '')
    await writeFile(join(dir, 'Caddyfile'), '')
    const html = join(dir, 'site/index.html')
    await writeFile(html, '<meta name="material-target" content="production">')
    assert.match(run(target).stderr, /Build passt nicht/)
    await writeFile(html, `<meta name="material-target" content="${target}">`)
    const result = run(target)
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.stdout.startsWith(`railway up .cache/material-${target} --path-as-root `))
    assert.ok(result.stdout.trim().endsWith(`--environment production --service material-${target}`))
    await writeFile(join(dir, '.env.local'), '')
    assert.match(run(target).stderr, /Unerwartete Dateien/)
  }
})
