import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { load, openInvitation, signIn, signOut, write } from '../../src/api'
import { sample } from '../../src/demo'
import { App } from '../../src/main'

vi.mock('../../src/api', () => ({
  demo: false, load: vi.fn(), openInvitation: vi.fn(), signIn: vi.fn(), signOut: vi.fn(), write: vi.fn()
}))

const setPassword = vi.fn()
const isCurrent = vi.fn()
function startInvite() {
  isCurrent.mockResolvedValue(true)
  openInvitation.mockResolvedValue({ email: 'max@demo.test', save: setPassword, isCurrent })
  start('/?einladung=1#type=invite&access_token=example&refresh_token=example', session())
}

function session(role = 'student') {
  const data = sample()
  return { ...data, me: data.profiles.find(profile => profile.role === role) }
}

function start(url, user) {
  history.replaceState({}, '', url)
  load.mockResolvedValue(user)
  render(<App/>)
}

const click = name => fireEvent.click(screen.getByRole('button', { name }))
const enter = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('localStorage',{setItem:vi.fn()})
  openInvitation.mockResolvedValue(null)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  history.replaceState({}, '', '/')
})

test.each([
  ['student', 'admin', 'Hallo, Max!', false, false],
  ['student', 'reservationen', 'Hallo, Max!', false, false],
  ['office', 'admin', 'Hallo, Lea!', true, false],
  ['office', 'reservationen', 'Reservationen', true, false],
  ['admin', 'admin', 'Admin-Dashboard', true, true]
])('%s öffnet den Direktlink zu %s', async (role, path, title, reserve, admin) => {
  start('/?seite=' + path, session(role))
  await screen.findByRole('heading', { name: title, level: 1 })
  const nav = within(screen.getByRole('navigation'))
  expect(!!nav.queryByRole('button', { name: /Reservationen|Planen/ })).toBe(reserve)
  expect(!!nav.queryByRole('button', { name: /Admin/ })).toBe(admin)
})

test('Gerätelink bleibt bis zur erfolgreichen Anmeldung erhalten und bucht nicht automatisch', async () => {
  start('/?org=demo&geraet=CAM-001', null)
  await screen.findByRole('heading', { name: 'Anmelden' })
  signIn.mockRejectedValueOnce(new Error('Anmeldung fehlgeschlagen'))
  enter('E-Mail', 'MAX@Demo.Test')
  enter('Passwort', 'Fehlversuch')
  click('Anmelden')
  expect((await screen.findByRole('alert')).textContent).toBe('Anmeldung fehlgeschlagen')
  expect(location.search).toBe('?org=demo&geraet=CAM-001')
  click('Verstanden')
  load.mockResolvedValue(session())
  enter('Passwort', 'ZweiterVersuch1')
  click('Anmelden')
  await screen.findByRole('button', { name: 'Jetzt ausleihen' })
  expect(signIn).toHaveBeenLastCalledWith('max@demo.test', 'ZweiterVersuch1')
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Canon EOS R6')
  expect(location.search).toBe('?org=demo&geraet=CAM-001')
  expect(write).not.toHaveBeenCalled()
})

test('Abmelden entfernt den Gerätelink und die Geräteansicht', async () => {
  start('/?org=demo&geraet=CAM-001', session())
  await screen.findByRole('button', { name: 'Jetzt ausleihen' })
  load.mockResolvedValue(null)
  click('Konto und Abmeldung')
  click('Abmelden')
  await screen.findByRole('heading', { name: 'Anmelden' })
  expect(signOut).toHaveBeenCalledTimes(1)
  expect(location.search).toBe('')
  expect(screen.queryByText('Canon EOS R6')).toBeNull()
})

test('Zurücknavigation schliesst das Kontomenü und liest das aktuelle Gerät aus der URL', async () => {
  start('/', session())
  await screen.findByRole('navigation')
  click('Konto und Abmeldung')
  expect(screen.getByRole('group',{name:'Kontomenü'})).toBeTruthy()
  history.replaceState({}, '', '/?org=demo&geraet=MIC-003')
  fireEvent(window, new PopStateEvent('popstate'))
  expect(screen.queryByRole('group',{name:'Kontomenü'})).toBeNull()
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Shure MV7')
})

test('Abgelaufene Sitzung entfernt das Dashboard auch bei verspäteter Admin-Antwort', async () => {
  start('/?seite=admin', session('admin'))
  await screen.findByRole('heading', { name: 'Admin-Dashboard' })
  const pending = Promise.withResolvers()
  load.mockReturnValueOnce(pending.promise).mockRejectedValueOnce(new Error('Sitzung abgelaufen'))
  fireEvent(window, new Event('focus'))
  fireEvent(window, new Event('storage'))
  expect((await screen.findByRole('alert')).textContent).toBe('Sitzung abgelaufen')
  await act(async () => pending.resolve(session('admin')))
  expect(screen.queryByText('Admin-Dashboard')).toBeNull()
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Anmelden')
})

test.each(['/?einladung=1', '/#type=invite', '/?einladung=1#error=expired'])('URL-Hinweis %s genügt auch mit Sitzung nicht', async url => {
  start(url, session())
  expect((await screen.findByRole('alert')).textContent).toMatch(/Einladung abgelaufen/)
  expect(screen.queryByText('Passwort speichern')).toBeNull()
  expect(screen.getByText('Hallo, Max!')).toBeTruthy()
  expect(setPassword).not.toHaveBeenCalled()
})

test('Einladung ohne gültige Sitzung führt zur Anmeldung', async () => {
  start('/?einladung=1', null)
  expect((await screen.findByRole('alert')).textContent).toMatch(/Einladung abgelaufen/)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Anmelden')
  expect(screen.queryByText('Passwort speichern')).toBeNull()
  expect(setPassword).not.toHaveBeenCalled()
})

test.each(['Kurz1', 'keingrossbuchstabe1', 'KEINKLEINBUCHSTABE1', 'KeineZiffern'])(
  'Einladung weist ein schwaches Passwort ab (%s)', async password => {
    startInvite()
    await screen.findByRole('heading', { name: 'Passwort festlegen' })
    enter('Passwort', password)
    click('Passwort speichern')
    expect((await screen.findByRole('alert')).textContent).toMatch(/mindestens 12 Zeichen/)
    expect(setPassword).not.toHaveBeenCalled()
    expect(location.hash).toBe('')
  }
)

test('Bestätigte Einladung zeigt die Adresse und führt nach dem Speichern zur Startseite', async () => {
  startInvite()
  await screen.findByRole('heading', { name: 'Passwort festlegen' })
  expect(screen.getByText('max@demo.test')).toBeTruthy()
  expect(location.hash).toBe('')
  expect(load).not.toHaveBeenCalled()
  enter('Passwort', 'NeuesPasswort1')
  click('Passwort speichern')
  await screen.findByRole('heading', { name: 'Hallo, Max!' })
  expect(setPassword).toHaveBeenCalledWith('NeuesPasswort1')
  expect(signIn).not.toHaveBeenCalled()
  expect(location.href).toBe(location.origin + '/')
})

test('Abgelehntes Passwort lässt die Einladung für einen neuen Versuch offen', async () => {
  setPassword.mockRejectedValueOnce(new Error('Passwort nicht gespeichert'))
  startInvite()
  await screen.findByRole('heading', { name: 'Passwort festlegen' })
  enter('Passwort', 'ErsterVersuch1')
  click('Passwort speichern')
  expect((await screen.findByRole('alert')).textContent).toBe('Passwort nicht gespeichert')
  click('Verstanden')
  expect(location.search).toBe('')
  expect(screen.queryByRole('navigation')).toBeNull()
  enter('Passwort', 'ZweiterVersuch2')
  click('Passwort speichern')
  await screen.findByRole('heading', { name: 'Hallo, Max!' })
  expect(setPassword.mock.calls).toEqual([['ErsterVersuch1'], ['ZweiterVersuch2']])
  expect(signIn).not.toHaveBeenCalled()
  expect(location.search).toBe('')
})

test('Sitzungswechsel bricht eine offene Passwortvergabe ab', async () => {
  startInvite()
  await screen.findByRole('heading', { name: 'Passwort festlegen' })
  enter('Passwort', 'NichtSpeichern1')
  isCurrent.mockResolvedValue(false)
  load.mockResolvedValue(session('office'))
  fireEvent(window, new Event('storage'))
  await screen.findByText('Hallo, Lea!')
  expect(screen.queryByText('Passwort speichern')).toBeNull()
  expect(setPassword).not.toHaveBeenCalled()
})

test('Nach gespeicherter Passwortänderung ohne automatische Anmeldung schliesst das Formular', async () => {
  startInvite()
  await screen.findByText('Passwort festlegen')
  setPassword.mockImplementationOnce(async () => {
    isCurrent.mockResolvedValue(false)
    throw Error('Passwort gespeichert. Bitte melde dich mit dem neuen Passwort an.')
  })
  load.mockResolvedValue(null)
  enter('Passwort', 'Testeingabe123')
  click('Passwort speichern')
  expect((await screen.findByRole('alert')).textContent).toMatch(/Passwort gespeichert/)
  expect(screen.queryByText('Passwort speichern')).toBeNull()
})

test.each([true,false])('Speicherwechsel blendet den Bestand sofort aus, online %s', async online => {
  start('/?seite=ausleihen', session())
  await screen.findByText('Zurückgeben')
  click('Zurückgeben')
  vi.spyOn(navigator,'onLine','get').mockReturnValue(online)
  load.mockReturnValue(new Promise(() => {}))
  fireEvent(window, new StorageEvent('storage', { key: 'sb-test-auth-token' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText('MacBook Pro 14″')).toBeNull()
})

test.each(['Bearbeiten', 'QR-Code'])('%s wird bei Wechsel zum Test-Admin verworfen', async action => {
  const admin = session('admin')
  admin.devices[0].name = 'Internes Gerät'
  start('/?seite=admin', admin)
  const device = await screen.findByText('Internes Gerät')
  fireEvent.click(within(device.closest('.row')).getByRole('button', { name: action }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  const next = session('admin')
  next.me = { ...next.me, id: 'test', is_test: true }
  load.mockResolvedValue(next)
  fireEvent(window, new Event('storage'))
  await screen.findByText(/Nur Beispieldaten/)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText('Internes Gerät')).toBeNull()
})

test('Offene Rückgabe bleibt nach Sitzungsverlust und neuem Login geschlossen', async () => {
  start('/?seite=ausleihen', session())
  await screen.findByText('Zurückgeben')
  click('Zurückgeben')
  expect(screen.getByRole('dialog')).toBeTruthy()
  load.mockResolvedValue(null)
  fireEvent(window, new Event('storage'))
  await screen.findByText('Anmelden', {selector:'h1'})
  load.mockResolvedValue(session('office'))
  fireEvent(window, new Event('storage'))
  await screen.findByText('Lea Meier')
  expect(screen.queryByRole('dialog')).toBeNull()
})

function multiSession(){
  const user=session('admin')
  user.me.org='a'
  user.organisations=[
    {id:'a',name:'Mediamatik',role:'admin'},
    {id:'b',name:'Informatik',role:'student'},
    {id:'c',name:'Fotografie',role:'admin'}
  ]
  user.me.member=true
  return user
}

test('Einladungen sind auf eigene Admin-Organisationen und reguläre Rollen beschränkt',async()=>{
  const user=multiSession()
  start('/?seite=admin',user)
  await screen.findByText('Admin-Dashboard')
  click(/Konten/)
  click('Einladen')
  const dialog=within(screen.getByRole('dialog'))
  const org=dialog.getByLabelText('Organisation')
  expect([...org.options].map(o=>o.value)).toEqual(['a','c'])
  expect([...dialog.getByLabelText('Rolle').options].map(o=>o.value)).toEqual(['student','office'])
  fireEvent.change(org,{target:{value:'c'}})
  enter('Vor- und Nachname','Test Person')
  enter('E-Mail','test@example.test')
  await act(async()=>click('Einladung senden'))
  expect(write).toHaveBeenCalledWith(user.me,expect.objectContaining({org:'c',role:'student',type:'invite'}))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('Einladung erstellt')
})

test.each(['?geraet=CAM-001','?org=b&geraet=CAM-001','?org=a&org=b&geraet=CAM-001'])('Kein falsches Gerät bei %s',async query=>{
  start('/'+query,multiSession())
  await screen.findByRole('heading',{name:/Veraltetes Etikett|kein Zugriff/})
  expect(screen.queryByText('Jetzt ausleihen')).toBeNull()
})

test('Einladung ist auch ohne aktive Mitgliedschaft verfügbar',async()=>{
  const user=session()
  user.organisations=[]
  user.invitations=[{expires:'2030-01-01',id:'b',name:'Informatik',role:'office'}]
  start('/',user)
  await screen.findByText('Einladung · Informatik')
  await act(async()=>click('Annehmen'))
  expect(write).toHaveBeenCalledWith(user.me,{type:'respond',org:'b',expires:'2030-01-01',accept:true})
})

test('Fehler beim Erstellen lässt die Organisation und den eingegebenen Namen unverändert',async()=>{
  const user=multiSession()
  user.me.is_developer=true
  start('/?seite=admin',user)
  await screen.findByText('Admin-Dashboard')
  click('Organisationen verwalten')
  click('Neue Organisation')
  write.mockRejectedValueOnce(Error('Name bereits vergeben'))
  enter('Neue Organisation','Gestaltung')
  await act(async()=>click('Organisation erstellen'))
  expect(write).toHaveBeenCalledWith(user.me,{type:'createOrganisation',name:'Gestaltung'})
  expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('Name bereits vergeben')
  click('Verstanden')
  expect(screen.getByLabelText('Neue Organisation').value).toBe('Gestaltung')
  expect(new URLSearchParams(location.search).get('org')).toBe('a')
  expect(screen.queryByRole('status')).toBeNull()
})

test('Einmalige Zugangsdaten bleiben auf der Seite bis zum Schliessen sichtbar',async()=>{
  const user=multiSession()
  user.me.is_developer=true
  start('/?seite=admin',user)
  await screen.findByText('Admin-Dashboard')
  click(/Konten/)
  click('Testkonto')
  write.mockResolvedValueOnce({email:'neu@demo.example.test',password:'test-password'})
  await act(async()=>click('Testkonto erstellen'))
  expect(screen.queryByRole('dialog')).toBeNull()
  const panel=within(screen.getByRole('region',{name:'Testkonto erstellt'}))
  expect(panel.getByLabelText('Passwort').value).toBe('test-password')
  expect(panel.getByLabelText('E-Mail').value).toBe('neu@demo.example.test')
  click('Schliessen')
  expect(screen.queryByLabelText('Passwort')).toBeNull()
})

test('Kontomenü zeigt Organisationen, Rollen und Abmeldung und schliesst per Escape oder Klick ausserhalb',async()=>{
  start('/',multiSession())
  const trigger=await screen.findByRole('button',{name:'Konto und Abmeldung'})
  expect(screen.queryByRole('combobox',{name:'Organisation'})).toBeNull()
  fireEvent.click(trigger)
  expect(screen.queryByRole('dialog')).toBeNull()
  const menu=within(screen.getByRole('group',{name:'Kontomenü'}))
  expect(menu.getByRole('heading',{name:'Organisation wechseln'})).toBeTruthy()
  expect(menu.getByRole('button',{name:/Mediamatik.*Admin/}).getAttribute('aria-current')).toBe('true')
  expect(menu.getByRole('button',{name:/Informatik.*Lernende/}).disabled).toBe(false)
  const logout=menu.getByRole('button',{name:'Abmelden'})
  logout.focus()
  fireEvent.keyDown(logout,{key:'Escape'})
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(trigger)
  fireEvent.pointerDown(document.body)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(trigger)
  fireEvent.click(trigger)
  expect(screen.queryByRole('group',{name:'Kontomenü'})).toBeNull()
})

test('Bei einer einzigen Organisation verspricht das Menü keinen Wechsel',async()=>{
  const user=multiSession()
  user.organisations=user.organisations.slice(0,1)
  start('/',user)
  fireEvent.click(await screen.findByRole('button',{name:'Konto und Abmeldung'}))
  expect(screen.getByRole('heading',{name:'Organisation'})).toBeTruthy()
  expect(screen.getByRole('button',{name:/Mediamatik.*Admin/}).disabled).toBe(true)
})

test('Organisationsverwaltung ist nur für Developer zugänglich',async()=>{
  start('/?seite=organisationen',multiSession())
  await screen.findByRole('heading',{name:/Hallo/})
  click('Konto und Abmeldung')
  expect(screen.queryByText('Organisationen verwalten')).toBeNull()
  expect(screen.queryByText('Organisation löschen')).toBeNull()
})

test('Suche und Löschsperre bei ausgeliehenen Geräten',async()=>{
  const user=multiSession()
  user.me.is_developer=true
  const empty={devices:0,members:0,pending:0,loans:0,openLoans:0,reservations:0}
  Object.assign(user.organisations[0],empty,{devices:1,loans:2,openLoans:1})
  for(let i=0;i<5;i++) user.organisations.push({id:'t'+i,name:'Werkstatt '+i,role:'admin',...empty})
  start('/?seite=organisationen',user)
  await screen.findByText(/Erst nach Rückgabe/)
  const locked=within(screen.getByRole('article',{name:'Mediamatik'}))
  expect(locked.getByRole('button',{name:'Organisation löschen'}).disabled).toBe(true)
  enter('Organisation suchen','werKstatt 3')
  expect(screen.getAllByRole('article')).toHaveLength(1)
  click('Organisation löschen')
  enter('Organisationsname zur Bestätigung','Werkstatt 3')
  await act(async()=>click('Endgültig löschen'))
  expect(write).toHaveBeenCalledWith(user.me,{type:'deleteOrganisation',org:'t3',name:'Werkstatt 3',...empty})
})

test.each([false,true])('Rollenauswahl schützt das eigene Konto und respektiert Developer-Rechte (%s)',async developer=>{
  const user=multiSession()
  user.me.is_developer=developer
  user.profiles[0].member=true
  user.profiles.push({...user.me,id:'other',name:'Weitere Person',role:'admin',is_developer:false})
  start('/?seite=admin&id=konten',user)
  const select=await screen.findByRole('combobox',{name:'Rolle von Max Keller'})
  expect([...select.options].map(o=>o.value)).toEqual(developer?['student','office','admin']:['student','office'])
  expect(screen.queryByLabelText('Rolle von Anika Frei')).toBeNull()
  expect(screen.queryByLabelText('Rolle von Lea Meier')).toBeNull()
  const other=screen.queryByLabelText('Rolle von Weitere Person')
  expect(!!other).toBe(developer)
  fireEvent.change(select,{target:{value:'office'}})
  expect(write).not.toHaveBeenCalled()
  click('Abbrechen')
  expect(select.value).toBe('student')
  fireEvent.change(developer?other:select,{target:{value:'office'}})
  await act(async()=>click('Speichern'))
  expect(write).toHaveBeenCalledWith(user.me,{type:'changeRole',id:developer?'other':'max',role:'office',previous:developer?'admin':'student'})
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('Rolle geändert')
})

test('Organisationssuche im Kontomenü filtert nach Namen und leert sich beim Schliessen', async () => {
  const user=multiSession()
  for (let i=1;i<=3;i++) user.organisations.push({id:'w'+i,name:'Werkstatt '+i,role:'office'})
  start('/',user)
  const trigger=await screen.findByRole('button',{name:'Konto und Abmeldung'})
  fireEvent.click(trigger)
  const menu=within(screen.getByRole('group',{name:'Organisation wechseln'}))
  expect(menu.getAllByRole('button')[0].disabled).toBe(true)
  enter('Organisation suchen','  WERKstatt 2 ')
  expect(menu.getAllByRole('button')).toHaveLength(1)
  expect(menu.getByRole('button',{name:/Werkstatt 2.*Geschäftsstelle/})).toBeTruthy()
  enter('Organisation suchen','Unbekannt')
  expect(menu.getByText('Keine Treffer')).toBeTruthy()
  fireEvent.click(trigger)
  fireEvent.click(trigger)
  expect(screen.getByLabelText('Organisation suchen').value).toBe('')
  expect(write).not.toHaveBeenCalled()
})

test('Ablehnen betrifft nur die ausgewählte Einladung und zeigt einen kurzen Hinweis',async()=>{
  const user=multiSession()
  user.invitations=[{id:'d',name:'Design',role:'admin'},{id:'e',name:'Englisch',role:'student',expires:'2030-01-01'}]
  start('/',user)
  const buttons=await screen.findAllByRole('button',{name:'Ablehnen'})
  load.mockResolvedValue({...user,invitations:user.invitations.slice(0,1)})
  await act(async()=>fireEvent.click(buttons[1]))
  expect(write).toHaveBeenCalledExactlyOnceWith(user.me,{type:'respond',org:'e',expires:'2030-01-01',accept:false})
  expect(screen.getByText('Einladung · Design')).toBeTruthy()
  expect(screen.queryByText('Einladung · Englisch')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('Einladung abgelehnt')
})

test.each([
  ['Sperren',{type:'suspend',blocked:true},'Mitglied gesperrt'],
  ['Entfernen',{type:'removeMember'},'Mitglied entfernt']
])('%s verlangt Bestätigung und ändert nur die Mitgliedschaft',async(label,action,message)=>{
  const user=multiSession()
  user.profiles[0].member=true
  start('/?seite=admin&id=konten',user)
  await screen.findByText('Benutzerkonten')
  expect(screen.queryByText('Global sperren')).toBeNull()
  click(label)
  const modal=screen.getByRole('dialog')
  expect(modal.textContent).toContain('Max Keller')
  expect(modal.textContent).toMatch(/Reservationen werden storniert.*Ausleihen bleiben offen/)
  click('Abbrechen')
  expect(write).not.toHaveBeenCalled()
  click(label)
  await act(async()=>click('Bestätigen'))
  expect(write).toHaveBeenCalledExactlyOnceWith(user.me,{...action,id:'max'})
  expect(screen.getByRole('status').textContent).toContain(message)
})

test('Lokale Sperre kann ohne globale Kontoänderung aufgehoben werden',async()=>{
  const user=multiSession()
  Object.assign(user.profiles[0],{member:true,suspended:true})
  start('/?seite=admin&id=konten',user)
  await screen.findByText('Lokal gesperrt')
  await act(async()=>click('Entsperren'))
  expect(write).toHaveBeenCalledExactlyOnceWith(user.me,{type:'suspend',id:'max',blocked:false})
})

test('Alle Konten zeigt externe Konten für Admin-Einladungen und blendet anonymisierte Profile aus',async()=>{
  const user=multiSession()
  user.me.is_developer=true
  user.profiles[1].member=true
  user.profiles.push({id:'deleted',name:'Anonymisiert',email:'archive@deleted.invalid',blocked:true,role:'student'})
  start('/?seite=admin&id=konten',user)
  await screen.findByText('Benutzerkonten')
  expect(screen.queryByText('Max Keller')).toBeNull()
  fireEvent.click(screen.getByLabelText(/Alle Konten/))
  expect(screen.queryByText('Anonymisiert')).toBeNull()
  expect(screen.queryByLabelText('Rolle von Max Keller')).toBeNull()
  click('Als Admin einladen')
  expect(screen.getByRole('dialog').textContent).toContain('Max Keller')
  expect(write).not.toHaveBeenCalled()
  await act(async()=>click('Bestätigen'))
  expect(write).toHaveBeenCalledExactlyOnceWith(user.me,{
    type:'invite',org:'a',role:'admin',name:'Max Keller',email:'max@demo.test'
  })
})

test('Admin erfasst die Rückgabe einer entfernten Person getrennt von der Kontrolle',async()=>{
  const user=multiSession()
  user.profiles=user.profiles.filter(p=>p.id!=='max')
  user.loans[0].borrower='Max Keller'
  start('/?seite=admin',user)
  await screen.findByText('Admin-Dashboard')
  click('Ausleihen 1')
  click('Rückgabe erfassen')
  expect(screen.getByRole('dialog').textContent).toMatch(/LAP-002.*Max Keller/)
  click('Abbrechen')
  expect(write).not.toHaveBeenCalled()
  click('Rückgabe erfassen')
  load.mockResolvedValue({...user,loans:[{...user.loans[0],returned:new Date().toISOString()}]})
  await act(async()=>click('Bestätigen'))
  expect(write).toHaveBeenCalledExactlyOnceWith(user.me,{type:'adminReturn',device:'LAP-002',id:'initial'})
  click('Kontrollen 1')
  await act(async()=>click('Kontrolle bestätigen'))
  expect(write).toHaveBeenLastCalledWith(user.me,{type:'check',id:'initial'})
})

test('Ein Rollenwechsel in einem anderen Tab verwirft den offenen Entwurf',async()=>{
  const user=multiSession()
  user.profiles[0].member=true
  start('/?seite=admin&id=konten',user)
  const select=await screen.findByLabelText('Rolle von Max Keller')
  fireEvent.change(select,{target:{value:'office'}})
  expect(screen.getByText('Speichern')).toBeTruthy()
  load.mockResolvedValue({...user,me:{...user.me,role:'student'}})
  await act(async()=>fireEvent(window,new Event('focus')))
  expect(screen.queryByText('Speichern')).toBeNull()
  expect(screen.queryByText('Admin-Dashboard')).toBeNull()
  expect(write).not.toHaveBeenCalled()
})

test('Löschen mit Historie verlangt den exakten Namen auch nach Kopieren und Abbrechen',async()=>{
  const user=multiSession()
  user.me.is_developer=true
  const totals={devices:7,members:2,pending:1,loans:5,openLoans:0,reservations:4}
  Object.assign(user.organisations[0],totals)
  const writeText=vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator',{onLine:true,clipboard:{writeText}})
  start('/?seite=organisationen',user)
  await screen.findByText('Organisation löschen')
  click('Organisation löschen')
  const confirm=()=>screen.getByRole('button',{name:'Endgültig löschen'})
  const label='Organisationsname zur Bestätigung'
  const modal=screen.getByRole('dialog')
  expect(modal.textContent).toMatch(/Ausleihen inkl. Kontrollen 5/)
  expect(modal.textContent).toMatch(/Reservationen inkl. Stornierungen 4/)
  await act(async()=>click('Kopieren'))
  expect(writeText).toHaveBeenCalledExactlyOnceWith('Mediamatik')
  expect(screen.getByLabelText(label).value).toBe('')
  for(const input of ['','Mediamati','mediamatik','Mediamatik ','Informatik']){
    enter(label,input)
    expect(confirm().disabled).toBe(true)
  }
  enter(label,'Mediamatik')
  expect(confirm().disabled).toBe(false)
  click('Abbrechen')
  expect(write).not.toHaveBeenCalled()
  click('Organisation löschen')
  expect(confirm().disabled).toBe(true)
  enter(label,'Mediamatik')
  await act(async()=>click('Endgültig löschen'))
  expect(write).toHaveBeenCalledExactlyOnceWith(user.me,{type:'deleteOrganisation',org:'a',name:'Mediamatik',...totals})
})

test('Neue Buchungen während der Bestätigung machen die Freigabe ungültig',async()=>{
  const user=multiSession()
  user.me.is_developer=true
  Object.assign(user.organisations[0],{devices:2,members:2,pending:0,loans:5,openLoans:0,reservations:4})
  start('/?seite=organisationen',user)
  await screen.findByText('Organisation löschen')
  click('Organisation löschen')
  enter('Organisationsname zur Bestätigung','Mediamatik')
  const changed=structuredClone(user)
  changed.organisations[0].reservations++
  load.mockResolvedValueOnce(changed)
  await act(async()=>fireEvent(window,new Event('focus')))
  expect(screen.getByRole('button',{name:'Endgültig löschen'}).disabled).toBe(true)
  changed.organisations[0].openLoans=1
  load.mockResolvedValueOnce({...changed})
  await act(async()=>fireEvent(window,new Event('focus')))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(write).not.toHaveBeenCalled()
})
