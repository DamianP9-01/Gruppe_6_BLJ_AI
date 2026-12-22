import { useState } from 'react'
import type { Controls } from './manage'
import { roleLabel, type Organisation, type Snapshot } from './model'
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

function DeleteOrganisation({org,close,run,disabled}:Pick<Controls,'run'|'disabled'> & {org:Organisation;close:()=>void}){
  const [name,setName]=useState('')
  if(org.hasHistory!==false||org.devices===undefined) return null
  const devices=org.devices
  return <Modal title="Organisation löschen?" close={close}>
    <p>Du löschst «<strong>{org.name}</strong>» endgültig. Diese Aktion kann nicht rückgängig gemacht werden.</p>
    <div className="org-impact">
      <span>Geräte <b>{devices}</b></span>
      <span>Mitgliedschaften <b>{org.members}</b></span>
      <span>Offene Einladungen <b>{org.pending}</b></span>
    </div>
    <p>Die Benutzerkonten und alle anderen Organisationen bleiben erhalten.</p>
    <label>Organisationsname zur Bestätigung
      <input autoComplete="off" placeholder={org.name} value={name} onChange={e=>setName(e.target.value)}/>
    </label>
    <div className="org-actions">
      <button className="outline" onClick={close}>Abbrechen</button>
      <button className="primary danger" disabled={disabled||name!==org.name} onClick={()=>{
        close()
        run({type:'deleteOrganisation',org:org.id,name,devices},'Organisation gelöscht')
      }}>Endgültig löschen</button>
    </div>
  </Modal>
}

export function Organisations({data,run,disabled,choose,members}:Controls & {choose:Choose;members:Choose}){
  const {all,list,search}=useOrganisations(data)
  const [adding,setAdding]=useState(!all.length)
  const [target,setTarget]=useState<Organisation|null>(null)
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
    {all.length>0&&<p>Mit «Wechseln» öffnest du den Gerätebestand. Unter «Mitglieder» kannst du Personen einladen und Admins zuweisen.</p>}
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
        {o.hasHistory!==undefined&&<div className="org-footer">
          {o.hasHistory?<small><Icon name="admin" size={16}/>Löschen gesperrt, weil Ausleihen oder Reservationen erfasst wurden.</small>
            :<button className="link" disabled={disabled} onClick={()=>setTarget(o)}><Icon name="trash" size={16}/>Organisation löschen</button>}
        </div>}
      </article>
    })}
    {target&&<DeleteOrganisation org={target} close={()=>setTarget(null)} run={run} disabled={disabled}/>}
  </section>
}
