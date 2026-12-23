import type { Account, Role } from '../supabase/functions/admin/accounts.ts'
export { archiveDomain, roles, roleLabel, mayManage, type Role, type Credentials } from '../supabase/functions/admin/accounts.ts'
export const kinds = {
  camera: 'Kamera', lens: 'Objektiv', drone: 'Drohne',
  laptop: 'Laptop', mic: 'Mikrofon', headphones: 'Kopfhörer', tripod: 'Stativ'
}
// Existing devices can keep their previous category when edited.
export const kindLabels = { ...kinds, other: 'Sonstiges' }
export type Profile = Account & { org?: string; member?: boolean; suspended?: boolean; id: string; name: string; email: string; blocked: boolean }
export type Device = { id: string; name: string; kind: keyof typeof kindLabels; description: string; image: string; active: boolean }
export type Loan = { borrower?: string; id: string; device_id: string; user_id: string; started: string; due: string | null; returned: string | null; checked: string | null; checked_by?: string | null }
export type Reservation = { id: string; device_id: string; user_id: string; starts: string; ends: string; cancelled_at?: string | null }
export function canCancel(user: Profile, slot: Reservation) {
  return user.role === 'admin' || (user.role === 'office' && slot.user_id === user.id)
}
export type Inventory = { profiles: Profile[]; devices: Device[]; loans: Loan[]; reservations: Reservation[] }
export type OrganisationTotals = {
  devices:number; members:number; pending:number; loans:number; openLoans:number; reservations:number
}
export type Organisation = { id:string; name:string; role:Role } & Partial<OrganisationTotals>
export type Snapshot = Inventory & { me: Profile; organisations?: Organisation[]; invitations?: (Organisation & {expires:string})[]; sentInvitations?: SentInvitation[] }
export type SentInvitation = {id:string; name:string; email:string; role:Role; expires:string}
export type Action =
  | { type: 'createOrganisation'; name:string }
  | ({ type: 'deleteOrganisation'; org:string; name:string } & OrganisationTotals)
  | { type: 'respond'; org:string; accept:boolean; expires:string }
  | { type:'withdrawInvitation'|'dismissInvitation'|'resendInvitation'; id:string; expires:string }
  | { type: 'removeMember'; id:string }
  | { type: 'changeRole'; id:string; role:Role; previous:Role }
  | { type: 'suspend'; id:string; blocked:boolean }
  | { type: 'adminReturn'; device:string; id:string }
  | { type: 'borrow' | 'return'; device: string }
  | { type: 'reserve'; device: string; starts: string; ends: string }
  | { type: 'cancelReservation'; device: string; id: string }
  | { type: 'save'; item: Device; create: boolean }
  | { type: 'deleteDevice'; id: string; name: string }
  | { type: 'check'; id: string }
  | { type: 'block'; id: string; blocked: boolean }
  | { type: 'deleteAccount'; id: string }
  | { type: 'invite'; org?:string; name: string; email: string; role: Role | 'developer' }
  | { type: 'createTest'; role: Role }

export const validId = /^[A-Z0-9][A-Z0-9_-]{0,39}$/
export function scanId(input: string, origin: string) {
  let id = input.trim()
  if (!validId.test(id.toUpperCase())) {
    try {
      const url = new URL(id)
      id = url.origin === origin ? url.searchParams.get('geraet') ?? '' : ''
    } catch { return '' }
  }
  return validId.test(id.toUpperCase()) ? id.toUpperCase() : ''
}

export function availability(data: Inventory, device: Device, user: string, now = Date.now()) {
  const loan = data.loans.find(l => l.device_id === device.id && !l.returned)
  const mine = loan?.user_id === user
  const slots = data.reservations.filter(r => !r.cancelled_at && r.device_id === device.id && Date.parse(r.ends) > now)
    .sort((a,b) => Date.parse(a.starts) - Date.parse(b.starts))
  const current = slots.find(r => Date.parse(r.starts) <= now)
  const next = slots.find(r => Date.parse(r.starts) > now)
  const free = device.active && !loan && (!current || current.user_id === user)
  const label = mine ? 'Bei dir' : !device.active ? 'Inaktiv' : loan ? 'Ausgeliehen' :
    current ? (free ? 'Für dich reserviert' : 'Reserviert') : 'Verfügbar'
  return { free, label, mine, loan, current, next }
}
