import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import QRCode from 'qrcode'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-700.css'
import './style.css'
import { content as c } from './content'
import logo from '../../public/icon.svg'
import camera from '../../public/devices/camera.webp'
import overview from './overview.png'
import detail from './detail.png'

const paths = {
  external: 'M5 19 19 5M6 5h13v13',
  down: 'M12 3v18m-7-7 7 7 7-7',
  next: 'M3 12h18m-7-7 7 7-7 7',
  play: 'M7 4v16l13-8Z',
  scan: 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M3 12h18',
  box: 'M12 2 2 7.5v10L12 23l10-5.5v-10ZM2 7.5 12 13l10-5.5M12 13v10M7 5l10 5.5',
  date: 'M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4',
  manage: 'M4 6h4m4 0h8M8 4h4v4H8ZM4 17h10m4 0h2m-6-2h4v4h-4Z',
  check: 'M5 12l5 5L20 7',
  menu: 'M3 7h18M3 17h18'
}

function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}

const icons = ['scan', 'box', 'date', 'manage'] as const
const brand = <a className="brand" href="#start"><img src={logo} alt=""/>Materialausleihe</a>
const app = <a className="button outline" href={c.app}>Zur App <Icon name="external"/></a>
const demo = c.demo && <a className="button" href={c.demo}><Icon name="play"/>Demo starten</a>

function Film() {
  const player = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(false)
  const [failed, setFailed] = useState(false)
  const { file, poster, title, description } = c.video

  return <section className="wrap split block" id="video">
    <div className="film-copy">
      <span className="eyebrow">Kurzfilm</span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
    <div className="player">
      <video ref={player} tabIndex={-1} controls={started} playsInline preload="none" poster={poster || undefined}
        src={file} aria-label={title} onError={() => setFailed(true)}/>
      {failed ? <a href={file}>Film öffnen <Icon name="external"/></a> :
        !started && <button aria-label="Film abspielen" onClick={() => {
          setStarted(true)
          const video = player.current!
          void video.play().catch(() => {
            if (video.error) setFailed(true)
          })
          video.focus({ preventScroll: true })
          video.scrollIntoView({ block: 'nearest' })
        }}><Icon name="play"/></button>}
    </div>
  </section>
}

function Guide() {
  const strip = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  function show(position: number) {
    strip.current?.children[position]?.scrollIntoView({ block: 'nearest', inline: 'start' })
  }

  return <section className="wrap block" id="material" aria-label="Kurzanleitung">
    <div className="guide-heading">
      <h2 className="eyebrow">Kurzanleitung</h2>
      {c.materials.length > 1 && <div className="paging">
        <button aria-label="Vorheriges Bild" disabled={index === 0} onClick={() => show(index - 1)}><Icon name="next"/></button>
        <span aria-live="polite">{index + 1} / {c.materials.length}</span>
        <button aria-label="Nächstes Bild" disabled={index === c.materials.length - 1} onClick={() => show(index + 1)}><Icon name="next"/></button>
      </div>}
    </div>
    <div className="guide-strip" ref={strip} onScroll={({ currentTarget }) => {
      const range = currentTarget.scrollWidth - currentTarget.clientWidth
      const progress = range ? Math.min(1, Math.max(0, currentTarget.scrollLeft / range)) : 0
      setIndex(Math.round(progress * (c.materials.length - 1)))
    }}>
      {c.materials.map(item => <article key={item.title}>
        {item.image && <img loading="lazy" src={item.image} alt={item.alt || item.title}/>}
        {(!item.alt || item.pdf || item.text) && <h3>{item.title}</h3>}
        {item.text && <p>{item.text}</p>}
        {item.pdf && <a href={item.pdf} download>PDF herunterladen <Icon name="down"/></a>}
      </article>)}
    </div>
  </section>
}

function Landing() {
  const [open, setOpen] = useState(false)
  return <>
    <header id="start"><div className="wrap bar">
      {brand}
      <nav id="links" className={open ? 'open' : ''} onClick={() => setOpen(false)}>
        {c.video.file && <a href="#video">Video</a>}
        <a href="#funktionen">Funktionen</a>
        {c.materials.length > 0 && <a href="#material">Kurzanleitung</a>}
        {c.demo && <a href="#demo">Live-Demo</a>}
      </nav>
      {app}
      <button className="menu" aria-label="Menü" aria-controls="links" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="menu"/></button>
    </div></header>
    <main>
      <section className="hero"><div className="wrap split">
        <div className="intro">
          <span className="eyebrow">{c.project}</span>
          <h1>{c.headline.map(line => <span key={line}>{line}</span>)}</h1>
          <p>{c.description}</p>
          <div className="actions">{demo || app}<a href={c.video.file ? '#video' : '#funktionen'}>{c.video.file ? 'Video ansehen' : 'Mehr erfahren'} <Icon name="down"/></a></div>
        </div>
        <div className="stage">
          <div className="orbit"/>
          <img className="phone" src={overview} alt="Geräteübersicht in der Materialausleihe"/>
          <div className="float device"><img src={camera} alt=""/><div>Canon EOS R6<small>Verfügbar</small></div></div>
          <div className="float success"><i><Icon name="check"/></i>Ausgeliehen</div>
        </div>
      </div></section>

      {c.video.file && <Film/>}

      <section className="wrap block" id="funktionen">
        <span className="eyebrow">Funktionen</span>
        <h2>Alles rund um deine Ausleihe.</h2>
        <p>{c.about}</p>
        <div className="grid">{c.features.map(([title, text], index) => <article key={title}>
          <i><Icon name={icons[index]}/></i><h3>{title}</h3><p>{text}</p>
        </article>)}</div>
      </section>

      {c.materials.length > 0 && <Guide/>}

      {c.demo && <section className="wrap split block" id="demo">
        <img className="phone" src={detail} loading="lazy" alt="Gerätedetails der Canon EOS R6"/>
        <div><span className="eyebrow">Live-Demo</span><h2>Du bist dran.</h2>
          <p>Scanne den Code oder starte direkt hier. Öffne die Canon EOS R6 und probiere die Ausleihe aus. Über dein Profil kannst du die Rolle wechseln.</p>
          <div className="actions"><canvas aria-label="QR-Code zur Live-Demo" ref={element => {
            if (element) void QRCode.toCanvas(element, c.demo, { width: 210, margin: 4 })
          }}/>{demo}</div>
          <p className="note">Ohne Anmeldung. Jeder Start über diese Seite setzt die Beispieldaten in deinem Browser zurück.</p>
        </div>
      </section>}
    </main>
    <footer><div className="wrap bar">{brand}<span>KI-Woche · Gruppe 6 · {c.project}</span>{app}</div></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<Landing/>)
