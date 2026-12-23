import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-700.css'
import './style.css'
import { demo, load, openInvitation, signIn, signOut, write, type Invitation } from './api'
import { demoAccounts, demoPassword } from './demo'
import { availability, kindLabels, roleLabel, type Action, type Credentials, type Device, type Snapshot } from './model'
import { Brand, date, Deadline, Icon, Modal, Picture, Scanner, Status, type SymbolName } from './ui'
import { OrganisationMenu, Organisations } from './organisations'
import { AdminSheet, Dashboard, Reservations, type Sheet } from './manage'

type Route = {page:string;id:string}
function route():Route {
  const query=new URLSearchParams(location.search)
  return {page:query.has('geraet')?'details':query.get('seite')||'start',id:query.get('geraet')||query.get('id')||''}
}
function Login({submit,busy,invited}:{submit:(email:string,password:string)=>void;busy:boolean;invited?:string}) {
  return <form className="login panel stack" onSubmit={e=>{
    e.preventDefault()
    const values=new FormData(e.currentTarget)
    submit(String(values.get('email')??'').trim().toLowerCase(),String(values.get('password')))
  }}>
    <Brand/><h1>{invited?'Passwort festlegen':'Anmelden'}</h1>
    {invited?<p>Konto · <strong>{invited}</strong></p>:<label>E-Mail<input name="email" type="email" autoComplete="username" required/></label>}
    <label>Passwort<input name="password" type="password" required minLength={invited?12:1} autoComplete={invited?'new-password':'current-password'}/></label>
    {invited&&<small>Mindestens 12 Zeichen mit Gross- und Kleinbuchstaben und einer Zahl.</small>}
    <button disabled={busy} className="primary">{invited?'Passwort speichern':'Anmelden'}</button>
    {demo&&<><h3>Demokonten</h3><small>Passwort für alle Rollen · {demoPassword}</small>
      {demoAccounts().map(p=><button key={p.id} type="button" className="outline" disabled={busy} onClick={()=>submit(p.email,demoPassword)}>{roleLabel(p)} · {p.email}</button>)}</>}
  </form>
}

function switchOrganisation(id:string){
  location.assign('/?org='+encodeURIComponent(id))
}

type CreatedOrganisation = {name:string;developer:string}

export function App(){
  const [data,setData]=useState<Snapshot|null>(null)
  const [loading,setLoading]=useState(true)
  const [online,setOnline]=useState(navigator.onLine)
  const [error,setError]=useState('')
  const invitation=useRef<Invitation|null>(null)
  const revision=useRef(0)

  const pendingOrganisation=useRef<CreatedOrganisation|null>(null)
  async function refresh(created?:CreatedOrganisation){
    if(created) pendingOrganisation.current=created
    const request=++revision.current
    try {
      const pending=invitation.current
      if(pending){
        if(await pending.isCurrent() || request!==revision.current) return
        invitation.current=null
        setError('Sitzung gewechselt. Die Passwortvergabe wurde beendet.')
      }
      const current=await load()
      if(request!==revision.current) return
      const target=pendingOrganisation.current
      pendingOrganisation.current=null
      if(target && current?.me.is_developer && current.me.id===target.developer){
        // Organisation names are unique. The write endpoint only confirms creation.
        const org=current.organisations?.find(o=>o.name===target.name)
        if(org) return switchOrganisation(org.id)
        setError('Organisation erstellt. Der automatische Wechsel ist fehlgeschlagen. Bitte öffne das Kontomenü.')
      }
      setData(current)
    } catch(e) {
      if(request===revision.current){
        invitation.current=null
        pendingOrganisation.current=null
        setData(null)
        setError(e instanceof Error?e.message:'Sitzung konnte nicht geladen werden.')
      }
    } finally { if(request===revision.current) setLoading(false) }
  }
  useEffect(()=>{
    let ready=false
    async function start(){
      const fragment=location.hash.slice(1)
      const params=new URLSearchParams(fragment)
      if(!demo && (new URLSearchParams(location.search).has('einladung') || params.get('type')==='invite')){
        history.replaceState({},'','/')
        invitation.current=await openInvitation(fragment).catch(()=>null)
        if(!invitation.current) setError('Einladung abgelaufen oder ungültig. Bitte kontaktiere die Administration.')
      }
      ready=true
      await refresh()
    }
    const update=()=>{setOnline(navigator.onLine);if(ready&&navigator.onLine) void refresh()}
    function storage(event:StorageEvent){
      if(event.key?.startsWith('material-org-')) return
      // Hide the previous account before the network request, even offline.
      if(!invitation.current && (!event.key || event.key.endsWith('-auth-token') || event.key==='material-demo-v1-login')){
        revision.current++
        pendingOrganisation.current=null
        setData(null)
        setError('')
        setLoading(navigator.onLine)
      }
      update()
    }
    const timer=setInterval(()=>{if(document.visibilityState==='visible') update()},30000)
    window.addEventListener('storage',storage)
    window.addEventListener('online',update)
    window.addEventListener('offline',update)
    window.addEventListener('focus',update)
    void start()
    return ()=>{
      clearInterval(timer)
      window.removeEventListener('storage',storage)
      window.removeEventListener('online',update)
      window.removeEventListener('offline',update)
      window.removeEventListener('focus',update)
    }
  },[])
  if(loading) return <main className="login"><Brand/><p>Laden …</p></main>
  const me=data?.me
  const identity=me?JSON.stringify([me.id,me.org,me.role,me.is_test,me.is_developer]):invitation.current?'invite':'login'
  return <SessionView key={identity} data={data} online={online} invitation={invitation.current}
    finish={()=>{invitation.current=null}} refresh={refresh} error={error} setError={setError}/>
}

type SessionProps = {
  data: Snapshot|null
  online: boolean
  invitation: Invitation|null
  finish: ()=>void
  refresh: (created?:CreatedOrganisation)=>Promise<void>
  error: string
  setError: (error:string)=>void
}

// A change of identity unmounts all dialogs, drafts and pending action results.
function SessionView({data,online,invitation,finish,refresh,error,setError}:SessionProps){
  const [busy,setBusy]=useState(false)
  const [view,setView]=useState(route)
  const [onlyFree,setOnlyFree]=useState(false)
  const [sheet,setSheet]=useState<Sheet|null>(null)
  const [account,setAccount]=useState(false)
  const accountBox=useRef<HTMLDivElement>(null)
  const accountButton=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!account) return
    function outside(event:Event){
      if(event.target instanceof Node && !accountBox.current?.contains(event.target)) setAccount(false)
    }
    function escape(event:KeyboardEvent){
      if(event.key!=='Escape') return
      setAccount(false)
      accountButton.current?.focus()
    }
    document.addEventListener('pointerdown',outside)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',escape)
    return ()=>{
      document.removeEventListener('pointerdown',outside)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',escape)
    }
  },[account])
  const [returning,setReturning]=useState<Device|null>(null)
  const [success,setSuccess]=useState<{text:string;credentials?:Credentials}|null>(null)
  useEffect(()=>{
    if(!success || success.credentials) return
    const timer=window.setTimeout(()=>setSuccess(null),3000)
    return ()=>window.clearTimeout(timer)
  },[success])
  useEffect(()=>{
    const org=data?.me.org
    if(!data) return
    if(!org){
      if(data.organisations?.length===0){
        try { window.localStorage?.removeItem('material-org-'+data.me.id) } catch { /* Storage may be disabled. */ }
        const url=new URL(location.href)
        if(!url.searchParams.has('geraet')){
          url.searchParams.delete('org')
          history.replaceState({},'',url)
        }
      }
      return
    }
    try { window.localStorage?.setItem('material-org-'+data.me.id,org) } catch { /* URL still pins this tab. */ }
    const url=new URL(location.href)
    if(!url.searchParams.has('geraet')){
      url.searchParams.set('org',org)
      history.replaceState({},'',url)
    }
  },[data?.me.org,data?.me.id])
  function close(){
    setAccount(false);setSheet(null);setReturning(null);setSuccess(null);setError('')
  }
  function go(page:string,id=''){
    close()
    const params=new URLSearchParams()
    if(data?.me.org) params.set('org',data.me.org)
    if(page==='details'){params.set('org',data?.me.org || 'demo');params.set('geraet',id)}
    else if(page!=='start') params.set('seite',page)
    if(id && page!=='details') params.set('id',id)
    history.pushState({},'',params.size?'/?'+params:'/')
    setView({page,id}); window.scrollTo(0,0)
  }
  function fail(e:unknown) {
    setError(e instanceof Error?e.message:'Aktion fehlgeschlagen. Bitte versuche es erneut.')
  }
  useEffect(()=>{
    const pop=()=>{
      close()
      const org=new URLSearchParams(location.search).get('org')
      if(org && org!==data?.me.org && data?.organisations?.some(o=>o.id===org)) location.reload()
      else setView(route())
    }
    window.addEventListener('popstate',pop)
    return ()=>window.removeEventListener('popstate',pop)
  },[data])
  async function authenticate(email?:string,password=''){
    setBusy(true)
    try{
      if(email===undefined){await signOut();go('start');history.replaceState({},'','/')}
      else if(invitation){
        if(password.length<12||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))
          throw Error('Verwende mindestens 12 Zeichen mit Gross- und Kleinbuchstaben und einer Zahl.')
        await invitation.save(password)
        finish()
        go('start')
      } else { await signIn(email,password);close(); if(account) go('start') }
      await refresh()
    } catch(e){
      if(invitation && !await invitation.isCurrent().catch(()=>false)){
        finish()
        await refresh()
      }
      fail(e)
    }finally{setBusy(false)}
  }
  async function run(action:Action,message:string){
    if(!data||busy) return
    setSuccess(null)
    setBusy(true)
    try{
      const credentials=await write(data.me,action)
      close()
      if(action.type==='createOrganisation'){
        await refresh({name:action.name,developer:data.me.id})
      } else {
        setSuccess({text:message,credentials})
        await refresh()
      }
    } catch(e){fail(e);await refresh()}finally{setBusy(false)}
  }
  const offline=!online&&<div className="offline" role="status">Offline · Buchungen benötigen eine Internetverbindung.</div>
  const alert=error&&<Modal title="Hinweis" close={()=>setError('')}><p role="alert">{error}</p>
    <button className="primary" onClick={()=>setError('')}>Verstanden</button>
    {!data&&!invitation&&<button className="outline" onClick={()=>authenticate()}>Abmelden</button>}</Modal>
  if(!data||invitation) return <>{offline}<main><Login submit={authenticate} invited={invitation?.email} busy={busy||!online}/></main>{alert}</>
  const {me,devices,loans}=data
  const admin=me.role==='admin', canReserve=me.role!=='student'
  const disabled=busy||!online
  const controls={data,run,disabled}
  const nav:[string,SymbolName,string][]=[['start','home','Startseite'],['scan','scan','Scannen'],['ausleihen','box','Meine Ausleihen']]
  if(canReserve)nav.push(['reservationen','calendar','Reservationen'])
  if(admin)nav.push(['admin','admin','Admin'])
  const manageOrganisations=()=>go('organisationen')
  const page=view.page==='organisationen'&&me.is_developer?'organisationen':
    nav.some(n=>n[0]===view.page)||view.page==='details'?view.page:'start'
  const active=devices.filter(d=>d.active)
  const free=active.filter(d=>availability(data,d,me.id).free)
  const mine=loans.filter(l=>l.user_id===me.id&&!l.returned)
  const activeOrganisation=data.organisations?.find(o=>o.id===me.org)
  const org=me.org || 'demo'
  const query=new URLSearchParams(location.search)
  const validLink=query.getAll('org').length===1 && query.get('org')===org && query.getAll('geraet').length===1
  const item=validLink && query.get('geraet')===view.id ? devices.find(d=>d.id===view.id) : undefined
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
  const credentials=success?.credentials
  return <>
    <header><div className="wrap bar">
      <button className="home-link" aria-label="Zur Startseite" onClick={()=>go('start')}><Brand/>{activeOrganisation&&<small>{activeOrganisation.name}</small>}</button>
      <nav>{nav.map(([key,icon,name])=><button key={key} className={(page==='details'?'start':page==='organisationen'?'admin':page)===key?'current':''} onClick={()=>go(key)}>
        <Icon name={icon}/><span className="wide">{name}</span><span className="mobile">{key==='ausleihen'?'Ausleihen':key==='start'?'Start':key==='reservationen'?'Planen':name}</span></button>)}</nav>
      <div className="account" ref={accountBox}>
        <button className="profile" ref={accountButton} aria-label="Konto und Abmeldung"
          aria-expanded={account} aria-controls={account?'account-panel':undefined} onClick={()=>setAccount(open=>!open)}>
          <span className="avatar">{me.name.split(' ').map(s=>s[0]).join('').slice(0,2)}</span>
          <span className="wide"><strong>{me.name}</strong><small>{demo?'Demomodus':activeOrganisation?.name??roleLabel(me)}</small></span>
          <Icon name="down" size={16}/>
        </button>
        {account&&<div className="account-panel" id="account-panel" role="group" aria-label="Kontomenü">
          <div className="account-details">
            <strong>{me.name}</strong><small>{me.email}</small>
            {!activeOrganisation&&<small>{roleLabel(me)}</small>}
          </div>
          {data.organisations&&<OrganisationMenu data={data} disabled={disabled} choose={switchOrganisation} manage={manageOrganisations}/>}
          {demo&&<div className="account-options">
            <h3>Demokonto wechseln</h3>
            {demoAccounts().map(p=><button key={p.id} disabled={busy||p.id===me.id} aria-current={p.id===me.id}
              onClick={()=>authenticate(p.email,demoPassword)}>
              {p.name===roleLabel(p)?p.name:p.name+' · '+roleLabel(p)}
              {p.id===me.id&&<Icon name="check" size={18}/>}
            </button>)}
          </div>}
          <button className="sign-out" disabled={busy} onClick={()=>authenticate()}><Icon name="logout" size={18}/>Abmelden</button>
        </div>}
      </div>
    </div></header>
    {offline}
    {me.is_test&&<p className="test-banner">{roleLabel(me)} · Nur Beispieldaten in diesem Browser</p>}
    <main className="wrap">
      {credentials&&me.is_developer&&<section className="panel stack narrow invitation" aria-label="Testkonto erstellt">
        <h2>Testkonto erstellt</h2>
        <p>Speichere die Zugangsdaten jetzt. Das Passwort wird nur hier angezeigt.</p>
        <label>E-Mail<input readOnly autoFocus value={credentials.email} onFocus={e=>e.target.select()}/></label>
        <label>Passwort<input readOnly value={credentials.password} onFocus={e=>e.target.select()}/></label>
        <div className="flex flex-wrap gap-2">
          <button disabled={disabled} className="outline" onClick={()=>authenticate(credentials.email,credentials.password)}>Als Testkonto anmelden</button>
          <button className="primary" onClick={()=>setSuccess(null)}>Schliessen</button>
        </div>
      </section>}
      {data.invitations?.map(o=><section className="panel stack invitation" key={o.id}>
        <h2>Einladung · {o.name}</h2><p>Deine Rolle nach dem Beitritt ist «{roleLabel(o)}».</p>
        {o.expires&&<small>Gültig bis {date(o.expires)}</small>}
        <div className="flex flex-wrap gap-2">
          <button className="primary" disabled={disabled} onClick={()=>run({type:'respond',org:o.id,expires:o.expires,accept:true},'Einladung angenommen')}>Annehmen</button>
          <button className="outline" disabled={disabled} onClick={()=>run({type:'respond',org:o.id,expires:o.expires,accept:false},'Einladung abgelehnt')}>Ablehnen</button>
        </div>
      </section>)}
      {data.organisations?.length===0&&page!=='organisationen'&&<div className="panel stack">
        {me.is_developer?<><h2>Noch keine Organisation</h2><button className="primary" onClick={manageOrganisations}>Organisation erstellen</button></>
          :<p>Keine aktive Organisation. Bitte wende dich an die Administration.</p>}
      </div>}
      {page==='start'&&data.organisations?.length!==0&&<>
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
      {page==='scan'&&<Scanner org={org} organisations={data.organisations} open={open} items={devices}/>}
      {page==='details'&&<section className="narrow stack">
        <button className="link" onClick={()=>go('start')}><Icon name="back"/>Geräteübersicht</button>
        {!item||!status?<h1>{!query.has('org')?'Veraltetes Etikett. Bitte scanne den neuen QR-Code.':'Gerät nicht gefunden oder kein Zugriff.'}</h1>:<div className="panel detail stack">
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
      {page==='organisationen'&&me.is_developer&&<Organisations {...controls} choose={switchOrganisation}
        members={id=>id===me.org?go('admin','konten'):location.assign('/?org='+encodeURIComponent(id)+'&seite=admin&id=konten')}/>}
      {page==='admin'&&admin&&<Dashboard key={view.id} {...controls} show={setSheet} members={view.id==='konten'} manageOrganisations={manageOrganisations}/>}
    </main>
    {sheet&&admin&&<Modal close={close} title={sheet.kind==='test'?'Testkonto hinzufügen':sheet.kind==='invite'?'Konto einladen':sheet.kind==='label'?'QR-Etikett':sheet.item.id?'Gerät bearbeiten':'Gerät erfassen'}><AdminSheet {...controls} sheet={sheet}/></Modal>}
    {returning&&<Modal close={close} title="Rückgabe bestätigen"><p>Hast du {returning.name} ({returning.id}) mit Zubehör zurückgestellt?</p>
      <button className="primary" disabled={disabled} onClick={()=>run({type:'return',device:returning.id},'Rückgabe erfolgreich')}>Ja, zurückgeben</button>
      <button className="outline" onClick={close}>Abbrechen</button></Modal>}
    {success&&!credentials&&<div className="success-note" role="status"><Icon name="check" size={18}/>{success.text}</div>}
    {alert}
  </>
}

export function mountApp() {
  createRoot(document.getElementById('root')!).render(<App/>)
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js')
}
