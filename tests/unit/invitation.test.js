import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test('Supabase-Client sendet die Passwortänderung nur mit der bestätigten Einladungssitzung', async () => {
  vi.stubEnv('VITE_DEMO', 'false')
  vi.stubEnv('VITE_SUPABASE_URL', 'https://local.example.test')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-only')
  const now = Math.floor(Date.now() / 1000)
  const user = { id: 'invited', email: 'new@example.test', invited_at: new Date((now - 120) * 1000).toISOString(),
    email_confirmed_at: new Date(now * 1000).toISOString() }
  // Only the HTTP transport is simulated. Auth verifies these fixtures via GET /user.
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const token = id => [encode({ alg: 'HS256' }), encode({
    sub: user.id, session_id: 'one', amr: [{ method: 'otp', timestamp: now }],
    iat: now, exp: now + 3600, jti: id
  }), 'dGVzdA'].join('.')
  const rotated = token('rotated')
  const updates = []
  vi.stubGlobal('fetch', async (url, options) => {
    const { pathname } = new URL(url)
    if (pathname === '/auth/v1/token' && options.method === 'POST') {
      return Response.json({ user, access_token: rotated, refresh_token: 'rotated', expires_in: 3600, token_type: 'bearer' })
    }
    if (pathname === '/auth/v1/user') {
      if (options.method === 'PUT') updates.push(new Headers(options.headers).get('authorization'))
      return Response.json(user)
    }
    if (pathname === '/rest/v1/rpc/inventory') return Response.json({ me: user })
    return new Response(null, { status: 400 })
  })
  const { openInvitation, load } = await import('../../src/api')
  const invite = await openInvitation('access_token=' + token('initial') + '&refresh_token=once&type=invite')
  expect(invite?.email).toBe(user.email)
  expect(await load()).toBeNull()
  await invite.save('Testeingabe123')
  expect(updates).toEqual(['Bearer ' + rotated])
  expect((await load()).me.id).toBe(user.id)
})
