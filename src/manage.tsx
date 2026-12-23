import { useState, type FormEvent } from 'react'
import { archiveDomain, kinds, kindLabels, roles, roleLabel, mayManage, canCancel, type Device, type Profile, type Role, type Action, type Snapshot } from './model'
import { Icon, date, Deadline, defaultImage, Label, Modal, Picture, Status } from './ui'
import { demo } from './api'

export type Controls = {
  data: Snapshot
  run:(action:Action,message:string)=>void
  disabled:boolean
}
const empty:Device={id:'',name:'',description:'',kind:'camera',image:'',active:true}

function field(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const fields=new FormData(e.currentTarget)
  return (name:string)=>String(fields.get(name)??'').trim()
}

function Editor({item,run,disabled}:Controls & {item:Device}){
  const [kind,setKind]=useState(item.kind)
  return <form className="stack" onSubmit={e=>{
    const value=field(e)
    run({type:'save',create:!item.id,item:{
      id:value('id').toUpperCase(), name:value('name'),kind,
      description:value('description'),image:value('image'),active:!!value('active')
    }},'Gerät gespeichert')
  }}>
    <label>Geräte-ID<input required name="id" readOnly={!!item.id} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]{0,39}" maxLength={40} defaultValue={item.id} placeholder="CAM-005"/></label>
    <label>Gerätename<input name="name" defaultValue={item.name} required maxLength={90}/></label>
    <div className="line">
      <label className="grow min-w-0">Kategorie
        <select name="kind" value={kind} onChange={e=>setKind(e.target.value as Device['kind'])}>
          {Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          {!(item.kind in kinds)&&<option value={item.kind}>{kindLabels[item.kind]}</option>}
        </select>
      </label>
      <img className="product w-24 h-16" src={defaultImage(kind)} alt={'Standardbild für '+kindLabels[kind]}/>
    </div>
    <label>Beschreibung<textarea name="description" defaultValue={item.description} maxLength={1500}/></label>
    <label>Bild-URL (optional)<input name="image" type="url" pattern="https://.+" defaultValue={item.image} placeholder="https://…"/></label>
    <label className="flex items-center gap-3"><input name="active" type="checkbox" defaultChecked={item.active}/>Zur Ausleihe freigegeben</label>
    <button disabled={disabled} className="primary">Speichern</button>
  </form>
}
export type Sheet = {kind:'edit'|'label';item:Device}|{kind:'invite'}|{kind:'test'}
export function AdminSheet({sheet,...props}:Controls & {sheet:Sheet}){
  if(sheet.kind==='edit') return <Editor {...props} item={sheet.item}/>
  if(sheet.kind==='label') return <Label item={sheet.item} org={props.data.me.org || 'demo'} name={props.data.organisations?.find(o=>o.id===props.data.me.org)?.name}/>
  const me=props.data.me
  if(sheet.kind==='test') return me.is_developer ? <form className="stack" onSubmit={e=>{
    const v=field(e)
    props.run({type:'createTest',role:v('role') as Role},'Testkonto erstellt')
  }}>
    <p>Du erhältst eine Anmeldeadresse und ein Passwort. Das Konto ist sofort aktiv und braucht keine E-Mail-Bestätigung.</p>
    <label>Testrolle<select name="role">{Object.entries(roles).map(([k,v])=><option key={k} value={k}>Test-{v}</option>)}</select></label>
    <small>Alle Testrollen teilen sich die Beispieldaten in diesem Browser. Das echte Inventar bleibt unverändert.</small>
    <button disabled={props.disabled} className="primary">Testkonto erstellen</button>
  </form> : null
  const simulated=demo || me.is_test
  return <form className="stack" onSubmit={e=>{
    const v=field(e)
    props.run({type:'invite',org:v('org')||undefined,email:v('email').toLowerCase(),role:v('role') as Role|'developer',name:v('name')},
      simulated?'Demokonto angelegt. Es wurde keine E-Mail versendet.':'Einladung erstellt')
  }}>
    {props.data.organisations&&<label>Organisation<select name="org" required defaultValue={me.org}>
      {props.data.organisations.filter(o=>o.role==='admin').map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
    </select></label>}
    <label>Vor- und Nachname<input name="name" required maxLength={90}/></label>
    <label>E-Mail<input name="email" type="email" required/></label>
    <label>Rolle<select name="role">{Object.entries(roles).filter(([key])=>key!=='admin'||me.is_developer||simulated).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      {me.is_developer&&<option value="developer">Developer</option>}</select></label>
    <button disabled={props.disabled} className="primary">{simulated?'Demokonto anlegen':'Einladung senden'}</button>
  </form>
}

function MemberRole({profile,developer,run,disabled}:Pick<Controls,'run'|'disabled'> & {profile:Profile;developer:boolean}){
  const [role,setRole]=useState(profile.role)
  const changed=role!==profile.role
  return <div className="member-role">
    <label>Rolle
      <select aria-label={'Rolle von '+profile.name} value={role} disabled={disabled}
        onChange={e=>setRole(e.target.value as Role)}>
        {Object.entries(roles).filter(([key])=>key!=='admin'||developer)
          .map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    {changed&&<div className="member-actions">
      <button className="primary" disabled={disabled} onClick={()=>
        run({type:'changeRole',id:profile.id,previous:profile.role,role},'Rolle geändert')}>Speichern</button>
      <button className="outline" disabled={disabled} onClick={()=>setRole(profile.role)}>Abbrechen</button>
    </div>}
  </div>
}

export function Dashboard({data,run,disabled,show,manageOrganisations,members}:Controls & {show:(s:Sheet)=>void;manageOrganisations:()=>void;members:boolean}){
  const [confirmation,setConfirmation]=useState<{action:Action;title:string;detail:string;message:string}|null>(null)
  const [globalAccounts,setGlobalAccounts]=useState(false)
  const sent=data.sentInvitations??[]
  const profiles=data.me.is_developer&&!globalAccounts
    ? data.profiles.filter(profile=>profile.member||profile.is_developer)
    : data.profiles.filter(profile=>!profile.blocked || !profile.email.endsWith(archiveDomain))
  const [tab,setTab]=useState(members?3:0)
  const [deleteId,setDeleteId]=useState<string|null>(null)
  const [deviceToDelete,setDeviceToDelete]=useState<Device|null>(null)
  const hasBookings=deviceToDelete && (data.loans.some(l=>l.device_id===deviceToDelete.id)
    || data.reservations.some(r=>r.device_id===deviceToDelete.id))
  const cancelDeviceDelete=()=>setDeviceToDelete(null)
  const target=data.profiles.find(p=>p.id===deleteId && p.id!==data.me.id && mayManage(data.me,p))
  const cancelDelete=()=>setDeleteId(null)
  const active=data.loans.filter(l=>!l.returned)
  const pending=data.loans.filter(l=>l.returned&&!l.checked)
  const tabs=['Bestand','Ausleihen','Kontrollen','Konten']
  return <section className="stack">
    <div className="line flex-wrap">
      <div><h1>Admin-Dashboard</h1>
        {data.me.org&&<small>{data.organisations?.find(o=>o.id===data.me.org)?.name} · {roleLabel(data.me)}</small>}
      </div>
      {data.me.is_developer&&<button className="outline" onClick={manageOrganisations}><Icon name="organisation"/>Organisationen verwalten</button>}
    </div>
    <div className="tabs">{tabs.map((t,i)=><button key={t} className={i===tab?'selected':''} onClick={()=>setTab(i)}>{t} <b>{[data.devices,active,pending,profiles][i].length}</b></button>)}</div>
    <div className="line flex-wrap"><h2>{['Geräte','Laufende Ausleihen','Offene Rückgabekontrollen','Benutzerkonten'][tab]}</h2>
      {tab===0&&<button className="primary" onClick={()=>show({kind:'edit',item:empty})}><Icon name="plus"/>Gerät erfassen</button>}
      {tab===3&&<div className="flex flex-wrap gap-2">
        {data.me.is_developer&&<button className="outline" onClick={()=>show({kind:'test'})}><Icon name="plus"/>Testkonto</button>}
        <button className="primary" onClick={()=>show({kind:'invite'})}><Icon name="plus"/>Einladen</button>
      </div>}
    </div>
    {confirmation&&<Modal title={confirmation.title} close={()=>setConfirmation(null)}>
      <p>{confirmation.detail}</p>
      <button className="outline" onClick={()=>setConfirmation(null)}>Abbrechen</button>
      <button className="primary" disabled={disabled} onClick={()=>{
        run(confirmation.action,confirmation.message)
        setConfirmation(null)
      }}>Bestätigen</button>
    </Modal>}
    {tab===0&&data.devices.map(item=><div className="row" key={item.id}><Picture item={item}/>
      <div className="grow"><h3>{item.name}</h3><small>{item.id}</small></div><Status item={item} data={data}/>
      <div className="ms-auto flex flex-wrap items-center justify-end gap-2">
        <button className="outline" onClick={()=>show({kind:'edit',item})}><Icon name="edit"/>Bearbeiten</button>
        <button className="outline" onClick={()=>show({kind:'label',item})}><Icon name="scan"/>QR-Code</button>
        <button className="outline danger" disabled={disabled} onClick={()=>setDeviceToDelete(item)}>Löschen</button>
      </div>
    </div>)}
    {deviceToDelete&&<Modal title={hasBookings?'Gerät kann nicht gelöscht werden':'Gerät löschen?'} close={cancelDeviceDelete}>
      <div><h3>{deviceToDelete.name}</h3><p>{deviceToDelete.id}</p></div>
      {hasBookings?<p>Für dieses Gerät gibt es Ausleihen oder Reservationen. Entferne unter «Bearbeiten» das Häkchen bei «Zur Ausleihe freigegeben», um es zu deaktivieren.</p>
        :<p>Das Gerät wird endgültig aus dem Bestand entfernt. Geräte mit früheren Ausleihen oder Reservationen bleiben geschützt.</p>}
      <button className="outline" onClick={cancelDeviceDelete}>Abbrechen</button>
      {hasBookings?<button className="primary" onClick={()=>{
        cancelDeviceDelete()
        show({kind:'edit',item:deviceToDelete})
      }}>Bearbeiten</button>:<button className="primary danger" disabled={disabled} onClick={()=>{
        cancelDeviceDelete()
        run({type:'deleteDevice',id:deviceToDelete.id,name:deviceToDelete.name},'Gerät gelöscht')
      }}>Endgültig löschen</button>}
    </Modal>}
    {(tab===1||tab===2)&&<>
      {!(tab===1?active:pending).length&&<p className="panel">Keine offenen Einträge.</p>}
      {(tab===1?active:pending).map(l=><div key={l.id} className="row">
        <div className="grow"><h3>{data.devices.find(d=>d.id===l.device_id)?.name} · {l.device_id}</h3>
          <p>{l.borrower||data.profiles.find(p=>p.id===l.user_id)?.name} · {l.returned?'Zurückgegeben am '+date(l.returned):'Seit '+date(l.started)}</p></div>
        {tab===1?<><Deadline due={l.due}/>
          {data.me.org&&<button className="outline" disabled={disabled} onClick={()=>setConfirmation({
            title:'Rückgabe erfassen?',detail:'Ist '+l.device_id+' mit Zubehör zurück? Die Ausleihe von '+l.borrower+' wird beendet.',
            action:{type:'adminReturn',device:l.device_id,id:l.id},message:'Rückgabe erfasst'
          })}>Rückgabe erfassen</button>}</>:<button disabled={disabled} className="primary" onClick={()=>run({type:'check',id:l.id},'Rückgabe kontrolliert')}><Icon name="check"/>Kontrolle bestätigen</button>}
      </div>)}
    </>}
    {tab===3&&data.me.is_developer&&<label className="flex gap-2 items-center">
      <input type="checkbox" checked={globalAccounts} onChange={e=>setGlobalAccounts(e.target.checked)}/>
      Alle Konten einschliesslich Testkonten anzeigen
    </label>}
    {tab===3&&profiles.map(p=>{
      const editable=(p.member||!data.organisations)&&p.id!==data.me.id&&!p.is_developer&&!p.is_test&&mayManage(data.me,p)
      return <div className="row" key={p.id}>
        <div className="grow"><h3>{p.name}</h3><p>{p.email}</p>
          {p.suspended&&<small>Lokal gesperrt</small>}{p.blocked&&<small>Gesperrt</small>}
        </div>
        {editable?<MemberRole key={p.role} profile={p} developer={!!data.me.is_developer} run={run} disabled={disabled}/>:
          <span>{data.me.org&&!p.member&&!p.is_developer&&!p.is_test?'Kein Mitglied':roleLabel(p)}</span>}
        {data.me.is_developer&&!p.member&&!p.is_test&&!p.is_developer&&!p.blocked&&!sent.some(i=>i.id===p.id)&&
          <button className="outline" disabled={disabled} onClick={()=>setConfirmation({
            title:'Als Admin einladen?',detail:p.name+' erhält nach Annahme Admin-Rechte in dieser Organisation.',
            action:{type:'invite',role:'admin',name:p.name,email:p.email,org:data.me.org},message:'Einladung erstellt'
          })}>Als Admin einladen</button>}
        {editable&&p.member&&<div className="member-actions">
          <button className="outline" disabled={disabled} onClick={()=>p.suspended
            ?run({type:'suspend',id:p.id,blocked:false},'Mitglied entsperrt')
            :setConfirmation({title:'Mitglied sperren?',detail:p.name+' verliert hier den Zugriff. Offene Reservationen werden storniert. Ausleihen bleiben offen.',
              action:{type:'suspend',id:p.id,blocked:true},message:'Mitglied gesperrt'})}>{p.suspended?'Entsperren':'Sperren'}</button>
          <button className="outline danger" disabled={disabled} onClick={()=>setConfirmation({
            title:'Mitglied entfernen?',detail:p.name+' verlässt diese Organisation. Offene Reservationen werden storniert. Ausleihen bleiben offen.',
            action:{type:'removeMember',id:p.id},message:'Mitglied entfernt'
          })}>Entfernen</button>
        </div>}
        {(data.me.is_developer||!data.organisations)&&data.me.id!==p.id&&mayManage(data.me,p)&&<div className="member-actions">
          <button className="outline" disabled={disabled} onClick={()=>data.me.is_developer&&!p.blocked?setConfirmation({
            title:'Konto global sperren?',detail:p.name+' verliert überall den Zugriff. Alle offenen Reservationen werden storniert.',
            action:{type:'block',id:p.id,blocked:true},message:'Konto gesperrt'
          }):run({type:'block',id:p.id,blocked:!p.blocked},p.blocked?'Konto entsperrt':'Konto gesperrt')}>{data.me.is_developer?'Global ':''}{p.blocked?'Entsperren':'Sperren'}</button>
          <button className="outline danger" disabled={disabled} onClick={()=>setDeleteId(p.id)}>{data.me.is_developer?'Konto löschen':'Löschen'}</button>
        </div>}
      </div>
    })}
    {tab===3&&data.me.org&&!globalAccounts&&<section className="stack" aria-label="Versendete Einladungen">
      <h2>Einladungen ({sent.length})</h2>
      {!sent.length&&<p className="panel">Keine ausstehenden Einladungen.</p>}
      {sent.map(({id,name,email,role,expires})=>{
        const expired=Date.parse(expires)<=Date.now()
        return <div className="row" key={id}>
          <div className="grow">
            <h3>{name}</h3><p>{email} · {roles[role]}</p>
            <strong className={expired?'late':''}>{expired?'Abgelaufen am ':'Gültig bis '}{date(expires)}</strong>
          </div>
          <div className="member-actions">
            {expired?<><button className="outline" disabled={disabled}
              onClick={()=>run({type:'resendInvitation',id,expires},'Einladung erneut gesendet')}>Erneut senden</button>
              <button className="outline" disabled={disabled} title="Abgelaufene Einladung löschen"
                onClick={()=>run({type:'dismissInvitation',id,expires},'Einladung gelöscht')}>
                <Icon name="check"/>Quittieren</button></>:
              <button className="outline danger" disabled={disabled} onClick={()=>setConfirmation({
                title:'Einladung zurückziehen?',detail:name+' kann dieser Organisation mit dieser Einladung nicht mehr beitreten.',
                action:{type:'withdrawInvitation',id,expires},message:'Einladung zurückgezogen'
              })}>Zurückziehen</button>}
          </div>
        </div>
      })}
    </section>}
    {target&&<Modal title="Konto löschen?" close={cancelDelete}>
      <div><h3>{target.name}</h3><p>{target.email} · {roleLabel(target)}</p></div>
      <p>{target.is_test?'Das Testkonto wird endgültig gelöscht. Die Anmeldung ist danach nicht mehr möglich.':'Das Konto wird endgültig gelöscht. Der Einladungslink wird ungültig. Danach kannst du die Person erneut einladen.'}</p>
      <p>Konten mit Ausleihen, Reservationen oder Rückgabekontrollen kannst du nur sperren.</p>
      <button className="outline" onClick={cancelDelete}>Abbrechen</button>
      <button className="primary danger" disabled={disabled} onClick={()=>{
        cancelDelete()
        run({type:'deleteAccount',id:target.id},'Konto gelöscht')
      }}>Endgültig löschen</button>
    </Modal>}
  </section>
}

function localTime(ms:number) {
  return new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16)
}
export function Reservations({data,run,disabled,initial}:Controls & {initial:string}){
  const items=data.devices.filter(d=>d.active)
  const [selectedId,setSelectedId]=useState(initial||items[0]?.id||'')
  const device=items.some(d=>d.id===selectedId)?selectedId:''
  const [start]=useState(()=>Math.ceil((Date.now()+60000)/900000)*900000)
  const [cancelId,setCancelId]=useState<string|null>(null)
  const list=data.reservations.filter(r=>!r.cancelled_at && Date.parse(r.ends)>Date.now() &&
    (r.device_id===device||r.user_id===data.me.id||(data.me.role==='admin'&&!items.some(d=>d.id===r.device_id))))
    .sort((a,b)=>Date.parse(a.starts)-Date.parse(b.starts))
  const target=list.find(r=>r.id===cancelId && canCancel(data.me,r))
  const close=()=>setCancelId(null)
  return <section className="narrow stack"><h1>Reservationen</h1>
    <form className="stack panel" onSubmit={e=>{
      const v=field(e)
      if(disabled||!device) return
      run({type:'reserve',device,starts:new Date(v('starts')).toISOString(),ends:new Date(v('ends')).toISOString()},'Reservation gespeichert')
    }}>
      <label>Gerät<select value={device} onChange={e=>setSelectedId(e.target.value)} required>
        {!device&&items.length>0&&<option value="" disabled>Gerät neu auswählen</option>}
        {items.map(d=><option key={d.id} value={d.id}>{d.name} · {d.id}</option>)}
      </select></label>
      <label>Von<input name="starts" type="datetime-local" defaultValue={localTime(start)} required/></label>
      <label>Bis<input name="ends" type="datetime-local" defaultValue={localTime(start+3600000)} required/></label>
      <small>Ortszeit deines Geräts ({Intl.DateTimeFormat().resolvedOptions().timeZone})</small>
      <button disabled={disabled||!device} className="primary"><Icon name="calendar"/>Jetzt reservieren</button>
    </form>
    <h2>Belegung und eigene Reservationen</h2>
    {!list.length&&<p>Keine anstehenden Reservationen.</p>}
    {list.map(r=><div key={r.id} className="panel"><h3>{r.device_id} · {r.user_id===data.me.id?'Für dich reserviert':'Belegt'}</h3>
      <p>{date(r.starts)} – {date(r.ends)}</p>
      {canCancel(data.me,r)&&<button className="outline danger" disabled={disabled} onClick={()=>setCancelId(r.id)}>Stornieren</button>}
    </div>)}
    {target&&<Modal title="Reservation stornieren?" close={close}>
      <strong>{target.device_id} · {data.devices.find(d=>d.id===target.device_id)?.name}</strong>
      <p>{date(target.starts)} – {date(target.ends)}</p>
      {target.user_id!==data.me.id&&<p>Reserviert von {data.profiles.find(p=>p.id===target.user_id)?.name??'einer anderen Person'}</p>}
      <p>Der Zeitraum wird wieder frei. Eine laufende Ausleihe bleibt bestehen.</p>
      <button className="outline" onClick={close}>Abbrechen</button>
      <button className="primary danger" disabled={disabled} onClick={()=>{
        close()
        run({type:'cancelReservation',device:target.device_id,id:target.id},'Reservation storniert')
      }}>Jetzt stornieren</button>
    </Modal>}
  </section>
}
