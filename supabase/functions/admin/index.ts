import { createClient } from 'npm:@supabase/supabase-js@2'
import { appOrigin, invitationRedirect } from './origins.ts'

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
    const {data:actor} = await db.from('profiles').select('role,blocked').eq('id',user.id).single()
    if (!actor || actor.blocked || actor.role !== 'admin') return reply(403,'Admin-Rechte erforderlich.')

    const a = await req.json()
    if (a.type === 'invite') {
      if (typeof a.name!=='string' || !a.name.trim() || a.name.length>90 ||
        typeof a.email!=='string' || !['student','office','admin'].includes(a.role))
        return reply(400,'Ungültige Einladung.')
      const redirectTo = invitationRedirect(url,configuredOrigins)
      if (!redirectTo) return reply(500,'Keine öffentliche App-Adresse für Einladungen konfiguriert.')
      const invited = await db.auth.admin.inviteUserByEmail(a.email.trim().toLowerCase(),{redirectTo})
      if (invited.error || !invited.data.user) return reply(400,'Einladung fehlgeschlagen. E-Mail und Versandlimit prüfen.')
      const changed = await db.from('profiles').update({role:a.role,name:a.name.trim()})
        .eq('id',invited.data.user.id).select('id').single()
      if (changed.error) return reply(500,'Einladung verschickt. Profil und Rolle in Supabase prüfen.')
    } else if (a.type === 'block') {
      if (typeof a.id!=='string' || typeof a.blocked!=='boolean') return reply(400,'Ungültige Kontodaten.')
      const changed = await db.from('profiles').update({blocked:a.blocked}).eq('id',a.id)
        .neq('id',user.id).select('id').single()
      if (changed.error) return reply(400,'Konto kann nicht geändert werden.')
    } else if (a.type === 'deleteAccount') {
      if (typeof a.id!=='string') return reply(400,'Ungültige Kontodaten.')
      const {data:target,error:lookup} = await db.from('profiles').select('id').eq('id',a.id).single()
      if (lookup || !target) return reply(404,'Konto nicht gefunden.')
      if (target.id===user.id) return reply(403,'Du kannst dein eigenes Konto nicht löschen.')
      // The profile cascades in the same transaction. Booking history prevents both deletions.
      const removed = await db.auth.admin.deleteUser(target.id)
      if (removed.error) return reply(409,'Konto konnte nicht gelöscht werden. Bei Ausleihen, Reservationen oder Kontrollen kannst du es nur sperren.')
    } else if (a.type === 'check') {
      const checked = await db.from('loans').update({checked:new Date().toISOString(),checked_by:user.id})
        .eq('id',a.id).not('returned','is',null).is('checked',null).select('id').single()
      if (checked.error) return reply(409,'Keine offene Kontrolle.')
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
