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
  const change=(actor,org,id,previous,role)=>manage(actor,'changeRole',org,{id,previous,role})
  await assert.rejects(change(dev,b,user,'student','admin'),/Mitgliedschaft/)
  await login(user)
  assert.equal((await inventory(b)).invitations.length,1)
  await assert.rejects(book(b,'borrow'),/Zugriff/)
  const first=(await inventory(b)).invitations[0]
  assert.deepEqual((await inventory(b)).sentInvitations,[])
  await manage(user,'respond',b,{accept:false,expires:first.expires})
  await assert.rejects(manage(user,'respond',b,{accept:true}),/Einladung/)
  await manage(dev,'invite',b,{role:'student',id:user})
  await login(dev)
  const sent=async()=> (await inventory(b)).sentInvitations[0]
  await assert.rejects(manage(dev,'checkInvite',b,{role:'student',id:user}),/bereits vorhanden/)
  const open=await sent()
  assert.equal(open.id,user)
  assert.equal((await inventory(b)).organisations.find(o=>o.id===b).members,0)
  await assert.rejects(manage(admin,'withdrawInvitation',b,open),/Zugriff/)
  await assert.rejects(manage(dev,'dismissInvitation',b,open),/Einladung/)
  await manage(dev,'withdrawInvitation',b,open)
  await manage(dev,'checkInvite',b,{role:'student',id:user})
  await assert.rejects(manage(user,'respond',b,{accept:true,expires:open.expires}),/Einladung/)
  await manage(dev,'invite',b,{role:'student',id:user})
  const expire=()=>db.query("update memberships set invitation_expires=now()-interval '1 minute' where org=$1 and user_id=$2",[b,user])
  await expire()
  const expired=await sent()
  await login(user)
  assert.deepEqual((await inventory(b)).invitations,[])
  await assert.rejects(manage(user,'respond',b,{accept:true,expires:expired.expires}),/Einladung/)
  await login(dev)
  await manage(dev,'dismissInvitation',b,expired)
  assert.equal(await sent(),undefined)
  await manage(dev,'invite',b,{role:'student',id:user})
  await expire()
  const previous=await sent()
  await manage(dev,'resendInvitation',b,previous)
  await assert.rejects(manage(dev,'withdrawInvitation',b,previous),/Einladung/)
  await assert.rejects(manage(user,'respond',b,{accept:true,expires:previous.expires}),/Einladung/)
  await manage(user,'respond',b,{accept:true,expires:(await sent()).expires})
  assert.equal(await sent(),undefined)
  await login(user)
  assert.equal((await inventory(b)).me.role,'student')
  assert.equal((await inventory(a)).me.role,'office')
  assert.equal((await inventory(b)).devices[0].name,'Nikon')
  await db.exec('set role service_role')
  await assert.rejects(change(admin,b,user,'student','office'),/Zugriff/)
  await assert.rejects(change(user,a,admin,'admin','office'),/Admin-Rechte/)
  await assert.rejects(change(admin,a,admin,'admin','student'),/eigene Rolle/)
  await assert.rejects(change(admin,a,user,'office','admin'),/Developer/)
  await assert.rejects(change(dev,a,user,'office','developer'),/Ungültige Rolle/)
  await assert.rejects(change(admin,a,dev,'student','office'),/geschützt/)
  await change(admin,a,user,'office','student')
  await change(admin,a,user,'student','office')
  await change(dev,a,user,'office','admin')
  await assert.rejects(change(admin,a,user,'admin','student'),/geschützt/)
  await assert.rejects(change(admin,a,user,'office','student'),/geschützt/)
  await assert.rejects(change(dev,a,user,'office','student'),/geändert/)
  await db.exec('reset role')
  assert.equal((await inventory(a)).me.role,'admin')
  assert.equal((await inventory(b)).me.role,'student')
  await change(dev,a,user,'admin','office')
  assert.equal((await inventory(a)).me.role,'office')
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
  const loanId=result.loans[0].id
  await assert.rejects(manage(admin,'check',a,{id:loanId}),/Keine offene Kontrolle/)
  await book(a,'adminReturn',{id:loanId})
  await assert.rejects(manage(dev,'check',b,{id:loanId}),/Keine offene Kontrolle/)
  await manage(admin,'check',a,{id:loanId,checked_by:dev,checked:'2000-01-01T00:00:00Z'})
  assert.equal(await sql('select checked_by as value from loans where id=$1 and checked>=returned',[loanId]),admin)
  await assert.rejects(manage(admin,'check',a,{id:loanId}),/Keine offene Kontrolle/)
  assert.equal((await inventory(a)).loans.length,0)
  assert.equal(await sql('select count(*)::int as value from loans where returned is null'),1)
  await db.exec('set role authenticated')
  await assert.rejects(manage(dev,'createOrganisation',a,{name:'Fake'}),/permission denied/)
  await db.exec('reset role')
  await db.exec(readFileSync('supabase/tests/access.sql','utf8'))

  // A checked loan, an active loan and a third organisation share the same device ID.
  await login(dev)
  const summary=async org=>(await inventory(org)).organisations.find(o=>o.id===org)
  const originalA=await summary(a)
  const originalB=await summary(b)
  assert.equal(originalA.loans,1)
  assert.equal(originalA.openLoans,0)
  assert.equal(originalB.openLoans,1)
  await assert.rejects(manage(dev,'deleteOrganisation',b,{...originalB,openLoans:0}),/zurückgeben/)
  await assert.rejects(manage(dev,'deleteOrganisation',a,{name:originalA.name,devices:1}),/erneut/)
  await manage(dev,'createOrganisation',a,{name:'Werkstatt'})
  const c=(await inventory(a)).organisations.find(o=>o.name==='Werkstatt').id
  await manage(dev,'save',c,{create:true,item:{id:'CAM-001',kind:'camera',active:true,image:'',description:'',name:'Sony'}})
  await manage(dev,'invite',c,{role:'admin',id:admin})
  await manage(admin,'respond',c,{accept:true,expires:(await inventory(c)).sentInvitations[0].expires})
  await manage(admin,'invite',c,{role:'student',id:user})
  await login(admin)
  const invitation=(await inventory(c)).sentInvitations[0]
  assert.equal(invitation.id,user)
  assert.equal((await inventory(c)).profiles.some(p=>p.id===user),false)
  await manage(admin,'withdrawInvitation',c,invitation)
  await login(dev)
  await manage(dev,'invite',c,{role:'admin',id:user})
  const protectedInvite=(await inventory(c)).sentInvitations[0]
  await login(admin)
  assert.deepEqual((await inventory(c)).sentInvitations,[])
  await assert.rejects(manage(admin,'withdrawInvitation',c,protectedInvite),/Einladung/)
  await manage(dev,'withdrawInvitation',c,protectedInvite)
  await login(dev)
  await manage(dev,'invite',c,{role:'student',id:user})
  const confirm={name:'Werkstatt',devices:1,pending:1,members:1,loans:0,openLoans:0,reservations:0}
  const remove=(actor,fields=confirm)=>manage(actor,'deleteOrganisation',c,fields)
  await login(admin)
  assert.equal((await inventory(c)).organisations.find(o=>o.id===c).devices,undefined)
  await assert.rejects(remove(admin),/Developer/)
  for(const name of ['Informatik','werkstatt',' Werkstatt','Werkstatt ','']){
    await assert.rejects(remove(dev,{...confirm,name}),/Name/)
  }
  await login(dev)
  assert.deepEqual(await summary(c),{id:c,role:'admin',...confirm})
  for(const key of ['devices','members','pending','loans','reservations']){
    await assert.rejects(remove(dev,{...confirm,[key]:confirm[key]+1}),/erneut/)
  }
  await book(c,'reserve',{starts:new Date(Date.now()+60000),ends:new Date(Date.now()+120000)})
  const reservation=(await inventory(c)).reservations[0]
  await book(c,'cancelReservation',{id:reservation.id})
  await book(c,'reserve',{starts:new Date(Date.now()+180000),ends:new Date(Date.now()+240000)})
  await assert.rejects(remove(dev),/erneut/)
  const beforeBorrow=await summary(c)
  await book(c,'borrow')
  await assert.rejects(remove(dev,beforeBorrow),/zurückgeben/)
  assert.equal((await summary(c)).openLoans,1)
  await book(c,'return')
  await assert.rejects(remove(dev,beforeBorrow),/erneut/)
  const ready=await summary(c)
  assert.deepEqual(ready,{id:c,role:'admin',...confirm,loans:1,reservations:2})
  await db.exec('set role authenticated')
  await assert.rejects(sql('select private.organisation_totals($1)',[c]),/permission denied/)
  await assert.rejects(manage(dev,'deleteOrganisation',c,ready),/permission denied/)
  await assert.rejects(sql('select private.delete_organisation($1,$2)',[dev,{...confirm,org:c}]),/permission denied/)
  await db.exec('reset role; set role service_role')
  await remove(dev,ready)
  await db.exec('reset role')
  assert.equal((await inventory(c)).organisations.some(o=>o.id===c),false)
  for(const table of ['devices','memberships','loans','reservations'])
    assert.equal(await sql('select count(*)::int as value from '+table+' where org=$1',[c]),0)
  assert.equal((await inventory(b)).devices[0].name,'Nikon')
  assert.deepEqual(await summary(a),originalA)
  assert.deepEqual(await summary(b),originalB)
  assert.equal(await sql('select count(*)::int as value from auth.users'),3)
  await manage(dev,'deleteOrganisation',a,originalA)
  assert.equal(await sql('select count(*)::int as value from loans where org=$1',[a]),0)
  assert.equal((await inventory(a)).me.org,b)
  await login(user)
  assert.equal((await inventory(b)).invitations.length,0)
  assert.equal((await inventory(b)).me.org,b)
  await assert.rejects(remove(dev),/bereits gelöscht/)
})

test('Never target production or an untrusted hostname',()=>{
  for(const ref of ['stjuchszfovtijydqmqk','',undefined,'example.org','demo/../../test'])
    assert.throws(()=>destination(ref))
  assert.equal(destination('abcdefghijklmnopqrst'),'db.abcdefghijklmnopqrst.supabase.co')
})
