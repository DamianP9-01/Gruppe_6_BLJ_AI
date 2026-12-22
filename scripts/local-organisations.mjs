// Standalone local sandbox. No project credentials, network database or mail service.
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {PGlite} from '@electric-sql/pglite'
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist'
import {createServer} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import {sample} from '../src/demo.ts'
import {testAccount} from '../supabase/functions/admin/accounts.ts'

const db=new PGlite({extensions:{btree_gist}})
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema extensions;
  create schema auth;
  create table auth.users(id uuid primary key default gen_random_uuid(),email text unique);
  create function auth.uid() returns uuid language sql as $$
    select current_setting('request.jwt.claim.sub',true)::uuid
  $$;
`)
async function account(tx,email,name,role='student',developer=false){
  const {rows:[{id}]}=await tx.query('insert into auth.users(email) values ($1) returning id',[email])
  await tx.query('update profiles set name=$1,role=$2,is_developer=$3 where id=$4',[name,role,developer,id])
  return id
}
const inventory=sample()
for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()){
  if(file.endsWith('_organisations.sql')){
    await account(db,'dev@example.test','Test Developer','admin',true)
    for(const p of inventory.profiles) await account(db,p.email,p.name,p.role)
    await db.query('insert into devices select * from jsonb_populate_recordset(null::devices,$1)',[JSON.stringify(inventory.devices)])
    await db.exec("insert into loans(device_id,user_id) select 'LAP-002',id from profiles where email='max@demo.test'")
  }
  await db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
}
await db.exec(`
  insert into organisations(name) values ('Informatik');
  insert into memberships(org,user_id,role,state)
    select o.id,p.id,case when p.email='max@demo.test' then 'office' else 'student' end,'active'
    from organisations o cross join profiles p
    where o.name='Informatik' and p.email in ('max@demo.test','anika@demo.test');
  insert into devices(org,id,name,kind)
    select id,'CAM-001','Workshop-Kamera','camera' from organisations where name='Informatik';
`)

async function handle(tx,{email,selected,action}){
  const {rows:[actor]}=await tx.query('select * from profiles where email=$1 and not blocked',[email])
  if(!actor) throw Error('Konto nicht verfügbar. Wähle oben ein anderes Testkonto.')
  await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor.id])
  if(!action) {
    const {rows:[{data}]}=await tx.query('select public.inventory($1) as data',[selected])
    const {rows:accounts}=await tx.query(`
      select p.email,p.name,case when p.is_developer then 'Developer' else m.role end as role
      from profiles p left join memberships m on m.user_id=p.id and m.org=$1 and m.state='active'
      where not p.blocked order by p.is_developer desc,p.name`,[data.me.org??null])
    return {data,accounts}
  }
  if(actor.is_test) throw Error('Nur Beispieldaten erlaubt.')
  if('device' in action){
    await tx.query('select public.book($1)',[action])
    return {}
  }
  if(action.type==='deleteAccount'){
    if(!actor.is_developer||actor.id===action.id) throw Error('Konto geschützt.')
    await tx.query('delete from auth.users where id=$1',[action.id])
    return {}
  }
  if(action.type==='createTest'){
    if(!actor.is_developer) throw Error('Nur für Developer.')
    const p=testAccount(action.role)
    await account(tx,p.email,p.name,p.role)
    return {email:p.email,password:'lokal'}
  }
  if(action.type==='invite'){
    const address=action.email.trim().toLowerCase()
    const {rows:[existing]}=await tx.query('select id from profiles where email=$1',[address])
    if(action.role==='developer'){
      if(!actor.is_developer||existing) throw Error('Einladung nicht möglich.')
      await account(tx,address,action.name,'admin',true)
      return {}
    }
    action.id=existing?.id??await account(tx,address,action.name)
  }
  await tx.query('select public.manage($1,$2)',[actor.id,action])
  return {}
}

const port=Number(process.env.LOCAL_ORG_PORT||5176)
const local={
  name:'local-organisations',
  enforce:'pre',
  resolveId(id,importer){
    if((id==='./api'||id==='../../src/api')&&importer)
      return resolve('scripts/local-api.mjs')
  },
  configureServer(server){
    server.middlewares.use('/local-test',async(req,res)=>{
      res.setHeader('Content-Type','application/json')
      res.setHeader('Cache-Control','no-store')
      if(req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:'+port||
        req.headers.host!=='127.0.0.1:'+port||req.headers['content-type']!=='application/json'){
        res.writeHead(403).end('{}')
        return
      }
      try{
        let body=''
        req.setEncoding('utf8')
        for await(const part of req){
          body+=part
          if(body.length>16000) throw Error('Eingabe zu lang.')
        }
        const result=await db.transaction(tx=>handle(tx,JSON.parse(body)))
        res.end(JSON.stringify(result))
      }catch(error){
        res.statusCode=400
        res.end(JSON.stringify({error:error.code==='23503'?'Eintrag mit Buchungshistorie geschützt.':error.message}))
      }
    })
  }
}
const server=await createServer({
  configFile:false,envDir:false,root:resolve('apps/production'),publicDir:resolve('public'),
  plugins:[local,tailwindcss()],
  server:{host:'127.0.0.1',port,strictPort:true,cors:false,fs:{allow:[process.cwd()]}}
})
await server.listen()
server.printUrls()
