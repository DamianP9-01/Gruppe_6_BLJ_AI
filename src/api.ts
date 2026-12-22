import type { Action, Credentials, Profile, Snapshot } from './model'
import { demoLoad, demoLogin, demoLogout, demoWrite, testLoad, who } from './demo'

const env = import.meta.env
export const demo = env.VITE_DEMO === 'true' ||
  (!env.VITE_DEMO && !env.VITE_SUPABASE_URL && !env.VITE_SUPABASE_PUBLISHABLE_KEY && !env.PROD)

async function connect(invitation = false) {
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY)
    throw Error('Supabase ist nicht eingerichtet. Bitte die Konfiguration prüfen.')
  if (new URL(env.VITE_SUPABASE_URL).hostname === 'stjuchszfovtijydqmqk.supabase.co' &&
      (!env.PROD || env.MODE !== 'live' || globalThis.location?.origin !== 'https://gruppe6bljai-production.up.railway.app'))
    throw Error('Dieser Branch benötigt ein separates Supabase-Projekt.')
  const {createClient} = await import('@supabase/supabase-js')
  return createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY,{
    auth: {
      detectSessionInUrl:false,
      ...(invitation && {persistSession:false,autoRefreshToken:false,storageKey:'material-invitation'})
    }
  })
}
let connection: ReturnType<typeof connect> | undefined
function client() { return connection ??= connect() }

export async function load(): Promise<Snapshot | null> {
  if (demo) return who() ? demoLoad() : null
  const sb = await client()
  const {data,error} = await sb.auth.getSession()
  if (error) throw Error('Sitzung abgelaufen. Bitte erneut anmelden.')
  if (!data.session) return null
  const preference = 'material-org-'+data.session.user.id
  const fromUrl = new URLSearchParams(globalThis.location?.search).get('org')
  let saved:string|null=null
  try { saved=globalThis.window?.localStorage?.getItem(preference) ?? null } catch { /* Storage may be disabled. */ }
  const selected = fromUrl || saved
  const res = selected && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(selected)
    ? await sb.rpc('inventory',{selected}) : await sb.rpc('inventory')
  if (res.error) throw Error(res.error.message)
  return res.data.me.is_test ? testLoad(res.data.me) : res.data
}
export async function signIn(email: string, password: string) {
  if (demo) return demoLogin(email,password)
  const {error} = await (await client()).auth.signInWithPassword({email,password})
  if (error) throw Error('Anmeldung fehlgeschlagen. Prüfe deine E-Mail und dein Passwort.')
}
export type Invitation = {
  email: string
  isCurrent: () => Promise<boolean>
  save: (password: string) => Promise<void>
}

// Supabase's ConfirmationURL returns an implicit OTP session in the fragment.
// Only the isolated client may update the password, even during a tab switch.
export async function openInvitation(fragment: string): Promise<Invitation | null> {
  const params = new URLSearchParams(fragment)
  const access = params.get('access_token')
  const refresh = params.get('refresh_token')
  if (demo || params.get('type') !== 'invite' || !access || !refresh || params.has('error') ||
      ['type','access_token','refresh_token'].some(key => params.getAll(key).length !== 1)) return null

  const {auth} = await client()
  const initial = await auth.getSession()
  if (initial.error) return null
  const previous = initial.data.session?.access_token
  const identity = previous ? (await auth.getClaims(previous)).data?.claims : null
  if (previous && !identity?.session_id) return null
  const {auth:isolated} = await connect(true)
  const original = await isolated.getClaims(access)
  const claims = original.data?.claims
  if (original.error || !claims?.session_id ||
      !claims.amr?.some(entry => (typeof entry === 'string' ? entry : entry.method) === 'otp')) return null

  // Exchange the refresh token with Auth and reject mismatched token pairs.
  const {data:{session},error} = await isolated.refreshSession({refresh_token:refresh})
  if (error || !session) return null
  const {id,email,invited_at,email_confirmed_at} = session.user
  const verified = await isolated.getClaims(session.access_token)
  if (verified.error || verified.data?.claims.session_id !== claims.session_id ||
      id !== claims.sub || !email || !invited_at || !email_confirmed_at) return null
  // A later recovery or magic link is also an OTP. Only accept the login
  // issued alongside the initial email confirmation.
  const delay = Math.abs(claims.iat * 1000 - Date.parse(email_confirmed_at))
  if (!Number.isFinite(delay) || delay > 60000) return null

  let done = false
  async function isCurrent() {
    const current = await auth.getSession()
    if (done || current.error) return false
    const token = current.data.session?.access_token
    if (token === previous) return true
    if (!identity || !token) return false
    const renewed = await auth.getClaims(token)
    return !renewed.error && renewed.data?.claims.session_id === identity.session_id &&
      renewed.data.claims.sub === identity.sub
  }
  if (!await isCurrent()) return null
  return {
    email, isCurrent,
    async save(password) {
      if (!await isCurrent()) throw Error('Sitzung gewechselt. Bitte öffne die Einladung erneut.')
      const result = await isolated.updateUser({password})
      if (result.error) throw Error('Passwort nicht gespeichert. Prüfe die Passwortregeln und die Gültigkeit der Einladung.')
      const unchanged = await isCurrent()
      done = true
      if (!unchanged || (await auth.setSession(session)).error)
        throw Error('Passwort gespeichert. Bitte melde dich mit dem neuen Passwort an.')
    }
  }
}
export async function signOut() {
  if (demo) return demoLogout()
  const {error} = await (await client()).auth.signOut({scope:'local'})
  if (error) throw Error('Abmelden fehlgeschlagen. Bitte erneut versuchen.')
}
export async function write(me: Profile, action: Action): Promise<Credentials | undefined> {
  if (!navigator.onLine) throw Error('Bitte stelle die Internetverbindung wieder her.')
  if (demo || me.is_test) return demoWrite(me,action)
  const sb = await client()
  const request = {...action,org:('org' in action && action.org) || me.org}
  if ('device' in action) {
    const {error} = await sb.rpc('book',{request})
    if (error) throw Error(error.message)
  } else {
    const {error,data} = await sb.functions.invoke('admin',{body:request})
    if (error || data?.error) {
      const detail = await error?.context?.json?.().catch(() => null)
      throw Error(detail?.error || data?.error || 'Admin-Aktion fehlgeschlagen.')
    }
    if (action.type === 'createTest') return data
  }
}
