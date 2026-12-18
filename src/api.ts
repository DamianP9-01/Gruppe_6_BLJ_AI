import type { Action, Credentials, Profile, Snapshot } from './model'
import { demoLoad, demoLogin, demoLogout, demoWrite, testLoad, who } from './demo'

const env = import.meta.env
export const demo = env.VITE_DEMO === 'true' ||
  (!env.VITE_DEMO && !env.VITE_SUPABASE_URL && !env.VITE_SUPABASE_PUBLISHABLE_KEY && !env.PROD)

async function connect() {
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY)
    throw Error('Supabase ist nicht eingerichtet. Bitte die Konfiguration prüfen.')
  const {createClient} = await import('@supabase/supabase-js')
  return createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY)
}
let connection: ReturnType<typeof connect> | undefined
function client() { return connection ??= connect() }

export async function load(): Promise<Snapshot | null> {
  if (demo) return who() ? demoLoad() : null
  const sb = await client()
  const {data,error} = await sb.auth.getSession()
  if (error) throw Error('Sitzung abgelaufen. Bitte erneut anmelden.')
  if (!data.session) return null
  const res = await sb.rpc('inventory')
  if (res.error) throw Error(res.error.message)
  return res.data.me.is_test ? testLoad(res.data.me) : res.data
}
export async function signIn(email: string, password: string) {
  if (demo) return demoLogin(email,password)
  const {error} = await (await client()).auth.signInWithPassword({email,password})
  if (error) throw Error('Anmeldung fehlgeschlagen. Prüfe deine E-Mail und dein Passwort.')
}
export async function setPassword(password: string) {
  const {error} = await (await client()).auth.updateUser({password})
  if (error) throw Error('Passwort nicht gespeichert. Prüfe die Passwortregeln und die Gültigkeit der Einladung.')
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
  if ('device' in action) {
    const {error} = await sb.rpc('book',{request:action})
    if (error) throw Error(error.message)
  } else {
    const {error,data} = await sb.functions.invoke('admin',{body:action})
    if (error || data?.error) {
      const detail = await error?.context?.json?.().catch(() => null)
      throw Error(detail?.error || data?.error || 'Admin-Aktion fehlgeschlagen.')
    }
    if (action.type === 'createTest') return data
  }
}
