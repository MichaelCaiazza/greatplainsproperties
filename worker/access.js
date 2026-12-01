// Sign-in is Cloudflare Access, as in DealDesk: Access sits in front of the Worker, signs the person in (a one-time
// code by email, or whatever login methods the Access team has), and passes the request on with a signed token.
//
// Every request is checked here, failing closed:
//   1. With ACCESS_TEAM and ACCESS_AUD set (recommended), the token in Cf-Access-Jwt-Assertion must verify: RS256,
//      signed by the team's current keys, this application's audience, not expired. Its email is the person.
//   2. Without them, the Cf-Access-Authenticated-User-Email header Access adds is trusted, exactly as DealDesk does.
//      Safe only while Access covers every address the Worker answers on (preview URLs are off in wrangler.toml).
//   3. Either way the email must be on ALLOWED_EMAILS ("*" for anyone Access lets in) and not on BLOCKED_EMAILS.
// DEV_EMAIL (in .dev.vars, for `wrangler dev` only) stands in when there's no Access at all.

const list = (s) => String(s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
export function isAllowed(env, email) {
  if (!email) return false
  const e = String(email).toLowerCase(), allowed = list(env.ALLOWED_EMAILS)
  if (list(env.BLOCKED_EMAILS).includes(e)) return false
  return allowed.includes('*') || allowed.includes(e)
}

const b64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0))
const team = (env) => String(env.ACCESS_TEAM || '').trim().replace(/^https?:\/\//, '').replace(/\.cloudflareaccess\.com.*$/, '')

// The team's signing keys, cached per isolate for an hour (Access rotates them every few weeks, overlapping).
let certs = { team: '', at: 0, keys: [] }
async function keysFor(env, fetcher = fetch) {
  const t = team(env)
  if (certs.team === t && Date.now() - certs.at < 3600e3 && certs.keys.length) return certs.keys
  const r = await fetcher(`https://${t}.cloudflareaccess.com/cdn-cgi/access/certs`)
  if (!r.ok) throw new Error(`Access keys: ${r.status}`)
  const { keys = [] } = await r.json()
  certs = { team: t, at: Date.now(), keys }
  return keys
}

export async function verifyAccessJwt(env, token, { now = Date.now(), fetcher } = {}) {
  const parts = String(token || '').split('.')
  if (parts.length !== 3) return null
  let head, body
  try { head = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); body = JSON.parse(new TextDecoder().decode(b64u(parts[1]))) } catch { return null }
  if (head.alg !== 'RS256') return null
  const aud = Array.isArray(body.aud) ? body.aud : [body.aud]
  if (!aud.includes(String(env.ACCESS_AUD).trim())) return null
  if (!body.exp || body.exp * 1000 < now) return null
  if (body.iss && body.iss !== `https://${team(env)}.cloudflareaccess.com`) return null
  const jwk = (await keysFor(env, fetcher)).find((k) => k.kid === head.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  return ok && body.email ? String(body.email).toLowerCase().trim() : null
}

// → { email } for a signed-in, allowed person; { error, status } otherwise.
export async function accessUser(request, env, opts) {
  let email = null
  if (env.ACCESS_TEAM && env.ACCESS_AUD) {
    const token = request.headers.get('Cf-Access-Jwt-Assertion') || (request.headers.get('Cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1]
    email = token ? await verifyAccessJwt(env, token, opts).catch(() => null) : null
  } else {
    email = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase().trim() || null
  }
  if (!email && env.DEV_EMAIL) email = String(env.DEV_EMAIL).toLowerCase().trim()
  if (!email) return { status: 401, error: 'Not signed in. This app is protected by Cloudflare Access.' }
  if (!isAllowed(env, email)) return { status: 403, email, error: `${email} doesn’t have access to Great Plains Properties.` }
  return { email }
}
