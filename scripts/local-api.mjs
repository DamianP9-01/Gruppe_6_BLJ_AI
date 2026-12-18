// Loaded exclusively by the loopback test server.
import {demoWrite,testLoad} from '../src/demo.ts'

export const demo=false
const login='local-test-email'
const current=()=>sessionStorage.getItem(login)??'dev@example.test'
const bar=document.createElement('div')
bar.style.cssText='background:#10304b;color:white;display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:8px 16px;padding:9px 16px;font-size:13px'
bar.innerHTML='<strong>Lokaler Test · Beispieldaten</strong><select aria-label="Testkonto wechseln" style="width:min(100%,320px);font-size:14px;margin:0;padding:7px 10px"></select>'
document.body.prepend(bar)
const select=bar.querySelector('select')
select.onchange=()=>{
  sessionStorage.setItem(login,select.value)
  location.assign('/')
}
const names={
  'dev@example.test':'Developer',
  'anika@demo.test':'Admin · Mediamatik',
  'lea@demo.test':'Geschäftsstelle',
  'max@demo.test':'Lernender · Mediamatik'
}
function update(accounts){
  select.replaceChildren(...accounts.map(({email,name})=>new Option(names[email]?name+' · '+names[email]:name+' · '+email,email)))
  select.value=current()
}
update(Object.keys(names).map(email=>({email,name:email.split('@')[0]})))
async function request(fields){
  const response=await fetch('/local-test',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({email:current(),...fields})})
  const json=await response.json()
  if(!response.ok) throw Error(json.error||'Lokaler Testserver nicht erreichbar.')
  return json
}
export async function load(){
  if(!current())return null
  const selected=new URLSearchParams(location.search).get('org')||sessionStorage.getItem('org-'+current())
  const {accounts,data}=await request({selected})
  update(accounts)
  if(data.me.org)sessionStorage.setItem('org-'+current(),data.me.org)
  return data.me.is_test?testLoad(data.me):data
}
export async function write(me,action){
  if(me.is_test)return demoWrite(me,action)
  const result=await request({action:{...action,org:action.org||me.org}})
  if(action.type==='createTest')return result
}
export async function signOut(){sessionStorage.setItem(login,'')}
export async function signIn(email){
  if(![...select.options].some(o=>o.value===email))throw Error('Wähle ein Testkonto oben in der Liste.')
  sessionStorage.setItem(login,email)
}
export async function openInvitation(){return null}
