import {createClient} from '@supabase/supabase-js'
import postgres from 'postgres'
import {pathToFileURL} from 'node:url'

const production='stjuchszfovtijydqmqk'
const base=['20261217000100','20261217151108','20261218080137','20261218082420','20261218083526','20261218120000']
const feature=['20261218150000','20261222183240','20261222185312','20261222204946']
const tables={
  profiles:'id,name,email,role,blocked,is_developer,is_test',
  devices:'id,name,description,kind,image,active',
  loans:'id,device_id,user_id,started,due,returned,checked,checked_by',
  reservations:'id,device_id,user_id,starts,ends,cancelled_at'
}

// Accept only direct connections. Never use a linked project or a default database.
export function destination(ref) {
  if (!/^[a-z]{20}$/.test(ref) || ref===production) throw Error('Ungültiges Testprojekt.')
  return 'db.'+ref+'.supabase.co'
}

function database(host,password) {
  if (!password) throw Error('Datenbankzugang fehlt.')
  return postgres({host,port:5432,database:'postgres',username:'postgres',password,
    ssl:{rejectUnauthorized:true},max:1,connect_timeout:12,onnotice:()=>{}})
}

async function verifyVersions(sql,versions) {
  const rows=await sql.unsafe('select version from supabase_migrations.schema_migrations order by version')
  if (rows.map(row=>row.version).join()!==versions.join()) throw Error('Migrationsstand weicht ab.')
}

export async function snapshot(sql) {
  const data={}
  for (const [table,fields] of Object.entries(tables)) {
    const [result]=await sql.unsafe('select coalesce(jsonb_agg(r),\'[]\') as rows from (select '+fields+' from public.'+table+') r')
    data[table]=result.rows
  }
  return data
}

export async function importData(sql,data) {
  await sql.unsafe('lock table public.profiles,public.memberships,public.devices,public.loans,public.reservations in share row exclusive mode')
  const [org]=await sql.unsafe("select id from public.organisations where name='Basislehrjahr Mediamatik'")
  if (!org) throw Error('Zielorganisation fehlt.')
  const profiles=JSON.stringify(data.profiles)
  await sql.unsafe(`update public.profiles p set name=s.name,blocked=s.blocked,
    role=case when s.is_developer or s.is_test then s.role else 'student' end,is_developer=s.is_developer
    from jsonb_populate_recordset(null::public.profiles,$1::text::jsonb) s
    where p.id=s.id and p.email=s.email and p.is_test=s.is_test`,[profiles])
  await sql.unsafe(`insert into public.memberships(org,user_id,role,state)
    select $1,id,role,'active' from jsonb_populate_recordset(null::public.profiles,$2::text::jsonb)
    where not is_test and not is_developer`,[org.id,profiles])
  for (const [table,fields] of Object.entries(tables)) {
    if (table!=='profiles') {
      await sql.unsafe('insert into public.'+table+' (org,'+fields+') select $1,'+fields+
        ' from jsonb_populate_recordset(null::public.'+table+',$2::text::jsonb)',[org.id,JSON.stringify(data[table])])
    }
    const actual=table==='profiles'
      ? `select p.id,p.name,p.email,coalesce(m.role,p.role) as role,p.blocked,p.is_developer,p.is_test
        from public.profiles p left join public.memberships m on m.user_id=p.id and m.org=$1`
      : 'select '+fields+' from public.'+table+' where org=$1'
    const [check]=await sql.unsafe(`with source as (select ${fields} from jsonb_populate_recordset(null::public.${table},$2::text::jsonb)),
      target as (${actual}) select not exists((table source except all table target)
      union all (table target except all table source)) as matches`,[org.id,JSON.stringify(data[table])])
    if (!check.matches) throw Error('Abgleich fehlgeschlagen.')
  }
}

async function copy() {
  const {TEST_PROJECT_REF:ref,TEST_DATABASE_PASSWORD,TEST_SECRET_KEY,SOURCE_DATABASE_PASSWORD}=process.env
  const host=destination(ref)
  if (!TEST_SECRET_KEY || !SOURCE_DATABASE_PASSWORD || process.env.TEST_SMTP_SINK!=='configured')
    throw Error('Testumgebung unvollständig.')
  const target=database(host,TEST_DATABASE_PASSWORD)
  try {
    await verifyVersions(target,[...base,...feature])
    const [state]=await target.unsafe(`select (select count(*) from public.organisations)=1
      and exists(select from public.organisations where name='Basislehrjahr Mediamatik')
      and not exists(select from auth.users) and not exists(select from public.devices) as empty`)
    if (!state.empty) throw Error('Leeres Testprojekt erforderlich.')
    const source=database('db.'+production+'.supabase.co',SOURCE_DATABASE_PASSWORD)
    let data
    try {
      data=await source.begin('isolation level repeatable read read only',async sql=>{
        await verifyVersions(sql,base)
        return snapshot(sql)
      })
    } finally { await source.end() }
    // No passwords, session tokens or production Auth metadata cross environments.
    const {auth}=createClient('https://'+ref+'.supabase.co',TEST_SECRET_KEY,
      {auth:{autoRefreshToken:false,persistSession:false}})
    for (const {id,email} of data.profiles) {
      const created=await auth.admin.createUser({id,email,email_confirm:false})
      if (created.error || created.data.user?.id!==id) throw Error('Testidentität konnte nicht erstellt werden.')
    }
    await target.begin(sql=>importData(sql,data))
    for (const table of Object.keys(tables)) console.log(table,data[table].length)
  } finally { await target.end() }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  copy().catch(()=>{
    // Supabase/PostgreSQL errors can contain personal details.
    console.error('Kopie abgebrochen. Projekt, Zugriff, Migrationen und eventuell angelegte Testidentitäten prüfen.')
    process.exitCode=1
  })
}
