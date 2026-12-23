import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { sample } from '../../src/demo'
import { AdminSheet, Dashboard, Reservations } from '../../src/manage'

const change = (input, value) => fireEvent.change(input, { target: { value } })
const submit = name => fireEvent.click(screen.getByRole('button', { name }))

function editor(item = { id: '', name: '', description: '', image: '', kind: 'camera', active: true }) {
  const run = vi.fn()
  render(<AdminSheet sheet={{ kind: 'edit', item }} run={run} disabled={false}/>)
  return run
}

test.each([
  ['', 'Kamera', ''],
  ['CAM-002', '', ''],
  ['-CAM-002', 'Kamera', ''],
  ['CAM 002', 'Kamera', ''],
  ['X'.repeat(41), 'Kamera', ''],
  ['CAM-002', 'Kamera', 'http://example.test/foto.jpg']
])('Ungültige Geräteangaben lösen kein Speichern aus (%s, %s, %s)', (id, name, url) => {
  const run = editor()
  change(screen.getByLabelText('Geräte-ID'), id)
  change(screen.getByLabelText('Gerätename'), name)
  change(screen.getByLabelText(/Bild-URL/), url)
  submit('Speichern')
  expect(run).not.toHaveBeenCalled()
})

test('Erfassen vereinheitlicht die ID, bereinigt Texte und speichert die gewählte Kategorie', () => {
  const run = editor()
  change(screen.getByLabelText('Geräte-ID'), 'st_1-a')
  change(screen.getByLabelText('Gerätename'), '  Stativ  ')
  change(screen.getByLabelText('Beschreibung'), '  mit Tasche  ')
  change(screen.getByRole('combobox', { name: /Kategorie/ }), 'tripod')
  expect(screen.getByAltText('Standardbild für Stativ').getAttribute('src')).toBe('/tripod.svg')
  expect(screen.queryByRole('option', { name: 'Sonstiges' })).toBeNull()
  submit('Speichern')
  expect(run).toHaveBeenCalledWith({
    type: 'save', create: true,
    item: { id: 'ST_1-A', name: 'Stativ', description: 'mit Tasche', image: '', kind: 'tripod', active: true }
  }, 'Gerät gespeichert')
})

test('Bearbeitung erhält feste ID und bestehende Altkategorie beim Deaktivieren', () => {
  const item = { ...sample().devices[0], kind: 'other', image: 'https://example.test/foto.jpg' }
  const run = editor(item)
  expect(screen.getByLabelText('Geräte-ID').readOnly).toBe(true)
  expect(screen.getByRole('option', { name: 'Sonstiges' }).selected).toBe(true)
  change(screen.getByLabelText('Gerätename'), 'Anderes Gerät')
  fireEvent.click(screen.getByLabelText('Zur Ausleihe freigegeben'))
  submit('Speichern')
  expect(run).toHaveBeenCalledWith({
    type: 'save', create: false, item: { ...item, name: 'Anderes Gerät', active: false }
  }, 'Gerät gespeichert')
})

function reservations({ devices, initial = 'MIC-003', disabled = false, entries = [] } = {}) {
  const run = vi.fn()
  const data = sample()
  data.me = data.profiles.find(p => p.role === 'office')
  data.devices = devices ?? data.devices
  data.reservations = entries
  const view = items => <Reservations data={{ ...data, devices: items }} run={run} initial={initial} disabled={disabled}/>
  const { rerender } = render(view(data.devices))
  return { run, updateDevices: items => rerender(view(items)) }
}

afterEach(() => vi.useRealTimers())

test.each([
  ['2030-01-15', '09:15', '10:15'],
  ['2030-07-15', '10:15', '11:15']
])('Reservation am %s zeigt Zürcher Zeit und sendet UTC', (day, start, end) => {
  vi.setSystemTime(new Date(day + 'T08:03:00Z'))
  const { run } = reservations()
  const select = screen.getByRole('combobox', { name: 'Gerät' })
  expect(select.value).toBe('MIC-003')
  expect(screen.getByLabelText('Von').value).toBe(day + 'T' + start)
  expect(screen.getByLabelText('Bis').value).toBe(day + 'T' + end)
  change(select, 'CAM-001')
  submit('Jetzt reservieren')
  expect(run).toHaveBeenCalledWith({
    type: 'reserve', device: 'CAM-001', starts: day + 'T08:15:00.000Z', ends: day + 'T09:15:00.000Z'
  }, 'Reservation gespeichert')
})

test('Manuell erfasste Reservation über die Umstellung auf Sommerzeit dauert eine Stunde', () => {
  vi.setSystemTime(new Date('2030-03-30T12:00:00Z'))
  const { run } = reservations()
  change(screen.getByLabelText('Von'), '2030-03-31T01:30')
  change(screen.getByLabelText('Bis'), '2030-03-31T03:30')
  submit('Jetzt reservieren')
  expect(run).toHaveBeenCalledWith({
    type: 'reserve', device: 'MIC-003', starts: '2030-03-31T00:30:00.000Z', ends: '2030-03-31T01:30:00.000Z'
  }, 'Reservation gespeichert')
})

test.each(['Von', 'Bis'])('Fehlende Eingabe für %s verhindert die Reservation', label => {
  const { run } = reservations()
  change(screen.getByLabelText(label), '')
  submit('Jetzt reservieren')
  expect(run).not.toHaveBeenCalled()
})

test('Ohne aktive Geräte bleibt das Formular gesperrt', () => {
  const { run } = reservations({ initial: '', devices: [{ ...sample().devices[0], active: false }] })
  expect(screen.queryAllByRole('option')).toHaveLength(0)
  expect(screen.getByRole('button', { name: 'Jetzt reservieren' }).disabled).toBe(true)
  submit('Jetzt reservieren')
  expect(run).not.toHaveBeenCalled()
})

test('Bei gesperrten Buchungen lässt sich selbst ein aktives Gerät nicht reservieren', () => {
  const { run } = reservations({ disabled: true })
  expect(screen.getByRole('combobox').value).toBe('MIC-003')
  expect(screen.getByRole('button', { name: 'Jetzt reservieren' }).disabled).toBe(true)
  submit('Jetzt reservieren')
  expect(run).not.toHaveBeenCalled()
})

test.each(['beim Öffnen', 'nach Aktualisierung'])('Inaktive Vorauswahl %s verlangt eine neue Gerätewahl', when => {
  const [camera, laptop] = sample().devices
  const updated = [{ ...camera, active: false }, laptop]
  const { run, updateDevices } = reservations({
    initial: camera.id, devices: when === 'beim Öffnen' ? updated : [camera, laptop]
  })
  const select = screen.getByRole('combobox')
  if (when === 'nach Aktualisierung') {
    expect(select.value).toBe(camera.id)
    updateDevices(updated)
  }
  expect(select.value).toBe('')
  expect(screen.getByRole('button', { name: 'Jetzt reservieren' }).disabled).toBe(true)
  submit('Jetzt reservieren')
  expect(run).not.toHaveBeenCalled()
  change(select, laptop.id)
  submit('Jetzt reservieren')
  expect(run).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ device: laptop.id }), 'Reservation gespeichert')
})

test('Geschäftsstelle muss die eigene Reservation für das richtige Gerät bestätigen', () => {
  vi.setSystemTime(new Date('2030-01-01T08:00:00Z'))
  const slot = { starts: '2030-01-01T09:00:00Z', ends: '2030-01-01T10:00:00Z' }
  const { run } = reservations({ entries: [
    { ...slot, id: 'own', device_id: 'CAM-001', user_id: 'lea' },
    { ...slot, id: 'other', device_id: 'MIC-003', user_id: 'anika' }
  ] })
  submit('Stornieren')
  submit('Abbrechen')
  expect(run).not.toHaveBeenCalled()
  submit('Stornieren')
  submit('Jetzt stornieren')
  expect(run).toHaveBeenCalledExactlyOnceWith(
    { type: 'cancelReservation', device: 'CAM-001', id: 'own' }, 'Reservation storniert')
})

test('Belegung zeigt eigene und ausgewählte zukünftige Reservationen chronologisch', () => {
  vi.setSystemTime(new Date('2030-01-01T08:00:00Z'))
  function slot(id, device, user, hour) {
    return {
      id, device_id: device, user_id: user,
      starts: new Date(Date.UTC(2030, 0, 1, hour)).toISOString(),
      ends: new Date(Date.UTC(2030, 0, 1, hour + 1)).toISOString()
    }
  }
  reservations({ entries: [
    slot('later', 'MIC-003', 'anika', 12),
    slot('ended', 'MIC-003', 'lea', 7),
    slot('other', 'LAP-002', 'anika', 10),
    slot('own', 'CAM-001', 'lea', 9)
  ] })
  const list = () => screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)
  expect(list()).toEqual(['CAM-001 · Für dich reserviert', 'MIC-003 · Belegt'])
  change(screen.getByRole('combobox'), 'LAP-002')
  expect(list()).toEqual(['CAM-001 · Für dich reserviert', 'LAP-002 · Belegt'])
})

test('Quittieren löscht nur die angezeigte abgelaufene Einladung',()=>{
  const run=vi.fn()
  const data=sample()
  data.me={...data.profiles[2],org:'a'}
  const expires='2025-01-01T00:00:00Z'
  data.sentInvitations=[{id:'new',name:'Nina',email:'nina@example.test',role:'student',expires}]
  render(<Dashboard data={data} run={run} members disabled={false}/>)
  expect(screen.queryByRole('button',{name:'Zurückziehen'})).toBeNull()
  submit('Quittieren')
  expect(run).toHaveBeenCalledWith({type:'dismissInvitation',id:'new',expires},'Einladung gelöscht')
})
