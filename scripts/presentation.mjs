import { execFileSync } from 'node:child_process'
import { copyFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

const target = process.argv[2]
if (!['demo', 'landing'].includes(target)) throw Error('Ziel demo oder landing angeben')
const dir = '.cache/material-' + target
await build({ mode: target })
if (target === 'demo') execFileSync(process.execPath, ['scripts/service-worker.mjs', dir + '/site', 'demo'])
await copyFile('scripts/presentation.Caddyfile', dir + '/Caddyfile')
await writeFile(dir + '/Dockerfile', 'FROM caddy:2-alpine\nCOPY Caddyfile /etc/caddy/Caddyfile\nCOPY site /srv\n')
