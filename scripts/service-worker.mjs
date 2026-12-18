import { readdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, relative, sep } from 'node:path'

const outDir = process.argv[2] ?? 'dist'
const worker = await readFile('scripts/worker.js','utf8')
const files = (await readdir(outDir,{recursive:true,withFileTypes:true}))
  .filter(f=>f.isFile() && f.name!=='sw.js')
  .map(f=>'/'+relative(outDir,join(f.parentPath,f.name)).replaceAll(sep,'/')).sort()
const version = createHash('sha256').update(worker)
// Cached HTML includes response headers. Refresh it after Caddy policy changes too.
const headers = process.argv[3] === 'demo' ? './presentation.Caddyfile' : '../Caddyfile'
version.update(await readFile(new URL(headers, import.meta.url)))
for (const file of files) version.update(file).update(await readFile(join(outDir,file)))
const config = 'const cacheName="material-'+version.digest('hex').slice(0,16)+'", assets='+JSON.stringify(files)+';\n'
await writeFile(join(outDir,'sw.js'),config+worker)
