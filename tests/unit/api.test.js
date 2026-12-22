import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { demoLoad, demoLogin, demoLogout, demoWrite, testLoad, who } from '../../src/demo'

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }))
vi.mock('../../src/demo', () => ({
  demoLoad: vi.fn(), demoLogin: vi.fn(), demoLogout: vi.fn(),
  demoWrite: vi.fn(), testLoad: vi.fn(), who: vi.fn()
}))

const url = 'https://local.example.test'
const email = 'lea@example.test'
const password = 'Testeingabe'
const admin = { id: 'admin', role: 'admin' }
const testAdmin = { ...admin, id: 'test', is_test: true }
const borrow = { type: 'borrow', device: 'CAM-001' }
const block = { type: 'block', id: 'target', blocked: true }
let api, auth, rpc, invoke

beforeEach(async () => {
  // Der Client und die Betriebsart werden in api.ts auf Modulebene gespeichert.
  vi.resetModules()
  vi.stubEnv('VITE_DEMO', 'false')
  vi.stubEnv('VITE_SUPABASE_URL', url)
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-only')
  vi.stubGlobal('navigator', { onLine: true })
  auth = {
    signInWithPassword: vi.fn().mockResolvedValue({}),
    updateUser: vi.fn().mockResolvedValue({}),
    signOut: vi.fn().mockResolvedValue({}),
    getSession: vi.fn().mockResolvedValue({ data: { session: { user: admin } } })
  }
  rpc = vi.fn()
  invoke = vi.fn()
  createClient.mockReturnValue({ auth, rpc, functions: { invoke } })
  api = await import('../../src/api')
})

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('Authentifizierung', () => {
  it('verwendet für Anmeldung und lokale Abmeldung denselben Client ohne URL-Übernahme', async () => {
    await api.signIn(email, password)
    await api.signOut()
    expect(createClient).toHaveBeenCalledExactlyOnceWith(url, 'test-only', { auth: { detectSessionInUrl: false } })
    expect(auth.signInWithPassword).toHaveBeenCalledExactlyOnceWith({ email, password })
    expect(auth.updateUser).not.toHaveBeenCalled()
    expect(auth.signOut).toHaveBeenCalledExactlyOnceWith({ scope: 'local' })
  })

  it.each([
    ['signInWithPassword', () => api.signIn(email, password), 'Anmeldung fehlgeschlagen'],
    ['signOut', () => api.signOut(), 'Abmelden fehlgeschlagen'],
    ['getSession', () => api.load(), 'Sitzung abgelaufen']
  ])('übersetzt Fehler von %s ohne interne Details oder Inventarabruf', async (method, run, message) => {
    auth[method].mockResolvedValue({ data: { session: null }, error: { message: 'Interner Fehler' } })
    const result = run()
    await expect(result).rejects.toThrow(message)
    await expect(result).rejects.not.toThrow('Interner Fehler')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('zeigt ohne Sitzung die Anmeldung und ruft keine Daten ab', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } })
    await expect(api.load()).resolves.toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'])('verweigert ohne %s eine Verbindung', async key => {
    vi.stubEnv(key, '')
    await expect(api.load()).rejects.toThrow('Supabase ist nicht eingerichtet')
    expect(createClient).not.toHaveBeenCalled()
  })
})

describe('Einladungen', () => {
  const fragment = 'type=invite&access_token=original&refresh_token=once'
  const user = { id: 'new', email, invited_at: '2026-01-01', email_confirmed_at: '2026-01-02T12:00:00Z' }
  const claims = { sub: user.id, session_id: 'invite', amr: [{ method: 'otp' }], iat: Date.parse(user.email_confirmed_at) / 1000 }
  const session = { user, access_token: 'new-access', refresh_token: 'rotated' }
  let isolated
  beforeEach(() => {
    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'existing', user: admin } } })
    auth.setSession = vi.fn().mockResolvedValue({})
    auth.getClaims = vi.fn().mockImplementation(async token => ({
      data: { claims: { sub: 'admin', session_id: token === 'other' ? 'changed' : 'initial' } }
    }))
    isolated = {
      getClaims: vi.fn().mockResolvedValue({ data: { claims } }),
      refreshSession: vi.fn().mockResolvedValue({ data: { session } }),
      updateUser: vi.fn().mockResolvedValue({})
    }
    createClient.mockReturnValueOnce({ auth }).mockReturnValueOnce({ auth: isolated })
  })

  it.each(['', 'type=invite', 'type=invite&access_token=x', fragment + '&type=invite', fragment + '&error=expired'])(
    'verwirft unvollständige oder mehrdeutige Rückleitungen (%s)', async value => {
      expect(await api.openInvitation(value)).toBeNull()
      expect(createClient).not.toHaveBeenCalled()
    }
  )

  it.each([
    { amr: ['password'] }, { session_id: '' }, { sub: 'another' }, { iat: claims.iat + 3600 }
  ])('verwirft unpassende Sitzungsnachweise %j', async overrides => {
    isolated.getClaims.mockResolvedValueOnce({ data: { claims: { ...claims, ...overrides } } })
    expect(await api.openInvitation(fragment)).toBeNull()
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it('verwirft gemischte Token aus verschiedenen Sitzungen', async () => {
    isolated.getClaims.mockResolvedValueOnce({ data: { claims } })
      .mockResolvedValueOnce({ data: { claims: { ...claims, session_id: 'other' } } })
    expect(await api.openInvitation(fragment)).toBeNull()
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it('verlangt ein eingeladenes Konto', async () => {
    isolated.refreshSession.mockResolvedValue({ data: { session: { ...session, user: { ...user, invited_at: null } } } })
    expect(await api.openInvitation(fragment)).toBeNull()
  })

  it('bindet auch wiederholte Passwortversuche an die isolierte Einladung', async () => {
    const invitation = await api.openInvitation(fragment)
    expect(invitation.email).toBe(email)
    expect(createClient).toHaveBeenLastCalledWith(url, 'test-only', { auth: expect.objectContaining({
      detectSessionInUrl: false, persistSession: false, autoRefreshToken: false
    }) })
    expect(isolated.refreshSession).toHaveBeenCalledWith({ refresh_token: 'once' })
    expect(isolated.getClaims.mock.calls).toEqual([['original'], ['new-access']])
    isolated.updateUser.mockResolvedValueOnce({ error: { message: 'Interner Fehler' } })
    await expect(invitation.save(password)).rejects.toThrow('Passwort nicht gespeichert')
    expect(auth.setSession).not.toHaveBeenCalled()
    await invitation.save(password)
    expect(isolated.updateUser).toHaveBeenCalledWith({ password })
    expect(auth.updateUser).not.toHaveBeenCalled()
    expect(auth.setSession).toHaveBeenCalledWith(session)
    expect(await invitation.isCurrent()).toBe(false)
  })

  it('bricht auch ohne Ereignis direkt vor dem Speichern bei Sitzungswechsel ab', async () => {
    const invitation = await api.openInvitation(fragment)
    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'other', user: admin } } })
    await expect(invitation.save(password)).rejects.toThrow('Sitzung gewechselt')
    expect(auth.updateUser).not.toHaveBeenCalled()
    expect(isolated.updateUser).not.toHaveBeenCalled()
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it('akzeptiert eine Token-Erneuerung derselben Sitzung', async () => {
    const invitation = await api.openInvitation(fragment)
    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'renewed', user: admin } } })
    expect(await invitation.isCurrent()).toBe(true)
  })
})

describe('Inventar und Buchungen', () => {
  it('liefert den Datenstand der aktuellen Sitzung', async () => {
    const snapshot = { me: admin, devices: [{ id: 'CAM-001' }] }
    rpc.mockResolvedValue({ data: snapshot })
    await expect(api.load()).resolves.toEqual(snapshot)
    expect(auth.getSession).toHaveBeenCalledOnce()
    expect(rpc).toHaveBeenCalledExactlyOnceWith('inventory')
    expect(testLoad).not.toHaveBeenCalled()
  })

  it.each([
    borrow,
    { type: 'return', device: 'CAM-001' },
    { type: 'reserve', device: 'CAM-001', starts: '2030-02-01T09:00:00Z', ends: '2030-02-01T10:00:00Z' }
  ])('sendet $type ausschliesslich an die Buchungsfunktion', async action => {
    rpc.mockResolvedValue({})
    await api.write(admin, action)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('book', { request: action })
    expect(invoke).not.toHaveBeenCalled()
    expect(demoWrite).not.toHaveBeenCalled()
  })

  it('verwirft zusammen mit einem Fehler gelieferte Inventardaten', async () => {
    rpc.mockResolvedValue({ data: { me: testAdmin, devices: [{ id: 'CAM-001' }] }, error: { message: 'Konto gesperrt' } })
    await expect(api.load()).rejects.toThrow('Konto gesperrt')
    expect(testLoad).not.toHaveBeenCalled()
  })

  it('gibt den Grund für eine abgewiesene Buchung weiter', async () => {
    rpc.mockResolvedValue({ error: { message: 'Gerät vergeben' } })
    await expect(api.write(admin, borrow)).rejects.toThrow('Gerät vergeben')
  })

  it('blockiert offline sämtliche Schreibwege einschliesslich Testkonten', async () => {
    vi.stubGlobal('navigator', { onLine: false })
    for (const actor of [admin, testAdmin]) {
      await expect(api.write(actor, borrow)).rejects.toThrow(/Internetverbindung/)
      await expect(api.write(actor, block)).rejects.toThrow(/Internetverbindung/)
    }
    expect(createClient).not.toHaveBeenCalled()
    expect(demoWrite).not.toHaveBeenCalled()
  })
})

describe('Administration', () => {
  it('sendet Kontoverwaltung an admin und gibt Zugangsdaten nur für createTest zurück', async () => {
    const credentials = { email: 'student-1@demo.example.test', password }
    const create = { type: 'createTest', role: 'student' }
    invoke.mockResolvedValue({ data: credentials })
    await expect(api.write(admin, block)).resolves.toBeUndefined()
    await expect(api.write({ ...admin, is_developer: true }, create)).resolves.toEqual(credentials)
    expect(invoke.mock.calls).toEqual([['admin', { body: block }], ['admin', { body: create }]])
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['HTTP-Fehler', { error: { context: Response.json({ error: 'Keine Rechte' }, { status: 403 }) } }, 'Keine Rechte'],
    ['Fehler im JSON', { data: { error: 'Konto geschützt' } }, 'Konto geschützt'],
    ['unlesbare Antwort', { error: { context: new Response('kein JSON') } }, 'Admin-Aktion fehlgeschlagen'],
    ['fehlende Antwort', { error: new Error('Transportfehler') }, 'Admin-Aktion fehlgeschlagen']
  ])('zeigt eine verständliche Meldung bei %s', async (_, result, expected) => {
    invoke.mockResolvedValue(result)
    await expect(api.write(admin, block)).rejects.toThrow(expected)
  })
})

describe('Trennung der Beispieldaten', () => {
  it('verwendet für Test-Admins nur das geladene Profil und arbeitet danach lokal', async () => {
    const sample = { me: testAdmin, devices: [{ id: 'DEMO' }] }
    rpc.mockResolvedValue({ data: { me: testAdmin, devices: [{ id: 'INTERN' }] } })
    testLoad.mockReturnValue(sample)
    await expect(api.load()).resolves.toEqual(sample)
    expect(testLoad).toHaveBeenCalledExactlyOnceWith(testAdmin)
    await api.write(testAdmin, borrow)
    await api.write(testAdmin, block)
    expect(demoWrite.mock.calls).toEqual([[testAdmin, borrow], [testAdmin, block]])
    expect(rpc).toHaveBeenCalledExactlyOnceWith('inventory')
    expect(invoke).not.toHaveBeenCalled()
  })

  it('nutzt im Demomodus für Anmeldung, Abruf und Buchung ausschliesslich den Browser', async () => {
    vi.stubEnv('VITE_DEMO', 'true')
    vi.resetModules()
    const demoApi = await import('../../src/api')
    who.mockReturnValueOnce('admin').mockReturnValueOnce('')
    demoLoad.mockReturnValue({ me: admin })
    await demoApi.signIn(email, password)
    await expect(demoApi.load()).resolves.toEqual({ me: admin })
    await demoApi.write(admin, borrow)
    await demoApi.signOut()
    await expect(demoApi.load()).resolves.toBeNull()
    expect(demoLogin).toHaveBeenCalledExactlyOnceWith(email, password)
    expect(demoWrite).toHaveBeenCalledExactlyOnceWith(admin, borrow)
    expect(demoLogout).toHaveBeenCalledOnce()
    expect(createClient).not.toHaveBeenCalled()
  })
})

describe('Organisationsauswahl', () => {
  const saved = '10000000-0000-4000-a000-000000000001'
  const linked = '10000000-0000-4000-a000-000000000002'
  it.each([['', saved], ['?org=' + linked + '&geraet=CAM-001', linked]])(
    'lädt die persönliche Auswahl mit Vorrang für den Gerätelink %s', async (search, selected) => {
      const getItem = vi.fn().mockReturnValue(saved)
      vi.stubGlobal('window', { localStorage: { getItem } })
      vi.stubGlobal('location', { search })
      rpc.mockResolvedValue({data:{me:admin}})
      await api.load()
      expect(getItem).toHaveBeenCalledWith('material-org-admin')
      expect(rpc).toHaveBeenCalledExactlyOnceWith('inventory', {selected})
    }
  )

  it('bucht und verwaltet in der aktiven Organisation und beachtet das explizite Einladungsziel', async () => {
    const actor = {...admin, org:saved}
    const change = {type:'changeRole',id:'target',previous:'office',role:'student'}
    const invite = {type:'invite',org:linked,role:'office',email,name:'Lea'}
    rpc.mockResolvedValue({})
    invoke.mockResolvedValue({data:{ok:true}})
    await api.write(actor, borrow)
    await api.write(actor, change)
    await api.write(actor, invite)
    expect(rpc).toHaveBeenCalledExactlyOnceWith('book',{request:{...borrow,org:saved}})
    expect(invoke.mock.calls).toEqual([
      ['admin',{body:{...change,org:saved}}],
      ['admin',{body:invite}]
    ])
  })
})
