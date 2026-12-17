import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appOrigin } from '../supabase/functions/admin/origins.ts'

const project = 'https://stjuchszfovtijydqmqk.supabase.co'
const railway = 'https://gruppe6bljai-production.up.railway.app'
const local = 'http://localhost:5173'

test('Admin requests and invitation redirects use the matching app origin', () => {
  for (const origin of [railway,local]) {
    assert.equal(appOrigin(project,undefined,origin),origin)
  }
  assert.equal(appOrigin(project,undefined,null),railway)
  assert.equal(appOrigin(project,undefined,railway+'.example.org'),null)
  assert.equal(appOrigin('https://other.supabase.co',undefined,railway),null)
})

test('Explicit APP_ORIGIN replaces the project defaults', () => {
  const configured = 'https://app.example.org/, https://test.example.org'
  assert.equal(appOrigin(project,configured,railway),null)
  assert.equal(appOrigin(project,configured,local),null)
  assert.equal(appOrigin(project,configured,null),'https://app.example.org')
  assert.equal(appOrigin(project,configured,'https://test.example.org'),'https://test.example.org')
  assert.equal(appOrigin(project,'',local),null)
})
