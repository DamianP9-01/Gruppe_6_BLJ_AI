const local = 'http://localhost:5173'
const railway = 'https://gruppe6bljai-production.up.railway.app'

// Keep this project's hosted origin out of unrelated Supabase deployments.
export function appOrigin(projectUrl: string, configured: string | undefined, requested: string | null) {
  const allowed = configured === undefined
    ? (projectUrl === 'https://stjuchszfovtijydqmqk.supabase.co' ? [railway,local] : [local])
    : configured.split(',').map(value => value.trim().replace(/\/$/, '')).filter(Boolean)
  const origin = requested ?? allowed[0]
  return origin && allowed.includes(origin) ? origin : null
}
