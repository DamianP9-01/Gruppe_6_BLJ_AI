import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appOrigin, canSendInvitations, deploymentAllowed, invitationRedirect } from '../supabase/functions/admin/origins.ts'

const project = 'https://stjuchszfovtijydqmqk.supabase.co'
const railway = 'https://gruppe6bljai-production.up.railway.app'
const local = 'http://localhost:5173'

test('Admin requests keep the matching app origin for CORS', () => {
  for (const origin of [railway,local]) {
    assert.equal(appOrigin(project,undefined,origin),origin)
  }
  assert.equal(appOrigin(project,undefined,null),railway)
  assert.equal(appOrigin(project,undefined,railway+'.example.org'),null)
  assert.equal(appOrigin('https://other.supabase.co',undefined,railway),null)
})

test('Group invitations always use Railway even for a local admin', () => {
  assert.equal(appOrigin(project,undefined,local),local)
  assert.equal(invitationRedirect(project,undefined),railway+'/?einladung=1')
  assert.equal(invitationRedirect(project,local),null)
  assert.equal(invitationRedirect(project,'https://localhost:5173'),null)
  assert.equal(invitationRedirect(project,'https://'),null)
  assert.equal(invitationRedirect(project,''),null)
})

test('Invitations use the first configured HTTPS origin and keep local projects separate', () => {
  const configured = local+', https://app.example.org/, https://test.example.org'
  assert.equal(invitationRedirect(project,configured),'https://app.example.org/?einladung=1')
  assert.equal(invitationRedirect(project,'https://example.org/unexpected'),null)
  assert.equal(invitationRedirect('http://127.0.0.1:54321',undefined),local+'/?einladung=1')
})

test('Explicit APP_ORIGIN replaces the project defaults', () => {
  const configured = 'https://app.example.org/, https://test.example.org'
  assert.equal(appOrigin(project,configured,railway),null)
  assert.equal(appOrigin(project,configured,local),null)
  assert.equal(appOrigin(project,configured,null),'https://app.example.org')
  assert.equal(appOrigin(project,configured,'https://test.example.org'),'https://test.example.org')
  assert.equal(appOrigin(project,'',local),null)
})

test('Production requires the exact Railway origin and invitation URL', () => {
  const redirect=railway+'/?einladung=1'
  assert.equal(deploymentAllowed(project,railway),true)
  assert.equal(canSendInvitations(project,redirect,undefined),true)
  for (const origin of [null,local,railway+'.example.org']) {
    assert.equal(deploymentAllowed(project,origin),false)
    assert.equal(canSendInvitations(project,origin+'/?einladung=1','configured'),false)
  }
  const testProject='https://elqypmufcmpcjtubzrgf.supabase.co'
  assert.equal(canSendInvitations(testProject,local,undefined),false)
  assert.equal(canSendInvitations(testProject,local,'configured'),true)
  assert.equal(canSendInvitations('https://other.supabase.co',redirect,'configured'),false)
})
