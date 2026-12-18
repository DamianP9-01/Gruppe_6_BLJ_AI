import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-700.css'
import './style.css'
import { demo, load, setPassword, signIn, signOut, write } from './api'
import { demoAccounts, demoPassword } from './demo'
import { availability, kindLabels, roleLabel, type Action, type Credentials, type Device, type Snapshot } from './model'
import { Brand, date, Deadline, Icon, Modal, Picture, Scanner, Status, type SymbolName } from './ui'
import { AdminSheet, Dashboard, Reservations, type Sheet } from './manage'

type Route = {page:string;id:string}
function route():Route {
  const query=new URLSearchParams(location.search)
  return {page:query.has('geraet')?'details':query.get('seite')||'start',id:query.get('geraet')||query.get('id')||''}
}
function Login({submit,busy,invited}:{submit:(email:string,password:string)=>void;busy:boolean;invited:boolean}) {
  return <form className="login panel stack" onSubmit={e=>{
    e.preventDefault()
    const values=new FormData(e.currentTarget)
    submit(String(values.get('email')??'').trim().toLowerCase(),String(values.get('password')))
  }}>
    <Brand/><h1>{invited?'Passwort festlegen':'Anmelden'}</h1>
    {!invited&&<label>E-Mail<input name="email" type="email" autoComplete="username" required/></label>}
    <label>Passwort<input name="password" type="password" required minLength={invited?12:1} autoComplete={invited?'new-password':'current-password'}/></label>
    {invited&&<small>Mindestens 12 Zeichen mit Gross- und Kleinbuchstaben und einer Zahl.</small>}
    <button disabled={busy} className="primary">{invited?'Passwort speichern':'Anmelden'}</button>
    {demo&&<><h3>Demokonten</h3><small>Passwort für alle Rollen · {demoPassword}</small>
      {demoAccounts().map(p=><button key={p.id} type="button" className="outline" disabled={busy} onClick={()=>submit(p.email,demoPassword)}>{roleLabel(p)} · {p.email}</button>)}</>}
  </form>
}

function App(){
  const [data,setData]=useState<Snapshot|null>(null)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [online,setOnline]=useState(navigator.onLine)
  const [invited,setInvited]=useState(()=>!demo && (new URLSearchParams(location.search).has('einladung') || new URLSearchParams(location.hash.slice(1)).get('type')==='invite'))
  const [view,setView]=useState(route)
  const [onlyFree,setOnlyFree]=useState(false)
  const [sheet,setSheet]=useState<Sheet|null>(null)
  const [account,setAccount]=useState(false)
  const [returning,setReturning]=useState<Device|null>(null)
  const [success,setSuccess]=useState<{text:string;action:Action;credentials?:Credentials}|null>(null)
  const [error,setError]=useState('')
  const revision=useRef(0)
  function close(){
    setAccount(false);setSheet(null);setReturning(null);setSuccess(null);setError('')
  }
  function go(page:string,id=''){
    close()
    const params=new URLSearchParams()
    if(page==='details') params.set('geraet',id)
    else if(page!=='start') params.set('seite',page)
    if(id && page!=='details') params.set('id',id)
    history.pushState({},'',params.size?'/?'+params:'/')
    setView({page,id}); window.scrollTo(0,0)
  }
  function fail(e:unknown) {
    setError(e instanceof Error?e.message:'Aktion fehlgeschlagen. Bitte versuche es erneut.')
  }
  async function refresh(firstLoad=false){
    const request=++revision.current
    try {
      const current=await load()
      if (request===revision.current) {
        setData(current)
        if(firstLoad && !current && invited) {
          setInvited(false)
          setError('Einladung abgelaufen oder ungültig. Bitte kontaktiere die Administration.')
        }
      }
    } catch(e) {
      if(request===revision.current){setData(null);fail(e)}
    } finally { if (request===revision.current) setLoading(false) }
  }
  useEffect(()=>{
    const pop=()=>{close();setView(route())}
    const update=()=>{setOnline(navigator.onLine);if(navigator.onLine) void refresh()}
    const timer=setInterval(()=>{if(document.visibilityState==='visible') update()},30000)
    window.addEventListener('popstate',pop)
    window.addEventListener('storage',update)
    window.addEventListener('online',update)
    window.addEventListener('offline',update)
    window.addEventListener('focus',update)
    void refresh(true)
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('popstate',pop)
      window.removeEventListener('storage',update)
      window.removeEventListener('online',update)
      window.removeEventListener('offline',update)
      window.removeEventListener('focus',update)
    }
  },[])
  async function authenticate(email?:string,password=''){
    setBusy(true)
    try{
      if(email===undefined){await signOut();setInvited(false);go('start')}
      else if(invited){
        if(password.length<12||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))
          throw Error('Verwende mindestens 12 Zeichen mit Gross- und Kleinbuchstaben und einer Zahl.')
        await setPassword(password); setInvited(false);go('start')
      } else { await signIn(email,password);close(); if(account) go('start') }
      await refresh()
    } catch(e){fail(e)}finally{setBusy(false)}
  }
  async function run(action:Action,message:string){
    if(!data||busy) return
    setBusy(true)
    try{
      const credentials=await write(data.me,action)
      close()
      setSuccess({text:message,action,credentials})
      await refresh()
    } catch(e){fail(e);await refresh()}finally{setBusy(false)}
  }
  const offline=!online&&<div className="offline" role="status">Offline · Buchungen benötigen eine Internetverbindung.</div>
  const alert=error&&<Modal title="Hinweis" close={()=>setError('')}><p role="alert">{error}</p>
    <button className="primary" onClick={()=>setError('')}>Verstanden</button>
    {!data&&<button className="outline" onClick={()=>authenticate()}>Abmelden</button>}</Modal>
  if(loading) return <main className="login"><Brand/><p>Laden …</p></main>
  if(!data||invited) return <>{offline}<main><Login submit={authenticate} invited={invited} busy={busy||!online}/></main>{alert}</>
  const {me,devices,loans}=data
  const admin=me.role==='admin', canReserve=me.role!=='student'
  const disabled=busy||!online
  const controls={data,run,disabled}
  const nav:[string,SymbolName,string][]=[['start','home','Startseite'],['scan','scan','Scannen'],['ausleihen','box','Meine Ausleihen']]
  if(canReserve)nav.push(['reservationen','calendar','Reservationen'])
  if(admin)nav.push(['admin','admin','Admin'])
  const page=nav.some(n=>n[0]===view.page)||view.page==='details'?view.page:'start'
  const active=devices.filter(d=>d.active)
  const free=active.filter(d=>availability(data,d,me.id).free)
  const mine=loans.filter(l=>l.user_id===me.id&&!l.returned)
  const item=devices.find(d=>d.id===view.id)
  const status=item&&availability(data,item,me.id)
  const open=(id:string)=>go('details',id)
  const loanRows=mine.map(l=>{
    const d=devices.find(d=>d.id===l.device_id)!
    return <div className="row" key={l.id}>
      <button className="loanLink" onClick={()=>open(d.id)}><Picture item={d}/><div><h3>{d.name}</h3><small>{d.id} · Seit {date(l.started)}</small></div></button>
      <span className="due"><Icon name="clock" size={17}/><Deadline due={l.due}/></span>
      <button className="outline" disabled={disabled} onClick={()=>setReturning(d)}><Icon name="undo" size={17}/>Zurückgeben</button>
    </div>
  })
  const confirmed=success?.action
  const deviceName=confirmed && 'device' in confirmed ? devices.find(d=>d.id===confirmed.device)?.name : ''
  return <>
    <header><div className="wrap bar">
      <button aria-label="Zur Startseite" onClick={()=>go('start')}><Brand/></button>
      <nav>{nav.map(([key,icon,name])=><button key={key} className={(page==='details'?'start':page)===key?'current':''} onClick={()=>go(key)}>
        <Icon name={icon}/><span className="wide">{name}</span><span className="mobile">{key==='ausleihen'?'Ausleihen':key==='start'?'Start':key==='reservationen'?'Planen':name}</span></button>)}</nav>
      <button className="profile" aria-label="Konto und Abmeldung" onClick={()=>setAccount(true)}>
        <span className="avatar">{me.name.split(' ').map(s=>s[0]).join('').slice(0,2)}</span>
        <span className="wide"><strong>{me.name}</strong><small>{demo?'Demomodus':roleLabel(me)}</small></span><Icon name="down" size={16}/>
      </button>
    </div></header>
    {offline}
    {me.is_test&&<p className="test-banner">{roleLabel(me)} · Nur Beispieldaten in diesem Browser</p>}
    <main className="wrap">
      {page==='start'&&<>
        <section className="hero"><div><h1>Hallo, {me.name.split(' ')[0]}!</h1>
          <p>Scanne den QR-Code am Gerät, um es auszuleihen oder zurückzugeben.</p>
          <button className="primary" onClick={()=>go('scan')}><Icon name="scan" size={23}/>QR-Code scannen</button></div>
          <img alt="" src="/scan.svg"/>
        </section>
        <section className="block">
          <div className="line"><h2>Geräteübersicht</h2>
            <div className="switch"><button aria-pressed={!onlyFree} onClick={()=>setOnlyFree(false)}>Alle ({active.length})</button>
            <button aria-pressed={onlyFree} onClick={()=>setOnlyFree(true)}>Verfügbar ({free.length})</button></div>
          </div>
          <div className="products">{(onlyFree?free:active).map(d=><button className="card" key={d.id} onClick={()=>open(d.id)}>
            <Status item={d} data={data}/><Picture item={d}/>
            <div className="line"><div><h3>{d.name}</h3><small>{d.id}</small></div><Icon name="next"/></div>
          </button>)}</div>
          {!(onlyFree?free:active).length&&<p>Zurzeit sind keine Geräte verfügbar.</p>}
        </section>
        <section className="block"><div className="line"><h2>Meine Ausleihen <span className="count">{mine.length}</span></h2>
          <button className="link" onClick={()=>go('ausleihen')}>Alle anzeigen <Icon name="arrow" size={17}/></button></div>
          {loanRows[0]||<p>Du hast aktuell keine Geräte ausgeliehen.</p>}</section>
      </>}
      {page==='scan'&&<Scanner open={open} items={devices}/>}
      {page==='details'&&<section className="narrow stack">
        <button className="link" onClick={()=>go('start')}><Icon name="back"/>Geräteübersicht</button>
        {!item||!status?<h1>Gerät nicht gefunden</h1>:<div className="panel detail stack">
          <Picture item={item}/><div><small>{kindLabels[item.kind]} · {item.id}</small><h1>{item.name}</h1></div>
          <p>{item.description}</p>
          {status.mine&&status.loan?<Deadline due={status.loan.due}/>:<>
          {status.current&&<p>Reservation bis {date(status.current.ends)}</p>}
          {status.free&&<Deadline due={status.next?.starts??null}/>}</>}
          <Status item={item} data={data}/>
          {status.mine?<button disabled={disabled} className="primary" onClick={()=>setReturning(item)}><Icon name="undo"/>Zurückgeben</button>:
          status.free&&<button disabled={disabled} className="primary" onClick={()=>run({type:'borrow',device:item.id},'Ausleihe erfolgreich')}><Icon name="box"/>Jetzt ausleihen</button>}
          {canReserve&&item.active&&<button className="outline" onClick={()=>go('reservationen',item.id)}>Zeitraum reservieren</button>}
        </div>}
      </section>}
      {page==='ausleihen'&&<section className="stack"><h1>Meine Ausleihen</h1>
        <p>{mine.length?'Stelle das Gerät zurück und bestätige die Rückgabe hier oder per QR-Code.':'Du hast aktuell keine Geräte ausgeliehen.'}</p>
        {loanRows}<button className="link" onClick={()=>go('scan')}><Icon name="scan"/>QR-Code scannen</button></section>}
      {page==='reservationen'&&canReserve&&<Reservations {...controls} initial={view.id}/>}
      {page==='admin'&&admin&&<Dashboard {...controls} show={setSheet}/>}
    </main>
    {account&&<Modal title={me.name} close={close}><p>{me.email} · {roleLabel(me)}</p>
      {demo&&<><h3>Demokonto wechseln</h3>{demoAccounts().map(p=><button key={p.id} disabled={busy||p.id===me.id} className="outline" onClick={()=>authenticate(p.email,demoPassword)}>{p.name===roleLabel(p)?p.name:p.name+' · '+roleLabel(p)}</button>)}</>}
      <button className="link" onClick={()=>authenticate()}><Icon name="logout"/>Abmelden</button></Modal>}
    {sheet&&admin&&<Modal close={close} title={sheet.kind==='test'?'Testkonto hinzufügen':sheet.kind==='invite'?'Konto einladen':sheet.kind==='label'?'QR-Etikett':sheet.item.id?'Gerät bearbeiten':'Gerät erfassen'}><AdminSheet {...controls} sheet={sheet}/></Modal>}
    {returning&&<Modal close={close} title="Rückgabe bestätigen"><p>Hast du {returning.name} ({returning.id}) mit Zubehör zurückgestellt?</p>
      <button className="primary" disabled={disabled} onClick={()=>run({type:'return',device:returning.id},'Rückgabe erfolgreich')}>Ja, zurückgeben</button>
      <button className="outline" onClick={close}>Abbrechen</button></Modal>}
    {success&&<Modal close={close} title={success.text}><div className="done"><Icon name="check" size={32}/></div>
      {deviceName&&<h3 className="text-center">{deviceName}</h3>}
      {success.credentials&&me.is_developer&&<>
        <p>Speichere die Zugangsdaten jetzt. Das Passwort wird nur hier angezeigt.</p>
        <label>E-Mail<input readOnly value={success.credentials.email} onFocus={e=>e.target.select()}/></label>
        <label>Passwort<input readOnly value={success.credentials.password} onFocus={e=>e.target.select()}/></label>
        <button disabled={disabled} className="outline" onClick={()=>authenticate(success.credentials?.email,success.credentials?.password)}>Als Testkonto anmelden</button>
      </>}
      <button className="primary" onClick={()=>success.action.type==='borrow'?go('ausleihen'):close()}>{success.action.type==='borrow'?'Meine Ausleihen':'OK'}</button></Modal>}
    {alert}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
if(import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')
