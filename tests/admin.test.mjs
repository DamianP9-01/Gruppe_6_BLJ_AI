import { test } from 'node:test'
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'

// Run the actual Edge handler with simulated Auth and PostgREST, without network access.
let handler
globalThis.Deno = {
  env:{get:key=>key==='SUPABASE_URL'?'https://local.example.test':undefined},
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
const create={type:'createTest',role:'admin',email:'ignored@example.org',password:'ignored'}
async function request(actor,action,failProfile=false){
  const calls=[]
  globalThis.mockDb={
    auth:{
      getUser:async()=>({data:{user:{id:'me'}}}),
      admin:{
        createUser:async input=>{
          calls.push(input)
          return {data:{user:{id:'generated'}}}
        },
        deleteUser:async id=>{calls.push({removed:id});return {}}
      }
    },
    async rpc(name,{actor,request}){
      assert.equal(name,'manage')
      assert.equal(actor,'me')
      const {id,org}=request
      calls.push({id,org,name:request.name})
      if(request.type==='deleteOrganisation'||id==='NEW'||id==='existing') return {}
      return {error:{code:'P0001',message:id==='USED'?'Nur deaktivieren':'Nicht gefunden'}}
    },
    from:table=>({
      select(){return this},
      eq(column,value){this[column]=value;return this},
      async maybeSingle(){
        if(table==='profiles'&&this.email==='existing@example.test') return {data:{id:'existing'}}
        return {data:null}
      },
      update(fields){calls.push(fields);return this},
      async single(){
        if(table==='organisations') return {data:{id:this.id}}
        if(table==='memberships') return {data:this.org==='a'?{role:actor.role,state:'active'}:null}
        if(this.id==='archived') return {data:{email:'anonymous@deleted.invalid'}}
        if(this.id==='me') return {data:actor}
        return {error:failProfile || this.id!=='generated' || this.is_test!==true}
      }
    })
  }
  const response=await handler(new Request('http://localhost/',{
    method:'POST',headers:{authorization:'Bearer mock'},body:JSON.stringify(action)
  }))
  return {response,calls}
}

test('Edge rejects blocked developers, regular admins, test admins and forged roles',async()=>{
  const admin={...developer,is_developer:false}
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
  const action={type:'deleteOrganisation',org:'a',name:'Werkstatt',devices:2}
  for(const actor of [{...developer,is_developer:false},{...developer,blocked:true},{...developer,is_test:true}]){
    const {response,calls}=await request(actor,action)
    assert.equal(response.status,403)
    assert.deepEqual(calls,[])
  }
  for(const change of [{name:''},{org:null},{devices:-1},{devices:undefined}])
    assert.equal((await request(developer,{...action,...change})).response.status,400)
  assert.equal((await request(developer,action)).response.status,200)
})

test('Edge limits device removal to active admins and checks the confirmed ID and name',async()=>{
  const admin={...developer,is_developer:false}
  const action={type:'deleteDevice',org:'a',id:'NEW',name:'Kamera'}
  for(const actor of [{...admin,is_test:true},{...developer,blocked:true},{role:'office'},{role:'student'}]){
    const {response,calls}=await request(actor,action)
    assert.equal(response.status,403)
    assert.deepEqual(calls,[])
  }
  for(const actor of [admin,developer]){
    const {response,calls}=await request(actor,action)
    assert.equal(response.status,200)
    assert.deepEqual(calls,[{org:'a',id:'NEW',name:'Kamera'}])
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
    assert.equal(calls[1].role,role)
    assert.match(calls[1].name,/^Test-/)
  }
})

test('Edge removes incomplete test accounts without exposing their password',async()=>{
  const {response,calls}=await request(developer,create,true)
  assert.equal(response.status,500)
  assert.deepEqual(calls.at(-1),{removed:'generated'})
  assert.equal((await response.json()).password,undefined)
})

test('Existing accounts receive a membership invitation only within the admin organisation',async()=>{
  const actor={...developer,is_developer:false}
  const invite={type:'invite',role:'office',org:'a',name:'Test',email:'existing@example.test',id:'forged'}
  const result=await request(actor,invite)
  assert.equal(result.response.status,200)
  assert.deepEqual(result.calls,[{id:'existing',org:'a',name:'Test'}])
  for(const change of [{org:'b'},{role:'admin'},{type:'block'},{type:'deleteAccount'},{type:'promote'}]){
    const denied=await request(actor,{...invite,...change})
    assert.equal(denied.response.status,403)
    assert.deepEqual(denied.calls,[])
  }
})

test('Edge restricts granting and revoking admin rights to developers',async()=>{
  const admin={...developer,is_developer:false}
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
