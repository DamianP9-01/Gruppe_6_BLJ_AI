import { createClient } from 'npm:@supabase/supabase-js@2'
import { appOrigin, invitationRedirect } from './origins.ts'
import { mayManage, roles, testAccount, testDomain } from './accounts.ts'

const url = Deno.env.get('SUPABASE_URL')!
const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
  ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const configuredOrigins = Deno.env.get('APP_ORIGIN')

Deno.serve(async req => {
  const origin = appOrigin(url,configuredOrigins,req.headers.get('origin'))
  if (!origin) return Response.json({error:'App-Domain nicht freigegeben.'},{status:403})
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Vary': 'Origin'
  }
  function reply(status: number, error?: string) {
    return Response.json(error ? {error} : {ok:true}, {headers,status})
  }
  if (req.method === 'OPTIONS') return new Response('ok',{headers})
  if (req.method !== 'POST') return reply(405,'Nur POST erlaubt.')
  const token = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) return reply(401,'Bitte anmelden.')
  const db = createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}})
  try {
    const {data:{user},error} = await db.auth.getUser(token)
    if (error || !user) return reply(401,'Sitzung abgelaufen.')
    const {data:actor} = await db.from('profiles').select('role,blocked,is_developer,is_test').eq('id',user.id).single()
    if (!actor || actor.blocked || actor.is_test || actor.role !== 'admin') return reply(403,'Admin-Rechte erforderlich.')

    const a = await req.json()
    if (a.type === 'createTest') {
      if (!actor.is_developer) return reply(403,'Nur Developer dürfen Testkonten erstellen.')
      if (typeof a.role !== 'string' || !Object.hasOwn(roles,a.role)) return reply(400,'Ungültige Testrolle.')
      const {email,name,role} = testAccount(a.role)
      const password = 'Aa1!' + crypto.randomUUID().replaceAll('-','').slice(0,24)
      const created = await db.auth.admin.createUser({email,password,email_confirm:true})
      if (created.error || !created.data.user) return reply(400,'Testkonto konnte nicht erstellt werden.')
      const id = created.data.user.id
      const changed = await db.from('profiles').update({name,role}).eq('id',id).eq('is_test',true).select('id').single()
      if (changed.error) {
        const removed = await db.auth.admin.deleteUser(id)
        return reply(500,removed.error?'Unvollständiges Testkonto in Supabase prüfen.':'Testprofil konnte nicht erstellt werden.')
      }
      return Response.json({email,password},{headers})
    } else if (a.type === 'invite') {
      const developer = a.role === 'developer'
      if (developer && !actor.is_developer) return reply(403,'Nur Developer dürfen weitere Developer einladen.')
      if (typeof a.name!=='string' || !a.name.trim() || a.name.length>90 ||
        typeof a.email!=='string' || a.email.trim().toLowerCase().endsWith(testDomain) ||
        typeof a.role!=='string' || (!developer && !Object.hasOwn(roles,a.role)))
        return reply(400,'Ungültige Einladung.')
      const redirectTo = invitationRedirect(url,configuredOrigins)
      if (!redirectTo) return reply(500,'Keine öffentliche App-Adresse für Einladungen konfiguriert.')
      const invited = await db.auth.admin.inviteUserByEmail(a.email.trim().toLowerCase(),{redirectTo})
      if (invited.error || !invited.data.user) return reply(400,'Einladung fehlgeschlagen. E-Mail und Versandlimit prüfen.')
      const changed = await db.from('profiles').update({role:developer?'admin':a.role,is_developer:developer,name:a.name.trim()})
        .eq('id',invited.data.user.id).eq('is_test',false).eq('is_developer',false).select('id').single()
      if (changed.error) return reply(500,'Einladung verschickt. Profil und Rolle in Supabase prüfen.')
    } else if (a.type === 'block' || a.type === 'deleteAccount') {
      if (typeof a.id!=='string') return reply(400,'Ungültige Kontodaten.')
      const {data:target,error:lookup} = await db.from('profiles').select('id,role,is_developer,is_test').eq('id',a.id).single()
      if (lookup || !target) return reply(404,'Konto nicht gefunden.')
      if (target.id===user.id || !mayManage(actor,target)) return reply(403,'Du darfst dieses Konto nicht ändern.')
      if (a.type === 'block') {
        if (typeof a.blocked!=='boolean') return reply(400,'Ungültige Kontodaten.')
        const changed = await db.from('profiles').update({blocked:a.blocked}).eq('id',target.id).select('id').single()
        return changed.error ? reply(400,'Konto kann nicht geändert werden.') : reply(200)
      }
      // The profile cascades in the same transaction. Booking history prevents both deletions.
      const removed = await db.auth.admin.deleteUser(target.id)
      if (removed.error) return reply(409,'Konto konnte nicht gelöscht werden. Bei Ausleihen, Reservationen oder Kontrollen kannst du es nur sperren.')
    } else if (a.type === 'check') {
      const checked = await db.from('loans').update({checked:new Date().toISOString(),checked_by:user.id})
        .eq('id',a.id).not('returned','is',null).is('checked',null).select('id').single()
      if (checked.error) return reply(409,'Keine offene Kontrolle.')
    } else if (a.type === 'deleteDevice') {
      if (typeof a.id!=='string' || !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(a.id) ||
          typeof a.name!=='string' || !a.name.trim()) return reply(400,'Ungültige Gerätedaten.')
      // Foreign keys protect past bookings and serialize deletion against new bookings.
      const removed = await db.from('devices').delete().eq('id',a.id).eq('name',a.name).select('id').maybeSingle()
      if (removed.error?.code==='23503') return reply(409,'Geräte mit Ausleihen oder Reservationen kannst du nur deaktivieren.')
      if (removed.error) return reply(500,'Gerät konnte nicht gelöscht werden.')
      if (!removed.data) return reply(409,'Gerät wurde geändert oder bereits gelöscht.')
    } else if (a.type === 'save') {
      const {id,name,description,image,active,kind} = a.item
      if (typeof a.create!=='boolean' || typeof active!=='boolean' || typeof id!=='string')
        return reply(400,'Gerätedaten unvollständig.')
      const fields = {name,description,image,active,kind}
      const table = db.from('devices')
      const op = a.create ? table.insert({id,...fields}) : table.update(fields).eq('id',id)
      const saved = await op.select('id').single()
      if (saved.error) return reply(400,saved.error.code==='23505'?'Diese ID ist bereits vergeben.':'Gerätedaten prüfen.')
    } else return reply(400,'Unbekannte Aktion.')
    return reply(200)
  } catch {
    return reply(400,'Anfrage konnte nicht verarbeitet werden.')
  }
})
