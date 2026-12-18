import { execSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'

// Only the two presentation services accept manual uploads from this repository.
const [target, option, ...extra] = process.argv.slice(2)
if (!['demo', 'landing'].includes(target) || extra.length || (option && option !== '--dry-run')) {
  throw Error('Nur demo oder landing und optional --dry-run sind erlaubt.')
}
const project = '8cd5cc54-9788-4cff-ac7b-232cd6a31076'
const service = 'material-' + target
const dir = '.cache/' + service
const files = await readdir(dir)
if (files.sort().join(',') !== 'Caddyfile,Dockerfile,site') {
  throw Error('Unerwartete Dateien im Upload-Ordner ' + dir)
}
const html = await readFile(dir + '/site/index.html', 'utf8')
if (!html.includes(`name="material-target" content="${target}"`)) {
  throw Error('Der Build passt nicht zum Railway-Service ' + service)
}
const command = `railway up ${dir} --path-as-root --no-gitignore --project ${project} --environment production --service ${service}`
console.log(command)
if (option !== '--dry-run') execSync(command, { stdio: 'inherit' })
