import { createClient } from 'npm:@supabase/supabase-js@2'
import { appOrigin, canSendInvitations, deploymentAllowed, invitationRedirect } from './origins.ts'
import { archiveDomain, mayManage, roles, testAccount, testDomain } from './accounts.ts'

const url = Deno.env.get('SUPABASE_URL')!
const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
  ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const configuredOrigins = Deno.env.get('APP_ORIGIN')

Deno.serve(async req => {
  const origin = appOrigin(url,configuredOrigins,req.headers.get('origin'))
  if (!origin || !deploymentAllowed(url,req.headers.get('origin'))) return Response.json({error:'App-Domain nicht freigegeben.'},{status:403})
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
    if (!actor || actor.blocked || actor.is_test) return reply(403,'Admin-Rechte erforderlich.')

    const a = await req.json()
    if (!actor.is_developer && a.type !== 'respond') {
      if (!a.org || ['createTest','block','deleteAccount','createOrganisation','deleteOrganisation','promote'].includes(a.type))
        return reply(403,'Developer-Rechte erforderlich.')
      const {data:member} = await db.from('memberships').select('role,state')
        .eq('org',a.org).eq('user_id',user.id).single()
      if (member?.role !== 'admin' || member.state !== 'active') return reply(403,'Admin-Rechte erforderlich.')
    }
    if (a.type === 'block' && a.id === user.id) return reply(403,'Das eigene Konto ist geschützt.')
    if (a.type === 'block' && typeof a.blocked !== 'boolean') return reply(400,'Ungültiger Sperrstatus.')
    if (a.type === 'block' && a.blocked === false) {
      const {data:target} = await db.from('profiles').select('email').eq('id',a.id).single()
      if (!target || target.email.endsWith(archiveDomain)) return reply(409,'Dieses Konto ist nicht verfügbar.')
    }
    if (a.type === 'changeRole') {
      if (typeof a.org!=='string' || !a.org || typeof a.id!=='string' || !a.id ||
          typeof a.role!=='string' || !Object.hasOwn(roles,a.role) ||
          typeof a.previous!=='string' || !Object.hasOwn(roles,a.previous))
        return reply(400,'Ungültige Mitgliedschaft oder Rolle.')
      if (a.id===user.id) return reply(403,'Die eigene Rolle ist geschützt.')
      if (!actor.is_developer && (a.role==='admin' || a.previous==='admin'))
        return reply(403,'Nur Developer dürfen Admin-Rechte ändern.')
      // The database also checks the actual target role atomically.
    }
    async function renewMail(id:string) {
      const {data,error}=await db.auth.admin.getUserById(id)
      if (error || !data.user?.email) return reply(409,'Konto nicht verfügbar.')
      // Confirmed accounts receive their invitation exclusively in the app.
      if (data.user.email_confirmed_at) return
      if (a.type==='invite') {
        // After a withdrawal Auth can still contain an unconfirmed account.
        // Do not send mail for a duplicate invitation or a protected account.
        const check=await db.rpc('manage',{actor:user.id,request:{...a,type:'checkInvite'}})
        if (check.error) return reply(409,'Einladung nicht möglich oder bereits vorhanden.')
      }
      const redirectTo=invitationRedirect(url,configuredOrigins)
      if (!redirectTo || !canSendInvitations(url,redirectTo,Deno.env.get('TEST_SMTP_SINK')))
        return reply(409,'Für dieses Projekt ist der Einladungsversand nicht freigegeben.')
      const sent=await db.auth.admin.inviteUserByEmail(data.user.email,{redirectTo})
      if (sent.error || sent.data.user?.id!==id) return reply(409,'Einladungsmail konnte nicht gesendet werden.')
    }
    if (a.type==='resendInvitation') {
      const check=await db.rpc('manage',{actor:user.id,request:{...a,type:'checkResend'}})
      if (check.error) return reply(409,'Einladung nicht mehr verfügbar. Bitte aktualisieren.')
      const failure=await renewMail(a.id)
      if (failure) return failure
    }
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
      if ((developer || a.role==='admin') && !actor.is_developer) return reply(403,'Nur Developer dürfen weitere Developer einladen.')
      if (typeof a.name!=='string' || !a.name.trim() || a.name.length>90 ||
        typeof a.email!=='string' || [testDomain,archiveDomain].some(domain=>a.email.trim().toLowerCase().endsWith(domain)) ||
        typeof a.role!=='string' || (!developer && !Object.hasOwn(roles,a.role)))
        return reply(400,'Ungültige Einladung.')
      const email = a.email.trim().toLowerCase()
      const {data:existing,error:lookup} = await db.from('profiles').select('id').eq('email',email).maybeSingle()
      if (lookup) return reply(400,'Einladung nicht möglich.')
      if (existing && developer) return reply(400,'Dieses Konto existiert bereits.')
      if (!developer) {
        const {data:org} = await db.from('organisations').select('id').eq('id',a.org).single()
        if (!org) return reply(400,'Organisation fehlt.')
      }
      if (existing) {
        // Existing accounts confirm the pending membership in the app.
        a.id = existing.id
        const failure=await renewMail(existing.id)
        if (failure) return failure
      } else {
        const redirectTo = invitationRedirect(url,configuredOrigins)
        if (!redirectTo) return reply(500,'Keine App-Adresse für Einladungen konfiguriert.')
        if (!canSendInvitations(url,redirectTo,Deno.env.get('TEST_SMTP_SINK')))
          return reply(409,'Für dieses Projekt ist der Einladungsversand nicht freigegeben.')
        const invited = await db.auth.admin.inviteUserByEmail(email,{redirectTo})
        if (invited.error || !invited.data.user) return reply(400,'Einladung fehlgeschlagen.')
        a.id = invited.data.user.id
        const fields = developer ? {role:'admin',is_developer:true,name:a.name.trim()} : {name:a.name.trim()}
        const changed = await db.from('profiles').update(fields)
          .eq('id',a.id).eq('is_test',false).eq('is_developer',false).select('id').single()
        if (changed.error) return reply(500,'Einladung verschickt, aber das Profil konnte nicht aktualisiert werden.')
        if (developer) return reply(200)
      }
    } else if (a.type === 'deleteAccount') {
      if (typeof a.id!=='string') return reply(400,'Ungültige Kontodaten.')
      const {data:target,error:lookup} = await db.from('profiles').select('id,role,is_developer,is_test').eq('id',a.id).single()
      if (lookup || !target) return reply(404,'Konto nicht gefunden.')
      if (target.id===user.id || !mayManage(actor,target)) return reply(403,'Du darfst dieses Konto nicht ändern.')
      // The profile cascades in the same transaction. Booking history prevents both deletions.
      const removed = await db.auth.admin.deleteUser(target.id)
      if (removed.error) return reply(409,'Konto konnte nicht gelöscht werden. Bei Ausleihen, Reservationen oder Kontrollen kannst du es nur sperren.')
    }
    if (a.type === 'createTest' || a.type === 'deleteAccount') return reply(200)
    if (a.type === 'deleteOrganisation' && (typeof a.org!=='string' || !a.org ||
        typeof a.name!=='string' || !a.name.trim() || a.openLoans!==0 ||
        [a.devices,a.members,a.pending,a.loans,a.reservations].some(n=>!Number.isSafeInteger(n)||n<0)))
      return reply(400,'Bitte prüfe den Organisationsnamen und die zu löschenden Einträge.')
    if (a.type === 'deleteDevice' && (typeof a.id!=='string' || !/^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(a.id) ||
        typeof a.name!=='string' || !a.name.trim())) return reply(400,'Ungültige Gerätedaten.')
    const result = await db.rpc('manage',{actor:user.id,request:a})
    if (result.error) return reply(409,result.error.code==='P0001'?result.error.message:'Aktion fehlgeschlagen.')
    return reply(200)
  } catch {
    return reply(400,'Anfrage konnte nicht verarbeitet werden.')
  }
})
