import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Deadline, Label, Modal, Picture, Scanner, Status } from '../../src/ui'

const { decode, toDataURL } = vi.hoisted(() => ({ decode: vi.fn(), toDataURL: vi.fn() }))
vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class { decodeFromConstraints = decode }
}))
vi.mock('qrcode', () => ({ default: { toDataURL } }))

const camera = { name: 'Kamera', id: 'CAM-001', kind: 'camera', active: true }
const now = new Date('2030-01-15T09:00:00Z')
const click = name => fireEvent.click(screen.getByRole('button', { name }))

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

test.each([
  ['Verfügbar', 'free', true],
  ['Inaktiv', 'taken', false],
  ['Bei dir', 'mine', true, 'max'],
  ['Ausgeliehen', 'taken', true, 'lea'],
  ['Reserviert', 'taken', true, null, 'lea'],
  ['Für dich reserviert', 'free', true, null, 'max']
])('Status zeigt «%s» mit passender Kennzeichnung', (text, marker, active, borrower, reserver) => {
  vi.setSystemTime(now)
  const data = {
    me: { id: 'max' },
    loans: borrower ? [{ device_id: camera.id, user_id: borrower }] : [],
    reservations: reserver ? [{
      device_id: camera.id, user_id: reserver, starts: now.toISOString(), ends: '2030-01-15T10:00:00Z'
    }] : []
  }
  render(<Status item={{ ...camera, active }} data={data}/>)
  expect(screen.getByText(text).classList.contains(marker)).toBe(true)
})

test('Rückgabefrist ist in Ortszeit erst nach ihrem Ablauf überfällig', () => {
  vi.setSystemTime(now)
  const { rerender } = render(<Deadline due={null}/>)
  expect(screen.getByText('Keine feste Rückgabefrist').classList.contains('late')).toBe(false)
  rerender(<Deadline due={now.toISOString()}/>)
  const deadline = screen.getByText(/Rückgabe bis 15\.01\.2030.*10:00/)
  expect(deadline.classList.contains('late')).toBe(false)
  vi.setSystemTime(new Date(now.getTime() + 1))
  rerender(<Deadline due={now.toISOString()}/>)
  expect(screen.getByText(/Rückgabe bis/).classList.contains('late')).toBe(true)
})

test('Fehlerhaftes eigenes Bild weicht dem Standardbild der Kategorie', () => {
  const image = 'https://example.test/kamera.jpg'
  render(<Picture item={{ ...camera, image }}/>)
  const picture = screen.getByRole('presentation')
  expect(picture.src).toBe(image)
  fireEvent.error(picture)
  expect(picture.getAttribute('src')).toBe('/devices/camera.webp')
})

test('Dialog reagiert auf Abbruch, Hintergrund und Schliessknopf, nicht auf Inhaltsklicks', () => {
  const close = vi.fn()
  const { unmount } = render(<Modal title="Prüfen" close={close}><p>Inhalt</p></Modal>)
  const dialog = screen.getByRole('dialog', { name: 'Prüfen' })
  expect(dialog.open).toBe(true)
  fireEvent.click(screen.getByText('Inhalt'))
  expect(close).not.toHaveBeenCalled()
  fireEvent(dialog, new Event('cancel'))
  expect(close).toHaveBeenCalledTimes(1)
  fireEvent.click(dialog)
  expect(close).toHaveBeenCalledTimes(2)
  click('Schliessen')
  expect(close).toHaveBeenCalledTimes(3)
  unmount()
  expect(dialog.open).toBe(false)
})

test('QR-Etikett verlinkt das Gerät auf der aktuellen Domain und druckt erst mit Bild', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const url = location.origin + '/?org=a&geraet=CAM-001'
  const image = 'data:image/png;base64,AA=='
  toDataURL.mockResolvedValue(image)
  render(<Label item={camera} org="a" name="Mediamatik"/>)
  const button = screen.getByRole('button', { name: 'Etikett drucken' })
  expect(button.disabled).toBe(true)
  expect(screen.getByText('Mediamatik')).toBeTruthy()
  expect(screen.getByRole('link').href).toBe(url)
  expect((await screen.findByAltText('QR-Code')).src).toBe(image)
  expect(toDataURL).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({ width: 640, margin: 4 }))
  fireEvent.click(button)
  expect(print).toHaveBeenCalledOnce()
})

test('Fehlgeschlagene QR-Erstellung blockiert den Druck', async () => {
  toDataURL.mockRejectedValue(new Error('QR'))
  render(<Label item={camera} org="a" name="Mediamatik"/>)
  expect((await screen.findByRole('alert')).textContent).toMatch(/QR-Code konnte nicht erstellt werden/)
  expect(screen.queryByAltText('QR-Code')).toBeNull()
  expect(screen.getByRole('button', { name: 'Etikett drucken' }).disabled).toBe(true)
})

test('Bei Kamerafehlern bleibt die manuelle Eingabe mit Geräteprüfung verfügbar', async () => {
  decode.mockRejectedValue(new DOMException('Keine Freigabe', 'NotAllowedError'))
  const open = vi.fn()
  render(<Scanner org="a" items={[camera]} open={open}/>)
  await screen.findByText(/Kamera nicht verfügbar/)
  const field = screen.getByLabelText('Geräte-ID manuell eingeben')
  fireEvent.change(field, { target: { value: 'CAM-999' } })
  click('Gerät öffnen')
  expect(screen.getByRole('alert').textContent).toMatch(/Gerät nicht gefunden/)
  expect(open).not.toHaveBeenCalled()
  fireEvent.change(field, { target: { value: ' cam-001 ' } })
  click('Gerät öffnen')
  expect(open).toHaveBeenCalledExactlyOnceWith('CAM-001')
})

test('Scanner verwendet den neuesten Bestand und beendet Lesegerät und Stream beim Verlassen', async () => {
  const open = vi.fn()
  const stop = vi.fn()
  const stopTrack = vi.fn()
  decode.mockImplementation(async (_, video) => {
    video.srcObject = { getTracks: () => [{ stop: stopTrack }] }
    return { stop }
  })
  const { rerender, unmount } = render(<Scanner org="a" items={[]} open={open}/>)
  await waitFor(() => expect(screen.queryByText(/Kamera wird gestartet/)).toBeNull())
  const onScan = decode.mock.calls[0][2]
  rerender(<Scanner org="a" items={[camera]} open={open}/>)
  const result = { getText: () => location.origin + '/?org=a&geraet=CAM-001' }
  act(() => onScan(result))
  expect(open).toHaveBeenCalledExactlyOnceWith('CAM-001')
  unmount()
  expect(stop).toHaveBeenCalledOnce()
  expect(stopTrack).toHaveBeenCalledOnce()
  onScan(result)
  expect(open).toHaveBeenCalledOnce()
})

test('Eine erst nach dem Verlassen gestartete Kamera wird sofort gestoppt', async () => {
  const pending = Promise.withResolvers()
  const stop = vi.fn()
  decode.mockReturnValue(pending.promise)
  const { unmount } = render(<Scanner org="a" items={[camera]} open={vi.fn()}/>)
  await waitFor(() => expect(decode).toHaveBeenCalledOnce())
  unmount()
  await act(async () => pending.resolve({ stop }))
  expect(stop).toHaveBeenCalledOnce()
})

test.each([
  ['?geraet=CAM-001', /veraltetes Etikett/],
  ['?org=a&org=b&geraet=CAM-001', /Ungültiges/],
  ['?org=a&geraet=CAM-001&geraet=CAM-002', /Ungültiges/],
  ['?org=b&geraet=CAM-001', /Kein Zugriff/]
])('Scanner öffnet trotz gleicher ID kein Gerät für %s', async (query, message) => {
  const open = vi.fn()
  decode.mockResolvedValue({stop: vi.fn()})
  render(<Scanner org="a" organisations={[{id:'a'}]} items={[camera]} open={open}/>)
  await waitFor(() => expect(decode).toHaveBeenCalledOnce())
  act(() => decode.mock.calls[0][2]({getText: () => location.origin + '/' + query}))
  expect(screen.getByRole('alert').textContent).toMatch(message)
  expect(open).not.toHaveBeenCalled()
})
