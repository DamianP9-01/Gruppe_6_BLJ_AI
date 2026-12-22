import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, member, sample } from '../src/demo.ts'
import { availability, scanId } from '../src/model.ts'

const time = Date.parse('2026-12-20T08:30:00Z')
const at = (minutes)=>new Date(time+60000*minutes).toISOString()
const device='CAM-001'
const borrow={type:'borrow',device}
const back={type:'return',device}
const slot=(from,to)=>({type:'reserve',device,starts:at(from),ends:at(to)})
const status=(db,user='max',minutes=0)=>availability(db,db.devices[0],user,time+60000*minutes)

test('Double checkout and third-party return are rejected',()=>{
  const db=sample()
  apply(db,'max',borrow,time)
  assert.equal(status(db).loan.due,null)
  assert.throws(()=>apply(db,'lea',borrow,time))
  assert.throws(()=>apply(db,'anika',back,time))
  assert.equal(status(db).mine,true)
})
test('Return releases immediately and inspection stays tied to that loan',()=>{
  const db=sample()
  apply(db,'max',borrow,time)
  const loan=status(db).loan
  apply(db,'max',back,time)
  assert.ok(status(db).free)
  apply(db,'lea',borrow,time)
  const inspect={type:'check',id:loan.id}
  assert.throws(()=>apply(db,'lea',inspect,time))
  apply(db,'anika',inspect,time)
  assert.equal(loan.checked,at(0))
  assert.ok(status(db,'lea').mine)
  assert.throws(()=>apply(db,'anika',inspect,time))
})
test('Only office and admin may reserve, adjacent intervals are valid',()=>{
  const db=sample()
  assert.throws(()=>apply(db,'max',slot(5,10),time))
  for(const [a,b] of [[-5,4],[3,3],[8,2]]) assert.throws(()=>apply(db,'lea',slot(a,b),time))
  apply(db,'lea',slot(5,10),time)
  for(const [a,b] of [[4,6],[9,11],[5,10],[1,12],[6,8]]) assert.throws(()=>apply(db,'anika',slot(a,b),time))
  apply(db,'anika',slot(10,15),time)
  assert.ok(status(db,'lea',5).free)
  assert.equal(status(db,'lea',10).free,false)
  assert.throws(()=>apply(db,'max',borrow,time+5*60000))
  apply(db,'lea',borrow,time+5*60000)
  assert.equal(status(db,'lea',5).loan.due,at(10))
})
test('A new earlier reservation shortens the deadline without auto-return',()=>{
  const db=sample()
  apply(db,'lea',slot(20,30),time)
  apply(db,'max',borrow,time)
  assert.equal(status(db).loan.due,at(20))
  apply(db,'lea',slot(5,10),time)
  assert.equal(status(db).loan.due,at(5))
  assert.equal(status(db,'max',45).mine,true)
  assert.throws(()=>apply(db,'lea',borrow,time+6*60000))
  apply(db,'max',back,time+6*60000)
  assert.equal(status(db,'max',6).free,false)
  assert.equal(status(db,'lea',6).free,true)
})
test('Cancellation releases the slot and restores the next deadline without losing history',()=>{
  const db=sample()
  apply(db,'max',borrow,time)
  apply(db,'lea',slot(5,10),time)
  apply(db,'anika',slot(20,30),time)
  const cancel={type:'cancelReservation',device,id:db.reservations[0].id}
  const later={...cancel,id:db.reservations[1].id}
  assert.throws(()=>apply(db,'max',cancel,time))
  assert.throws(()=>apply(db,'lea',later,time))
  assert.throws(()=>apply(db,'lea',{...cancel,device:'LAP-002'},time))
  assert.throws(()=>apply(db,'lea',cancel,time+600000))
  apply(db,'lea',cancel,time)
  assert.throws(()=>apply(db,'lea',cancel,time))
  assert.equal(status(db).loan.due,at(20))
  apply(db,'lea',slot(5,10),time)
  apply(db,'anika',later,time)
  assert.equal(status(db).loan.due,at(5))
  apply(db,'anika',{...cancel,id:db.reservations[2].id},time+300000)
  assert.equal(status(db,'max',5).loan.due,null)
  assert.equal(status(db,'max',5).current,undefined)
  assert.ok(db.reservations.every(r=>r.cancelled_at))
})
test('Admin can deactivate a loaned item, borrower can still return it',()=>{
  const db=sample()
  const change={type:'save',create:false,item:{...db.devices[0],active:false}}
  assert.throws(()=>apply(db,'lea',change,time))
  assert.throws(()=>apply(db,'anika',{...change,create:true},time))
  apply(db,'max',borrow,time)
  apply(db,'anika',change,time)
  apply(db,'max',back,time)
  assert.throws(()=>apply(db,'max',borrow,time))
  assert.throws(()=>apply(db,'lea',slot(10,20),time))
})
test('Admins can remove unused devices only, including inactive devices',()=>{
  const db=sample()
  const remove={type:'deleteDevice',id:device,name:db.devices[0].name}
  for(const user of ['max','lea']) assert.throws(()=>apply(db,user,remove),/Admin/)
  assert.throws(()=>apply(db,'anika',{...remove,name:'Alter Name'}),/geändert/)
  db.devices[0].active=false
  apply(db,'anika',remove)
  assert.ok(!db.devices.some(d=>d.id===device))
  assert.throws(()=>apply(db,'anika',remove),/gelöscht/)
  assert.throws(()=>apply(db,'max',borrow,time),/nicht gefunden/)
})
test('Loan history, inspections and past reservations prevent device deletion',()=>{
  const db=sample()
  const remove={type:'deleteDevice',id:device,name:db.devices[0].name}
  apply(db,'max',borrow,time)
  assert.throws(()=>apply(db,'anika',remove),/deaktivieren/)
  apply(db,'max',back,time)
  const loan=db.loans.find(l=>l.device_id===device)
  apply(db,'anika',{type:'check',id:loan.id},time)
  assert.throws(()=>apply(db,'anika',remove),/deaktivieren/)
  const reserved=sample()
  apply(reserved,'lea',slot(5,10),time)
  assert.throws(()=>apply(reserved,'anika',remove,time+11*60000),/deaktivieren/)
})
test('Invitations and block status are admin-only and blocked accounts cannot act',()=>{
  const db=sample()
  const invite={type:'invite',name:'Demo',role:'office',email:'office@demo.test'}
  const block={type:'block',id:'max',blocked:true}
  assert.throws(()=>apply(db,'lea',invite,time))
  assert.throws(()=>apply(db,'max',block,time))
  assert.throws(()=>apply(db,'anika',{...block,id:'anika'},time))
  apply(db,'anika',invite,time)
  assert.throws(()=>apply(db,'anika',invite,time))
  apply(db,'anika',block,time)
  assert.throws(()=>member(db,'max'))
  assert.throws(()=>apply(db,'max',borrow,time))
  apply(db,'anika',{...block,blocked:false},time)
  apply(db,'max',borrow,time)
})
test('Only active admins can delete another account and invite the same address again',()=>{
  const db=sample()
  const invite={type:'invite',name:'Tippfehler',role:'student',email:'neu@demo.test'}
  apply(db,'anika',invite)
  const id=db.profiles.at(-1).id
  const remove={type:'deleteAccount',id}
  for(const actor of ['max','lea']) assert.throws(()=>apply(db,actor,remove),/Admin/)
  assert.throws(()=>apply(db,'anika',{...remove,id:'anika'}))
  member(db,'anika').blocked=true
  assert.throws(()=>apply(db,'anika',remove),/gesperrt/)
  db.profiles.find(p=>p.id==='anika').blocked=false
  apply(db,'anika',{type:'block',id,blocked:true})
  apply(db,'anika',remove)
  assert.throws(()=>apply(db,'anika',remove))
  apply(db,'anika',invite)
  assert.notEqual(db.profiles.at(-1).id,id)
  assert.throws(()=>member(db,id))
})
test('Loans, inspections and past reservations prevent account deletion',()=>{
  const db=sample()
  const remove=id=>apply(db,'anika',{type:'deleteAccount',id})
  assert.throws(()=>remove('max'),/sperren/)
  apply(db,'lea',slot(1,2),time)
  assert.throws(()=>remove('lea'),/sperren/)
  apply(db,'max',{type:'return',device:'LAP-002'},time)
  apply(db,'anika',{type:'invite',name:'Test',email:'test@demo.test',role:'admin'})
  const inspector=db.profiles.at(-1).id
  apply(db,inspector,{type:'check',id:'initial'},time)
  assert.throws(()=>remove('max'),/sperren/)
  assert.throws(()=>remove(inspector),/nicht gelöscht/)
  assert.throws(()=>apply(db,'anika',{type:'block',id:inspector,blocked:true}),/nicht geändert/)
  // Even after a role change, the inspection still protects the former admin.
  member(db,inspector).role='office'
  assert.throws(()=>remove(inspector),/sperren/)
  assert.equal(db.profiles.length,4)
})
test('Demo admins can change regular roles but cannot grant or revoke admin rights',()=>{
  const db=sample()
  const change={type:'changeRole',id:'max',role:'office',previous:'student'}
  apply(db,'anika',change)
  assert.equal(member(db,'max').role,'office')
  assert.throws(()=>apply(db,'anika',change))
  assert.throws(()=>apply(db,'anika',{...change,previous:'office',role:'admin'}))
  assert.throws(()=>apply(db,'anika',{...change,previous:'office',role:'developer'}))
  db.profiles.push({...member(db,'anika'),id:'another'})
  assert.throws(()=>apply(db,'anika',{...change,id:'another',previous:'admin'}))
  assert.throws(()=>apply(db,'lea',{...change,previous:'office',role:'student'}))
})

test('Demo rejects Developer accounts, invitations and test provisioning',()=>{
  const db=sample()
  assert.deepEqual(db.profiles.map(p=>p.role),['student','office','admin'])
  const create={type:'createTest',role:'admin'}
  const invite={type:'invite',role:'developer',email:'new@demo.test',name:'New'}
  db.profiles.push({...db.profiles[2],id:'legacy',is_developer:true})
  for(const id of ['max','lea','anika','dev','legacy']){
    assert.throws(()=>apply(db,id,create))
    assert.throws(()=>apply(db,id,invite))
  }
  assert.throws(()=>apply(db,'legacy',borrow))
  for(const email of ['dev@demo.test','x@demo.example.test']){
    assert.throws(()=>apply(db,'anika',{...invite,role:'admin',email}))
  }
  for(const id of ['legacy','test']){
    if(id==='test') db.profiles.push({...db.profiles[2],id,is_test:true})
    assert.throws(()=>apply(db,'anika',{type:'block',id,blocked:true}))
    assert.throws(()=>apply(db,'anika',{type:'deleteAccount',id}))
  }
})
test('Scanner accepts inventory numbers and first-party device links',()=>{
  const origin='https://material.example'
  for(const value of [' cam-001 ',origin+'/?geraet=CAM-001']) assert.equal(scanId(value,origin),device)
  for(const value of ['','../CAM-001','https://other.example/?geraet=CAM-001',origin+'/?geraet=xx%2Fxx'])
    assert.equal(scanId(value,origin),'')
})
