import { useEffect, useState } from 'react'
import type { Controls } from './manage'
import { roleLabel, type Organisation, type OrganisationTotals, type Snapshot } from './model'
import { Icon, Modal } from './ui'

type Choose = (id:string)=>void

function useOrganisations(data:Snapshot){
  const [query,setQuery]=useState('')
  const all=data.organisations??[]
  const searchable=all.length>5
  const list=all.filter(o=>!searchable||o.name.toLocaleLowerCase('de-CH').includes(query.trim().toLocaleLowerCase('de-CH')))
    .sort((a,b)=>Number(b.id===data.me.org)-Number(a.id===data.me.org))
  const search=searchable&&<input type="search" aria-label="Organisation suchen" placeholder="Organisation suchen"
    value={query} onChange={e=>setQuery(e.target.value)}/>
  return {all,list,search}
}

export function OrganisationMenu({data,disabled,choose,manage}:Pick<Controls,'data'|'disabled'> & {choose:Choose;manage:()=>void}){
  const {all,list,search}=useOrganisations(data)
  if(!all.length&&!data.me.is_developer) return null
  return <div className="account-options org-picker" role="group" aria-labelledby="org-heading">
    <h3 id="org-heading">{all.length>1?'Organisation wechseln':'Organisation'}</h3>
    {search}
    {all.length>0&&<div className="org-choices">
      {list.map(o=>{
        const current=o.id===data.me.org
        return <button key={o.id} aria-current={current} disabled={disabled||current} onClick={()=>choose(o.id)}>
          <span>{o.name}<small>{data.me.is_developer?'Developer':roleLabel(o)}{current?' · Aktiv':''}</small></span>
          <Icon name={current?'check':'next'} size={20}/>
        </button>
      })}
      {!list.length&&<p>Keine Treffer</p>}
    </div>}
    {data.me.is_developer&&<button className="manage-link" onClick={manage}><Icon name="organisation"/>Organisationen verwalten</button>}
  </div>
}

type WithTotals = Organisation & OrganisationTotals

function hasTotals(org:Organisation):org is WithTotals {
  return [org.devices,org.members,org.pending,org.loans,org.openLoans,org.reservations]
    .every(n=>n!==undefined && Number.isSafeInteger(n) && n>=0)
}

function DeleteOrganisation({org,close,run,disabled}:Pick<Controls,'run'|'disabled'> & {org:WithTotals;close:()=>void}){
  const [name,setName]=useState('')
  const [copy,setCopy]=useState<'idle'|'copied'|'manual'>('idle')
  const {devices,members,pending,loans,openLoans,reservations}=org
  const matches=name===org.name
  async function copyName(){
    try {
      await navigator.clipboard.writeText(org.name)
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }
  return <Modal title="Organisation löschen?" close={close}>
    <p>Du löschst diese Organisation und alle folgenden Einträge endgültig. Das lässt sich nicht rückgängig machen.</p>
    <div className="org-impact">
      <span>Geräte <b>{devices}</b></span>
      <span>Mitgliedschaften <b>{members}</b></span>
      <span>Offene Einladungen <b>{pending}</b></span>
      <span>Ausleihen inkl. Kontrollen <b>{loans}</b></span>
      <span>Reservationen inkl. Stornierungen <b>{reservations}</b></span>
    </div>
    <p>Benutzerkonten und andere Organisationen bleiben erhalten.</p>
    <div className="org-confirm">
      <p id="org-instruction">Kopiere den Namen oder tippe ihn exakt ab.</p>
      <div className="org-name">
        <strong>{org.name}</strong>
        <button type="button" className="link" onClick={copyName}>{copy==='copied'?'Kopiert':'Kopieren'}</button>
      </div>
      {copy==='manual'&&<small role="status">Markiere den Namen zum Kopieren oder tippe ihn ab.</small>}
      <label>Organisationsname zur Bestätigung
        <input autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="org-instruction"
          value={name} onChange={e=>setName(e.target.value)}/>
      </label>
      {name&&!matches&&<small className="late">Der Name stimmt noch nicht überein.</small>}
    </div>
    <div className="org-actions">
      <button className="outline" onClick={close}>Abbrechen</button>
      <button className="primary danger" disabled={disabled||!matches||openLoans!==0} onClick={()=>{
        close()
        run({type:'deleteOrganisation',org:org.id,name,devices,members,pending,loans,openLoans,reservations},'Organisation gelöscht')
      }}>Endgültig löschen</button>
    </div>
  </Modal>
}

export function Organisations({data,run,disabled,choose,members}:Controls & {choose:Choose;members:Choose}){
  const {all,list,search}=useOrganisations(data)
  const [adding,setAdding]=useState(!all.length)
  const [targetId,setTargetId]=useState<string|null>(null)
  const target=all.find(o=>o.id===targetId)
  useEffect(()=>{
    if(targetId && (!target || target.openLoans!==0)) setTargetId(null)
  },[targetId,target])
  if(!data.me.is_developer) return null
  return <section className="stack organisations">
    <div className="line flex-wrap">
      <h1>Organisationen <span className="count">{all.length}</span></h1>
      {!adding&&<button className="primary" onClick={()=>setAdding(true)}><Icon name="plus"/>Neue Organisation</button>}
    </div>
    {adding&&<form className="panel stack" onSubmit={e=>{
      e.preventDefault()
      const name=String(new FormData(e.currentTarget).get('organisation')??'').trim()
      if(name) run({type:'createOrganisation',name},'Organisation erstellt')
    }}>
      <label>Neue Organisation<input autoFocus required pattern=".*\S.*" name="organisation" maxLength={90} placeholder="Name der Organisation"/></label>
      <p>Nach dem Erstellen wechselst du direkt zur neuen Organisation.</p>
      <div className="org-actions">
        <button className="primary" disabled={disabled}>Organisation erstellen</button>
        {all.length>0&&<button type="button" className="outline" onClick={()=>setAdding(false)}>Abbrechen</button>}
      </div>
    </form>}
    {all.length>0&&<p>Mit «Wechseln» öffnest du den Gerätebestand. Unter «Mitglieder» kannst du Personen einladen und Rollen ändern.</p>}
    {search}
    {!list.length&&all.length>0&&<p>Keine passende Organisation gefunden.</p>}
    {list.map(o=>{
      const active=o.id===data.me.org
      return <article key={o.id} aria-label={o.name} className={'panel org-card'+(active?' active-org':'')}>
        <div className="org-summary">
          <span className="org-symbol"><Icon name="organisation" size={23}/></span>
          <div>
            <div className="org-title"><h2>{o.name}</h2>{active&&<span className="status free">Aktiv</span>}</div>
            {o.devices!==undefined&&<small>{o.devices} {o.devices===1?'Gerät':'Geräte'} · {o.members} {o.members===1?'Mitglied':'Mitglieder'}
              {!!o.pending&&' · '+o.pending+(o.pending===1?' Einladung':' Einladungen')}</small>}
          </div>
        </div>
        <div className="org-actions">
          <button className="outline" disabled={disabled} onClick={()=>members(o.id)}><Icon name="people" size={18}/>Mitglieder</button>
          <button className={active?'outline':'primary'} disabled={disabled} onClick={()=>choose(o.id)}>
            {active?'Zum Bestand':'Wechseln'}<Icon name="arrow" size={17}/>
          </button>
        </div>
        {hasTotals(o)&&<div className="org-footer">
          {o.openLoans>0&&<small><Icon name="admin" size={16}/>
            {o.openLoans===1?'Noch 1 Gerät ausgeliehen.':'Noch '+o.openLoans+' Geräte ausgeliehen.'} Erst nach Rückgabe löschbar.
          </small>}
          <button className="link" disabled={disabled||o.openLoans>0} onClick={()=>setTargetId(o.id)}>
            <Icon name="trash" size={16}/>Organisation löschen
          </button>
        </div>}
      </article>
    })}
    {target&&hasTotals(target)&&target.openLoans===0&&<DeleteOrganisation
      key={JSON.stringify([target.id,target.name,target.devices,target.members,target.pending,target.loans,target.reservations])}
      org={target} close={()=>setTargetId(null)} run={run} disabled={disabled}/>}
  </section>
}
