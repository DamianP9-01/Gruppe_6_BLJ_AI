import { availability, canCancel, mayManage, roles, validId, type Action, type Inventory, type Profile } from './model.ts'
import { testDomain } from '../supabase/functions/admin/accounts.ts'

export const accounts: Profile[] = [
  {id:'max', name:'Max Keller', email:'max@demo.test', role:'student', blocked:false},
  {id:'lea', name:'Lea Meier', email:'lea@demo.test', role:'office', blocked:false},
  {id:'anika', name:'Anika Frei', email:'anika@demo.test', role:'admin', blocked:false}
]
export const demoPassword = 'Material2026Demo'
export function sample(): Inventory {
  return {
    profiles: structuredClone(accounts),
    devices: [
      {id:'CAM-001', name:'Canon EOS R6', kind:'camera', description:'Spiegellose Vollformatkamera mit 24–105 mm Objektiv, Akku, Ladegerät und SD-Karte.', active:true, image:''},
      {id:'LAP-002', name:'MacBook Pro 14″', kind:'laptop', description:'14-Zoll-Notebook für Videoschnitt und Bildbearbeitung. Netzteil und Ladekabel liegen bei.', active:true, image:''},
      {id:'MIC-003', name:'Shure MV7', kind:'mic', description:'Dynamisches Mikrofon für Podcasts und Sprachaufnahmen mit Tischständer und USB-Kabel.', active:true, image:''},
      {id:'STA-004', name:'Manfrotto 055', kind:'tripod', description:'Höhenverstellbares Dreibeinstativ mit Kugelkopf, Schnellwechselplatte und Tragetasche.', active:true, image:''},
      {id:'DRO-005', name:'Kameradrohne', kind:'drone', description:'Drohne mit Fernsteuerung, Akku und Ladegerät.', active:true, image:''},
      {id:'KOP-006', name:'Studiokopfhörer', kind:'headphones', description:'Geschlossener Kopfhörer mit Audiokabel und Klinkenadapter.', active:true, image:''},
      {id:'OBJ-007', name:'Zoomobjektiv', kind:'lens', description:'Zoomobjektiv mit Schutzdeckeln und Transporttasche.', active:true, image:''}
    ],
    loans: [{id:'initial', device_id:'LAP-002', user_id:'max', started:new Date(Date.now()-3600000).toISOString(), due:null, returned:null, checked:null}],
    reservations: []
  }
}

// Older browser inventories can contain the original Developer and invited Developers.
function demoProfile(p: Profile) {
  return p.id !== 'dev' && !p.is_developer && Object.hasOwn(roles,p.role)
}

export function member(db: Inventory, id: string) {
  const user = db.profiles.find(p => p.id === id)
  if (!user || user.blocked || !demoProfile(user)) throw Error('Dieses Konto ist gesperrt oder nicht vorhanden.')
  return user
}

// Mutate a fresh copy only. Storage is committed after all checks pass.
export function apply(db: Inventory, id: string, a: Action, time = Date.now()) {
  const user = member(db,id)
  const now = new Date(time).toISOString()
  const uid = () => crypto.randomUUID()
  if ('device' in a) {
    const item = db.devices.find(d => d.id === a.device)
    if (!item) throw Error('Gerät nicht gefunden.')
    const {loan, mine, next, free} = availability(db,item,id,time)
    if (a.type === 'return') {
      if (!mine || !loan) throw Error('Keine eigene Ausleihe gefunden.')
      loan.returned = now
    } else if (a.type === 'cancelReservation') {
      const slot = db.reservations.find(r => r.id === a.id && r.device_id === item.id)
      if (!slot || slot.cancelled_at || Date.parse(slot.ends) <= time || !canCancel(user,slot))
        throw Error('Diese Reservation kann nicht storniert werden.')
      slot.cancelled_at = now
      if (loan?.due === slot.starts)
        loan.due = availability(db,item,id,time).next?.starts ?? null
    } else if (a.type === 'borrow') {
      if (!free) throw Error('Das Gerät ist inzwischen vergeben oder inaktiv.')
      db.loans.push({id:uid(), device_id:item.id, user_id:id, started:now, due:next?.starts ?? null, returned:null, checked:null})
    } else if (a.type === 'reserve') {
      if (user.role === 'student' || !item.active) throw Error('Reservation nicht erlaubt.')
      const start = Date.parse(a.starts), end = Date.parse(a.ends)
      if (!(start >= time && end > start)) throw Error('Wähle einen zukünftigen Zeitraum mit gültiger Endzeit.')
      if (db.reservations.some(r => !r.cancelled_at && r.device_id === item.id && Date.parse(r.starts) < end && Date.parse(r.ends) > start))
        throw Error('Dieser Zeitraum ist bereits reserviert.')
      db.reservations.push({id:uid(), device_id:item.id, user_id:id, starts:a.starts, ends:a.ends})
      if (loan && (!loan.due || Date.parse(loan.due) > start)) loan.due = a.starts
    }
    return
  }
  if (user.role !== 'admin') throw Error('Admin-Rechte erforderlich.')
  switch (a.type) {
    case 'save': {
      const index = db.devices.findIndex(d => d.id === a.item.id)
      if (!validId.test(a.item.id) || !a.item.name.trim()) throw Error('Name oder ID ungültig.')
      if (a.create && index !== -1) throw Error('Diese ID ist bereits vergeben.')
      if (!a.create && index === -1) throw Error('Gerät nicht gefunden.')
      if (a.create) db.devices.push(a.item)
      else db.devices[index] = a.item
      break
    }
    case 'deleteDevice': {
      const index = db.devices.findIndex(d => d.id === a.id && d.name === a.name)
      if (index === -1) throw Error('Gerät wurde geändert oder bereits gelöscht.')
      if (db.loans.some(l=>l.device_id===a.id) || db.reservations.some(r=>r.device_id===a.id))
        throw Error('Geräte mit Ausleihen oder Reservationen kannst du nur deaktivieren.')
      db.devices.splice(index,1)
      break
    }
    case 'check': {
      const loan = db.loans.find(l => l.id === a.id && l.returned && !l.checked)
      if (!loan) throw Error('Keine offene Kontrolle.')
      loan.checked = now
      loan.checked_by = id
      break
    }
    case 'block': {
      const target = db.profiles.find(p => p.id === a.id)
      if (!target || id === a.id || !mayManage(user,target)) throw Error('Konto kann nicht geändert werden.')
      target.blocked = a.blocked
      break
    }
    case 'deleteAccount': {
      const index = db.profiles.findIndex(p => p.id === a.id)
      if (index === -1 || id === a.id || !mayManage(user,db.profiles[index])) throw Error('Konto kann nicht gelöscht werden.')
      if (db.loans.some(l => l.user_id === a.id || l.checked_by === a.id) ||
          db.reservations.some(r => r.user_id === a.id))
        throw Error('Dieses Konto hat Ausleihen, Reservationen oder Kontrollen. Du kannst es sperren.')
      db.profiles.splice(index,1)
      break
    }
    case 'changeRole': {
      const target=db.profiles.find(p=>p.id===a.id)
      if (!target || id===a.id || !mayManage(user,target) || target.role!==a.previous ||
          (a.role!=='student' && a.role!=='office')) throw Error('Rolle kann nicht geändert werden.')
      target.role=a.role
      break
    }
    case 'createOrganisation':
    case 'deleteOrganisation':
      throw Error('Organisationen sind in der Demo nicht verfügbar.')
    case 'createTest':
      throw Error('Testkonten sind in der Demo nicht verfügbar.')
    case 'invite': {
      const email = a.email.trim().toLowerCase()
      if (a.role === 'developer' || !Object.hasOwn(roles,a.role) || !a.name.trim() ||
          email === 'dev@demo.test' || email.endsWith(testDomain) || db.profiles.some(p => p.email === email))
        throw Error('Ungültige Angaben oder E-Mail bereits vergeben.')
      db.profiles.push({id:uid(), name:a.name, email, role:a.role, blocked:false})
    }
  }
}

const key = 'material-demo-v1'
const loginKey = key + '-login'
export function restartDemo() {
  localStorage.setItem(key, JSON.stringify(sample()))
  localStorage.setItem(loginKey, 'max')
}
function read(): Inventory {
  const raw = localStorage.getItem(key)
  if (raw) {
    const data: Inventory = JSON.parse(raw)
    data.profiles = data.profiles.filter(demoProfile)
    return data
  }
  const data = sample()
  localStorage.setItem(key,JSON.stringify(data))
  return data
}
export function who() { return localStorage.getItem(loginKey) ?? 'max' }
export function demoAccounts() { return read().profiles.filter(p => !p.blocked) }
export function demoLoad() {
  const data = read()
  const id = who()
  if (!data.profiles.some(p => p.id === id)) {
    demoLogout()
    return null
  }
  const me = member(data,id)
  return me.is_test ? testLoad(me) : { ...data, me }
}
export function demoLogin(email: string, password: string) {
  const data = read()
  const user = data.profiles.find(p => p.email === email)
  if (!user || password !== demoPassword) throw Error('E-Mail oder Passwort stimmt nicht.')
  localStorage.setItem(loginKey,member(data,user.id).id)
}
export function demoLogout() { localStorage.setItem(loginKey,'') }
// All test roles in this browser share a sample inventory, separate from the demo login list.
const testKey = 'material-test-v1'
export function testLoad(me: Profile) {
  const raw = localStorage.getItem(testKey)
  const data: Inventory = raw ? JSON.parse(raw) : sample()
  data.profiles = data.profiles.filter(p => p.id !== me.id && demoProfile(p))
  data.profiles.push(me)
  return { ...data, me }
}
export async function demoWrite(me: Profile, action: Action) {
  const storageKey = me.is_test ? testKey : key
  const commit = () => {
    const data = me.is_test ? testLoad(me) : read()
    apply(data,me.id,action)
    localStorage.setItem(storageKey,JSON.stringify(data))
    return undefined
  }
  if (!navigator.locks) return commit()
  const save = () => navigator.locks.request(storageKey,commit)
  if (action.type !== 'borrow') return save()

  // Ein zweiter Tab kann direkt nach der Freigabe noch den alten localStorage-Stand sehen.
  // Gleichzeitige Ausleihen desselben Geräts deshalb nicht in die Schreibwarteschlange stellen.
  return navigator.locks.request(storageKey + ':borrow:' + action.device, {ifAvailable:true}, lock => {
    if (!lock) throw Error('Dieses Gerät wird gerade in einem anderen Tab ausgeliehen.')
    return save()
  })
}
