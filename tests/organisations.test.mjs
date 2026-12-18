import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {destination,importData,snapshot} from '../scripts/copy-organisations.mjs'
import {PGlite} from '@electric-sql/pglite'
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist'

test('Migrate existing inventory, isolate organisations and handle membership changes',async t=>{
  const db = new PGlite({extensions:{btree_gist}})
  t.after(()=>db.close())
  const sql = async (query,params=[]) => (await db.query(query,params)).rows[0]?.value
  const dev=crypto.randomUUID(), admin=crypto.randomUUID(), user=crypto.randomUUID()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema extensions;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql as $$
      select current_setting('request.jwt.claim.sub',true)::uuid
    $$;
  `)
  const adapter={unsafe:async(query,params)=> (await db.query(query,params)).rows}
  let original
  for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()){
    if(file.endsWith('_organisations.sql')){
      await db.exec(`
        insert into auth.users values ('${dev}','dev@example.test'),('${admin}','admin@example.test'),('${user}','org-office@example.test');
        update profiles set role='admin',is_developer=id='${dev}' where id in ('${dev}','${admin}');
        update profiles set role='office' where id='${user}';
        insert into devices(id,name,kind) values ('CAM-001','Canon','camera');
        insert into loans(device_id,user_id) values ('CAM-001','${user}');
      `)
      original=await snapshot(adapter)
    }
    await db.exec(readFileSync('supabase/migrations/'+file,'utf8'))
  }
  // Exercise the copy path separately with unprivileged Auth-created profiles.
  await db.exec("begin; delete from loans; delete from devices; delete from memberships; update profiles set role='student',is_developer=false")
  await importData(adapter,original)
  await db.exec('rollback')
  const a=await sql('select id as value from organisations')
  const manage=(actor,type,org,fields={})=>sql('select public.manage($1,$2)',[actor,{type,org,...fields}])
  const login=id=>sql("select set_config('request.jwt.claim.sub',$1,false)",[id])
  const inventory=org=>sql('select public.inventory($1) as value',[org])
  const book=(org,type,fields={})=>sql('select public.book($1)',[{type,org,device:'CAM-001',...fields}])
  await db.exec('set role service_role')
  await manage(dev,'createOrganisation',a,{name:'Informatik'})
  await db.exec('reset role')
  const b=await sql("select id as value from organisations where name='Informatik'")
  await login(dev)
  assert.equal((await inventory(a)).organisations.length,2)
  await manage(dev,'save',b,{create:true,item:{id:'CAM-001',kind:'camera',active:true,image:'',description:'',name:'Nikon'}})
  await assert.rejects(manage(admin,'save',b,{}),/Zugriff/)
  await assert.rejects(manage(admin,'invite',a,{role:'admin',id:user}),/Developer/)
  await manage(dev,'invite',b,{role:'student',id:user})
  await login(user)
  assert.equal((await inventory(b)).invitations.length,1)
  await assert.rejects(book(b,'borrow'),/Zugriff/)
  await manage(user,'respond',b,{accept:false})
  await assert.rejects(manage(user,'respond',b,{accept:true}),/Einladung/)
  await manage(dev,'invite',b,{role:'student',id:user})
  await manage(user,'respond',b,{accept:true})
  assert.equal((await inventory(b)).me.role,'student')
  assert.equal((await inventory(a)).me.role,'office')
  assert.equal((await inventory(b)).devices[0].name,'Nikon')
  await book(b,'borrow')
  await assert.rejects(book(b,'reserve'),/nicht erlaubt/)
  await book(a,'reserve',{starts:new Date(Date.now()+60000),ends:new Date(Date.now()+120000)})
  await manage(admin,'suspend',a,{id:user,blocked:true})
  assert.equal((await inventory(a)).me.org,b)
  await assert.rejects(book(a,'return'),/Zugriff/)
  await manage(admin,'removeMember',a,{id:user})
  await login(admin)
  const result=await inventory(a)
  assert.equal(result.reservations.length,0)
  assert.equal(result.loans[0].due,null)
  await book(a,'adminReturn',{id:result.loans[0].id})
  await manage(admin,'check',a,{id:result.loans[0].id})
  assert.equal((await inventory(a)).loans.length,0)
  assert.equal(await sql('select count(*)::int as value from loans where returned is null'),1)
  await db.exec('set role authenticated')
  await assert.rejects(manage(dev,'createOrganisation',a,{name:'Fake'}),/permission denied/)
  await db.exec('reset role')
  await db.exec(readFileSync('supabase/tests/access.sql','utf8'))
})

test('Never target production or an untrusted hostname',()=>{
  for(const ref of ['stjuchszfovtijydqmqk','',undefined,'example.org','demo/../../test'])
    assert.throws(()=>destination(ref))
  assert.equal(destination('abcdefghijklmnopqrst'),'db.abcdefghijklmnopqrst.supabase.co')
})
