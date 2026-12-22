const local = 'http://localhost:5173'
const railway = 'https://gruppe6bljai-production.up.railway.app'
const groupProject = 'https://stjuchszfovtijydqmqk.supabase.co'

const testProject = 'https://elqypmufcmpcjtubzrgf.supabase.co'

export function deploymentAllowed(projectUrl: string, origin: string | null) {
  return projectUrl !== groupProject || origin === railway
}

export function canSendInvitations(projectUrl: string, redirect: string | null, sink: string | undefined) {
  if (projectUrl === groupProject) return redirect === railway + '/?einladung=1'
  return projectUrl === testProject && sink === 'configured'
}

// Keep this project's hosted origin out of unrelated Supabase deployments.
function allowedOrigins(projectUrl: string, configured: string | undefined) {
  return configured === undefined
    ? (projectUrl === groupProject ? [railway,local] : [local])
    : configured.split(',').map(value => value.trim().replace(/\/$/, '')).filter(Boolean)
}

export function appOrigin(projectUrl: string, configured: string | undefined, requested: string | null) {
  const allowed = allowedOrigins(projectUrl,configured)
  const origin = requested ?? allowed[0]
  return origin && allowed.includes(origin) ? origin : null
}

// The recipient may open the email on a different device from the admin.
export function invitationRedirect(projectUrl: string, configured: string | undefined) {
  const allowed = allowedOrigins(projectUrl,configured)
  const origin = allowed.find(value => {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return url.protocol === 'https:' && url.origin === value && url.hostname !== 'localhost'
  })
    ?? (projectUrl !== groupProject && allowed.includes(local) ? local : null)
  return origin ? origin + '/?einladung=1' : null
}
