export const roles = { student: 'Lernende', office: 'Geschäftsstelle', admin: 'Admin' }
export type Role = keyof typeof roles
export type Account = { role: Role; is_developer?: boolean; is_test?: boolean }
export type Credentials = { email: string; password: string }

export function roleLabel(account: Account) {
  if (account.is_developer) return 'Developer'
  return (account.is_test ? 'Test-' : '') + roles[account.role]
}

export function mayManage(actor: Account, target: Account) {
  return actor.role === 'admin' && (!!actor.is_developer || (target.role !== 'admin' && !target.is_developer && !target.is_test))
}

// A deleted Auth identity can remain as an anonymous reference for booking history.
export const archiveDomain = '@deleted.invalid'
export const testDomain = '@demo.example.test'
export function testAccount(role: Role) {
  if (typeof role !== 'string' || !Object.hasOwn(roles,role)) throw Error('Ungültige Testrolle.')
  return {
    name: 'Test-' + roles[role],
    email: role + '-' + crypto.randomUUID().slice(0,8) + testDomain,
    role, is_test:true, is_developer:false, blocked:false
  }
}
