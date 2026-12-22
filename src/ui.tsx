import { useEffect, useRef, useState, type ReactNode } from 'react'
import { availability, scanId, type Device, type Snapshot } from './model'
const paths = {
  organisation:'M3 21h18M5 21V4a1 1 0 0 1 1-1h9v18M15 9h4v12M8 7h3M8 11h3M8 15h3M9 21v-3h2v3',
  people:'M15 20v-2q0-4-6-4t-6 4v2M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M16 4a3 3 0 0 1 0 6m1 4q4 0 4 4v2',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  home:'M3 10 12 3l9 7v10q0 1-1 1h-5v-7H9v7H4q-1 0-1-1z',
  box:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  scan:'M3 8V4q0-1 1-1h4m8 0h4q1 0 1 1v4m0 8v4q0 1-1 1h-4m-8 0H4q-1 0-1-1v-4M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h1v1h2v2',
  calendar:'M3 6q0-1 1-1h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1zM7 3v4m10-4v4M3 10h18m-14 5h2m4 0h2',
  admin:'M12 2q4 3 9 3v6q0 7-9 11-9-4-9-11V5q5 0 9-3zM8 12l3 3 5-6',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  back:'M20 12H4m7-7-7 7 7 7',
  down:'m6 9 6 6 6-6', next:'m9 6 6 6-6 6', close:'M5 5l14 14M5 19 19 5',
  check:'m4 12 5 5L20 6', undo:'M4 10h11a5 5 0 0 1 0 10H9M9 5l-5 5 5 5',
  plus:'M5 12h14M12 5v14', logout:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4', print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2',
  refresh:'M20 9a8.5 8.5 0 1 0 0 6m0-12v6h-6'
}
export type SymbolName = keyof typeof paths
export function Icon({name,size=20}:{name:SymbolName;size?:number}) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
export function Brand() {
  return <span className="brand"><img src="/icon.svg" alt=""/>Materialausleihe</span>
}
export function defaultImage(kind: Device['kind']) {
  if (kind === 'tripod') return '/tripod.svg'
  if (kind === 'other') return '/icon.svg'
  return '/devices/'+kind+'.webp'
}
export function Picture({item}:{item:Device}) {
  const [failed,setFailed] = useState('')
  const url = item.image && item.image !== failed ? item.image : defaultImage(item.kind)
  return <img className="product" alt="" src={url} referrerPolicy="no-referrer" onError={()=>setFailed(url)}/>
}
export function Status({item,data}:{item:Device;data:Snapshot}) {
  const {free,label,mine} = availability(data,item,data.me.id)
  return <span className={'status '+(free?'free':mine?'mine':'taken')}>{label}</span>
}
export function date(time: string) {
  return new Date(time).toLocaleString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
}
export function Deadline({due}:{due:string|null}) {
  return <span className={due && Date.parse(due)<Date.now()?'late':''}>{due ? 'Rückgabe bis '+date(due) : 'Keine feste Rückgabefrist'}</span>
}
export function Modal({title,close,children}:{title:string;close:()=>void;children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{const el=ref.current!; el.showModal(); return ()=>el.close()},[])
  return <dialog ref={ref} aria-label={title} onCancel={close} onClick={e=>{if(e.target===ref.current) close()}}>
    <div className="stack"><div className="line"><h2>{title}</h2><button className="icon" aria-label="Schliessen" onClick={close}><Icon name="close"/></button></div>{children}</div>
  </dialog>
}
export function Scanner({open,items,org,organisations}:{org:string;organisations?:{id:string}[];open:(id:string)=>void;items:Device[]}) {
  const video=useRef<HTMLVideoElement>(null)
  const [error,setError]=useState('')
  const [camera,setCamera]=useState('Kamera wird gestartet …')
  function find(value:string,scanned=false) {
    if(scanned || value.includes('://')){
      let url:URL
      try { url=new URL(value) } catch { return setError('Bitte scanne das neue Etikett mit Organisation.') }
      const target=url.searchParams.get('org')
      const id=scanId(value,location.origin)
      if(!target || !id || url.searchParams.getAll('org').length!==1 || url.searchParams.getAll('geraet').length!==1)
        return setError('Ungültiges oder veraltetes Etikett. Bitte scanne den neuen QR-Code.')
      if(target!==org){
        if(!organisations?.some(o=>o.id===target)) return setError('Kein Zugriff auf diese Organisation.')
        location.assign('/?org='+encodeURIComponent(target)+'&geraet='+encodeURIComponent(id))
        return
      }
    }
    const id=scanId(value,location.origin)
    if (!items.some(d=>d.id===id)) return setError('Gerät nicht gefunden. Prüfe die ID oder scanne ein anderes Etikett.')
    open(id)
  }
  const findRef=useRef(find)
  findRef.current=find
  useEffect(()=>{
    let disposed=false
    let stop: (()=>void) | undefined
    const element=video.current!
    async function start(){
      try {
        const {BrowserQRCodeReader}=await import('@zxing/browser')
        if (disposed) return
        const controls=await new BrowserQRCodeReader().decodeFromConstraints(
          {video:{facingMode:{ideal:'environment'}}},element,
          result=>{if(!disposed && result) findRef.current(result.getText(),true)})
        stop=()=>controls.stop()
        if(disposed) stop()
        else setCamera('')
      } catch {
        if(!disposed) setCamera('Kamera nicht verfügbar. Erlaube den Kamerazugriff über HTTPS oder gib die Geräte-ID ein.')
      }
    }
    void start()
    return ()=>{disposed=true; stop?.(); (element.srcObject as MediaStream|null)?.getTracks().forEach(t=>t.stop())}
  },[])
  return <section className="narrow stack"><h1>QR-Code scannen</h1><p>Halte den Code am Gerät in den Rahmen.</p>
    <div className="preview"><video ref={video} muted playsInline autoPlay/>{camera?<p>{camera}</p>:<div className="frame"/>}</div>
    <form className="stack panel" onSubmit={e=>{e.preventDefault(); find(String(new FormData(e.currentTarget).get('id')))}}><label>Geräte-ID manuell eingeben<input name="id" placeholder="CAM-001" required autoCapitalize="characters"/></label>
    {error&&<p role="alert">{error}</p>}<button className="primary">Gerät öffnen <Icon name="arrow"/></button></form>
  </section>
}
export function Label({item,org,name}:{item:Device;org:string;name?:string}) {
  const [qr,setQr]=useState('')
  const url=location.origin+'/?org='+encodeURIComponent(org)+'&geraet='+encodeURIComponent(item.id)
  useEffect(()=>{import('qrcode').then(q=>q.default.toDataURL(url,{width:640,margin:4,errorCorrectionLevel:'M'})).then(setQr).catch(()=>setQr('error'))},[url])
  return <><div className="label">{qr==='error'?<p role="alert">QR-Code konnte nicht erstellt werden.</p>:qr&&<img src={qr} alt="QR-Code"/>}
    <small>{name}</small><h3>{item.name}</h3><strong>{item.id}</strong></div><a className="link" href={url}>{url}</a>
    <button className="primary" disabled={!qr||qr==='error'} onClick={()=>window.print()}><Icon name="print"/>Etikett drucken</button></>
}
