import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode, command }) => {
  const presentation = mode === 'demo' || mode === 'landing'
  const env = presentation ? {} : loadEnv(mode, process.cwd())
  if (mode === 'live' && (env.VITE_DEMO !== 'false' || !env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY)) {
    throw Error('Produktivstart benötigt VITE_DEMO=false, VITE_SUPABASE_URL und VITE_SUPABASE_PUBLISHABLE_KEY.')
  }

  // Keep the existing env-based dev/build commands for local setups and CI.
  const fallback = command === 'serve' && !env.VITE_DEMO && !env.VITE_SUPABASE_URL && !env.VITE_SUPABASE_PUBLISHABLE_KEY
  const demo = mode === 'demo' || (!presentation && (env.VITE_DEMO === 'true' || fallback))
  const target = mode === 'landing' ? 'landing' : demo ? 'demo' : 'production'
  const outDir = presentation ? '.cache/material-' + target + '/site' : 'dist'
  const caddy = readFileSync(demo || target === 'landing' ? 'scripts/presentation.Caddyfile' : 'Caddyfile', 'utf8')
  const backend = demo || presentation ? '' : env.VITE_SUPABASE_URL?.replace(/\/$/, '')
  if (backend && (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(backend) ||
    (backend === 'https://stjuchszfovtijydqmqk.supabase.co' && (mode !== 'live' || command !== 'build')))) {
    throw Error('Für diesen Branch ist ein separates Supabase-Testprojekt erforderlich.')
  }
  const policy = caddy.replace('https://supabase.invalid', backend || '').match(/Content-Security-Policy "([^"]+)"/)?.[1]
  if (!policy) throw Error('Content-Security-Policy fehlt im Caddyfile')
  const headers = { 'Content-Security-Policy': policy, 'X-Frame-Options': 'DENY' }

  return {
    root: resolve('apps', target),
    publicDir: target === 'landing' ? 'public' : resolve('public'),
    plugins: target === 'landing' ? [] : [tailwindcss()],
    envDir: target === 'production' ? process.cwd() : false,
    define: demo ? { 'import.meta.env.VITE_DEMO': '"true"' } : {},
    build: { outDir: resolve(outDir), emptyOutDir: true },
    server: { headers },
    preview: { headers }
  }
})
