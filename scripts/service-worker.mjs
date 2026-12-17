import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

const worker = await readFile('scripts/worker.js','utf8')
const files = (await readdir('dist',{recursive:true,withFileTypes:true}))
  .filter(f=>f.isFile() && f.name!=='sw.js')
  .map(f=>('/'+f.parentPath+'/'+f.name).replaceAll('\\','/').replace(/^\/dist\//,'/')).sort()
const version = createHash('sha256').update(worker)
// Cached HTML includes response headers. Refresh it after Caddy policy changes too.
version.update(await readFile(new URL('../Caddyfile', import.meta.url)))
for (const file of files) version.update(file).update(await readFile('dist'+file))
const config = 'const cacheName="material-'+version.digest('hex').slice(0,16)+'", assets='+JSON.stringify(files)+';\n'
await writeFile('dist/sw.js',config+worker)
