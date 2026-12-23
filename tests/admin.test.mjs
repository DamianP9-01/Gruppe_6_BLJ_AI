import { test } from 'node:test'
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'

// Run the actual Edge handler with simulated Auth and PostgREST, without network access.
let handler
globalThis.Deno = {
  env:{get:key=>({SUPABASE_URL:'https://elqypmufcmpcjtubzrgf.supabase.co',TEST_SMTP_SINK:'configured'})[key]},
  serve:callback=>{handler=callback}
}
const hooks = registerHooks({
  resolve(specifier,ctx,next) {
    if (specifier.startsWith('npm:@supabase/supabase-js@'))
      return {shortCircuit:true,url:'data:text/javascript,export const createClient=()=>globalThis.mockDb'}
    return next(specifier,ctx)
  }
})
await import('../supabase/functions/admin/index.ts')
hooks.deregister()

const developer={role:'admin',is_developer:true,is_test:false,blocked:false}
const admin={...developer,is_developer:false}
const member={id:'target',email:'target@example.test',role:'office',is_developer:false,is_test:false}
const create={type:'createTest',role:'admin',email:'ignored@example.org',password:'ignored'}
const invite={type:'invite',org:'a',role:'office',name:'  Lea Meier  ',email:' Lea@Example.test '}
async function request(actor,action,options={}){
  const {target=member,authorization='Bearer mock',origin='http://localhost:5173'}=options
  const calls=[]
  globalThis.mockDb={
    auth:{
      getUser:async token=>token==='mock' ? {data:{user:{id:'me'}}} : {data:{user:null},error:{message:'Sitzung abgelaufen'}},
      admin:{
        getUserById:async id=>({data:{user:{id,email:'existing@example.test',email_confirmed_at:!options.unconfirmed}}}),
        inviteUserByEmail:async (email,settings)=>{
          calls.push({email,settings})
          if(options.failInvite) return {error:{message:'Versandlimit'}}
          return {data:{user:{id:'invited'}}}
        },
        createUser:async input=>{
          calls.push(input)
          return {data:{user:{id:'generated'}}}
        },
        deleteUser:async id=>{
          calls.push({removed:id})
          return options.failDelete ? {error:{message:'Verknüpfte Daten'}} : {}
        }
      }
    },
    async rpc(name,{actor,request}){
      assert.equal(name,'manage')
      assert.equal(actor,'me')
      calls.push({actor,request})
      if(request.type==='deleteDevice' && request.id!=='NEW')
        return {error:{code:'P0001',message:request.id==='USED'?'Nur deaktivieren':'Nicht gefunden'}}
      if(request.type==='check' && options.noOpenCheck)
        return {error:{code:'P0001',message:'Keine offene Kontrolle.'}}
      if(request.type==='block' && options.failProfile)
        return {error:{code:'P0001',message:'Konto nicht verfügbar.'}}
      return {}
    },
    from:table=>({
      select(columns){this.columns=columns;return this},
      filters:{},
      eq(column,value){this.filters[column]=value;return this},
      async maybeSingle(){
        return {data:this.filters.email==='existing@example.test'?{id:'existing'}:null}
      },
      update(fields){this.fields=fields;return this},
      async single(){
        const {id,org}=this.filters
        if(table==='organisations') return {data:{id}}
        if(table==='memberships') return {data:org==='a'?{role:actor.role,state:'active'}:null}
        if(id==='archived') return {data:{email:'anonymous@deleted.invalid'}}
        if(this.fields){
          calls.push({table,fields:this.fields,filters:this.filters})
          if(table==='profiles' && options.failProfile) return {error:{message:'Profilfehler'}}
          return {data:{id}}
        }
        const profile=id==='me' && actor ? {...actor,id} : id===target.id ? target : null
        if(table!=='profiles' || !profile) return {data:null}
        // Eine vergessene Berechtigungsspalte darf nicht aus dem Mock ins Ergebnis gelangen.
        const columns=this.columns.split(',').map(column=>column.trim())
        return {data:Object.fromEntries(columns.map(column=>[column,profile[column]]))}
      }
    })
  }
  const response=await handler(new Request('http://localhost/',{
    method:'POST',headers:authorization ? {origin,authorization} : {origin},body:JSON.stringify(action)
  }))
  return {response,calls}
}

test('Edge rejects blocked developers, regular admins, test admins and forged roles',async()=>{
  for(const actor of [admin,{...admin,is_test:true},{...developer,blocked:true},{...admin,role:'office'}]){
    const {response,calls}=await request(actor,{...create,is_developer:true})
    assert.equal(response.status,403)
    assert.deepEqual(calls,[])
  }
  assert.equal((await request(developer,{...create,role:'developer'})).response.status,400)
  assert.equal((await request(admin,{type:'invite',role:'developer'})).response.status,403)
  assert.equal((await request({...admin,is_test:true},{type:'save'})).response.status,403)
})

test('Only an active developer can request organisation deletion with a confirmed name and count',async()=>{
  const action={type:'deleteOrganisation',org:'a',name:'Werkstatt',devices:2,members:1,pending:0,loans:3,openLoans:0,reservations:1}
  for(const actor of [{...developer,is_developer:false},{...developer,blocked:true},{...developer,is_test:true}]){
    const {response,calls}=await request(actor,action)
    assert.equal(response.status,403)
    assert.deepEqual(calls,[])
  }
  for(const change of [{name:''},{org:null},{devices:-1},{devices:undefined},{members:null},{pending:-1},
    {loans:undefined},{openLoans:1},{openLoans:undefined},{reservations:1.5}])
    assert.equal((await request(developer,{...action,...change})).response.status,400)
  assert.equal((await request(developer,action)).response.status,200)
})

test('Edge limits device removal to active admins and checks the confirmed ID and name',async()=>{
  const action={type:'deleteDevice',org:'a',id:'NEW',name:'Kamera'}
  for(const actor of [{...admin,is_test:true},{...developer,blocked:true},{role:'office'},{role:'student'}]){
    const {response,calls}=await request(actor,action)
    assert.equal(response.status,403)
    assert.deepEqual(calls,[])
  }
  for(const actor of [admin,developer]){
    const {response,calls}=await request(actor,action)
    assert.equal(response.status,200)
    assert.deepEqual(calls,[{actor:'me',request:action}])
  }
  for(const change of [{id:''},{id:'*'},{name:null}]){
    assert.equal((await request(admin,{...action,...change})).response.status,400)
  }
  const used=await request(admin,{...action,id:'USED'})
  assert.equal(used.response.status,409)
  assert.match((await used.response.json()).error,/deaktivieren/)
  assert.equal((await request(admin,{...action,id:'MISSING'})).response.status,409)
})

test('Edge confirms only generated addresses and returns fresh credentials without caching',async()=>{
  for(const role of ['student','office','admin']){
    const {response,calls}=await request(developer,{...create,role})
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'no-store')
    const {email,password}=await response.json()
    assert.match(email,/@demo\.example\.test$/)
    assert.ok(password.length>=20)
    assert.deepEqual(calls[0],{email,password,email_confirm:true})
    assert.equal(calls[1].table,'profiles')
    assert.deepEqual(calls[1].filters,{id:'generated',is_test:true})
    assert.equal(calls[1].fields.role,role)
    assert.match(calls[1].fields.name,/^Test-/)
  }
})

test('Edge removes incomplete test accounts without exposing their password',async()=>{
  const {response,calls}=await request(developer,create,{failProfile:true})
  assert.equal(response.status,500)
  assert.deepEqual(calls.at(-1),{removed:'generated'})
  assert.equal((await response.json()).password,undefined)
})

test('Existing accounts receive a membership invitation only within the admin organisation',async()=>{
  const actor={...developer,is_developer:false}
  const invite={type:'invite',role:'office',org:'a',name:'Test',email:'existing@example.test',id:'forged'}
  const result=await request(actor,invite)
  assert.equal(result.response.status,200)
  assert.deepEqual(result.calls,[{actor:'me',request:{...invite,id:'existing'}}])
  for(const change of [{org:'b'},{role:'admin'},{type:'block'},{type:'deleteAccount'},{type:'promote'}]){
    const denied=await request(actor,{...invite,...change})
    assert.equal(denied.response.status,403)
    assert.deepEqual(denied.calls,[])
  }
})

test('Edge restricts granting and revoking admin rights to developers',async()=>{
  const action={type:'changeRole',id:'existing',org:'a',previous:'student',role:'office'}
  assert.equal((await request(admin,action)).response.status,200)
  for(const change of [{role:'admin'},{previous:'admin'}]){
    assert.equal((await request(admin,{...action,...change})).response.status,403)
    assert.equal((await request(developer,{...action,...change})).response.status,200)
  }
  assert.equal((await request(admin,{...action,org:'b'})).response.status,403)
  assert.equal((await request(developer,{...action,id:'me'})).response.status,403)
  for(const change of [{previous:null},{role:'developer'},{org:''},{id:null}]){
    const result=await request(developer,{...action,...change})
    assert.equal(result.response.status,400)
    assert.deepEqual(result.calls,[])
  }
})

test('Anonymised booking references cannot be reactivated or invited',async()=>{
  const block=await request(developer,{type:'block',blocked:false,id:'archived'})
  assert.equal(block.response.status,409)
  assert.equal((await request(developer,{type:'block',blocked:'false',id:'archived'})).response.status,400)
  assert.deepEqual(block.calls,[])
  const invite=await request(developer,{type:'invite',org:'a',role:'office',email:'anonymous@deleted.invalid',name:'Test'})
  assert.equal(invite.response.status,400)
  assert.deepEqual(invite.calls,[])
})

test('Edge verweigert Einladungen ohne freigegebene Herkunft, gültiges Token oder aktives Admin-Profil',async()=>{
  for(const [actor,options,status] of [
    [admin,{origin:'https://fremd.example.test'},403],
    [admin,{authorization:null},401],
    [admin,{authorization:'Basic mock'},401],
    [admin,{authorization:'Bearer expired'},401],
    [null,{},403],
    [{role:'student'},{},403],
    [{...admin,blocked:true},{},403],
    [{...admin,is_test:true},{},403]
  ]){
    const {response,calls}=await request(actor,invite,options)
    assert.equal(response.status,status)
    assert.deepEqual(calls,[])
  }
})

test('Einladung normalisiert die Adresse, verweist zur Passwortvergabe und aktualisiert nur das neue reguläre Profil',async()=>{
  const {response,calls}=await request(admin,{...invite,is_developer:true,email_confirm:true})
  assert.equal(response.status,200)
  assert.deepEqual(calls,[
    {email:'lea@example.test',settings:{redirectTo:'http://localhost:5173/?einladung=1'}},
    {table:'profiles',fields:{name:'Lea Meier'},
      filters:{id:'invited',is_test:false,is_developer:false}},
    {actor:'me',request:{...invite,id:'invited',is_developer:true,email_confirm:true}}
  ])
})

test('Nur Developer können einen weiteren Developer mit Admin-Rolle einladen',async()=>{
  const action={...invite,role:'developer'}
  const denied=await request(admin,action)
  assert.equal(denied.response.status,403)
  assert.deepEqual(denied.calls,[])
  const {response,calls}=await request(developer,action)
  assert.equal(response.status,200)
  assert.deepEqual(calls[1].fields,{role:'admin',is_developer:true,name:'Lea Meier'})
})

test('Ungültige Rollen, Namen und reservierte Testadressen gehen nicht an Auth',async()=>{
  for(const invalid of [{role:'unknown'},{name:'  '},{name:'x'.repeat(91)},{email:' Lea@DEMO.EXAMPLE.TEST '}]){
    const {response,calls}=await request(developer,{...invite,...invalid})
    assert.equal(response.status,400)
    assert.deepEqual(calls,[])
  }
})

test('Versandfehler verhindern die Profiländerung, Fehler nach dem Versand sind erkennbar',async()=>{
  const failed=await request(admin,invite,{failInvite:true})
  assert.equal(failed.response.status,400)
  assert.match((await failed.response.json()).error,/Einladung fehlgeschlagen/)
  assert.equal(failed.calls.length,1)
  assert.equal(failed.calls[0].email,'lea@example.test')

  const sent=await request(admin,invite,{failProfile:true})
  assert.equal(sent.response.status,500)
  assert.match((await sent.response.json()).error,/Einladung verschickt.*Profil/)
  assert.equal(sent.calls.length,2)
  assert.equal(sent.calls[1].filters.id,'invited')
})

for(const action of [{type:'block',blocked:true},{type:'deleteAccount'}]){
  test(action.type+' schützt das eigene Konto und beschränkt den Zugriff auf Developer- und Testkonten',async()=>{
    for(const [actor,id,target,status] of [
      [developer,'me',member,403],
      [admin,'missing',member,403],
      [admin,'target',{...member,is_test:true},403],
      [admin,'target',{...developer,id:'target'},403],
      [{...admin,blocked:true},'target',member,403],
      [{...admin,is_test:true},'target',member,403],
      [{role:'student'},'target',member,403]
    ]){
      const {response,calls}=await request(actor,{...action,id},{target})
      assert.equal(response.status,status)
      assert.deepEqual(calls,[])
    }
  })
}

test('Sperren und Entsperren ändern nur das Zielprofil und verlangen einen Wahrheitswert',async()=>{
  for(const blocked of [true,false]){
    const action={type:'block',id:'target',blocked}
    const {response,calls}=await request(developer,action)
    assert.equal(response.status,200)
    assert.deepEqual(calls,[{actor:'me',request:action}])
  }
  const invalid=await request(developer,{type:'block',id:'target',blocked:'false'})
  assert.equal(invalid.response.status,400)
  assert.deepEqual(invalid.calls,[])
  const failed=await request(developer,{type:'block',id:'target',blocked:true},{failProfile:true})
  assert.equal(failed.response.status,409)
  assert.match((await failed.response.json()).error,/Konto nicht verfügbar/)
})

test('Kontolöschung erfolgt über Auth und lässt das Profil bei geschützter Historie unangetastet',async()=>{
  const action={type:'deleteAccount',id:'target'}
  const removed=await request(developer,action)
  assert.equal(removed.response.status,200)
  assert.deepEqual(removed.calls,[{removed:'target'}])
  const blocked=await request(developer,action,{failDelete:true})
  assert.equal(blocked.response.status,409)
  assert.match((await blocked.response.json()).error,/nur sperren/)
  assert.deepEqual(blocked.calls,[{removed:'target'}])
})

test('Developer dürfen fremde Test- und Developer-Konten sperren und über Auth entfernen',async()=>{
  for(const target of [{...member,is_test:true},{...developer,id:'other-dev'}]){
    const blocked=await request(developer,{type:'block',id:target.id,blocked:true},{target})
    assert.equal(blocked.response.status,200)
    assert.deepEqual(blocked.calls,[{actor:'me',request:{type:'block',id:target.id,blocked:true}}])
    const deleted=await request(developer,{type:'deleteAccount',id:target.id},{target})
    assert.equal(deleted.response.status,200)
    assert.deepEqual(deleted.calls,[{removed:target.id}])
  }
})

test('Kontrolle übergibt die aktive Organisation und die ID des angemeldeten Admins',async()=>{
  const action={type:'check',org:'a',id:'loan-1'}
  const {response,calls}=await request(admin,action)
  assert.equal(response.status,200)
  assert.deepEqual(calls,[{actor:'me',request:action}])
})

test('Fehlende offene Kontrolle ergibt einen Konflikt, fehlende Berechtigungen verhindern den Schreibzugriff',async()=>{
  const action={type:'check',org:'a',id:'loan-1'}
  const {response}=await request(admin,action,{noOpenCheck:true})
  assert.equal(response.status,409)
  assert.match((await response.json()).error,/Keine offene Kontrolle/)
  for(const actor of [member,{...admin,is_test:true},{...admin,blocked:true}]){
    const denied=await request(actor,action)
    assert.equal(denied.response.status,403)
    assert.deepEqual(denied.calls,[])
  }
})

test('Resend checks permission before mail and only renews after successful delivery request',async()=>{
  const action={type:'resendInvitation',org:'a',id:'invited',expires:'2026-01-01',email:'forged@example.test'}
  const check={actor:'me',request:{...action,type:'checkResend'}}
  const renew={actor:'me',request:action}
  assert.deepEqual((await request(admin,action)).calls,[check,renew])
  const sent=await request(admin,action,{unconfirmed:true})
  assert.equal(sent.response.status,200)
  assert.equal(sent.calls[1].email,'existing@example.test')
  assert.deepEqual(sent.calls[2],renew)
  const failed=await request(admin,action,{unconfirmed:true,failInvite:true})
  assert.equal(failed.response.status,409)
  assert.equal(failed.calls.length,2)
  assert.deepEqual((await request(admin,{...action,org:'b'},{unconfirmed:true})).calls,[])
})
