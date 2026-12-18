import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { build } from 'vite'

const target = process.argv[2]
if (!['demo', 'landing'].includes(target)) throw Error('Ziel demo oder landing angeben')
const demo = target === 'demo'
const dir = '.cache/material-' + target
const outDir = dir + '/site'
await mkdir(dir, { recursive: true })
await build({
  root: demo ? '.' : 'landing',
  envDir: false,
  define: {
    'import.meta.env.VITE_DEMO': '"true"',
    'import.meta.env.VITE_SUPABASE_URL': '""',
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""'
  },
  build: { outDir: demo ? outDir : '../' + outDir, emptyOutDir: true, sourcemap: false }
})
if (demo) execFileSync(process.execPath, ['scripts/service-worker.mjs', outDir])
await copyFile('landing/Caddyfile', dir + '/Caddyfile')
await writeFile(dir + '/Dockerfile', 'FROM caddy:2-alpine\nCOPY Caddyfile /etc/caddy/Caddyfile\nCOPY site /srv\n')
