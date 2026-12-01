// Sign in with Google or Microsoft (the same sign-in as Signal).
//
// Asks only for name and email (openid email profile). Who may sign in: ALLOWED_EMAILS in wrangler.toml, a
// comma-separated list or "*"; BLOCKED_EMAILS shuts people out even under "*". Both are checked on every request.
//
// Session: an HttpOnly, Secure, SameSite=Lax cookie holding {email, name, expiry} signed with TOKEN_KEY, 30 days,
// renewed while you use the app. No session table; signing out clears the cookie on that device.
import { signState, readState } from './sign.js'

const COOKIE = 'gppdeals_session'
const DAYS = 30
const RENEW_UNDER = 20 * 86400_000

// Microsoft: the email is the account's sign-in name (userPrincipalName), which only a verified domain owner can set,
// so it can't be spoofed into the allow-list the way the free-text "mail" field could.
const PROVIDERS = {
  google: {
    name: 'Google', auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', scope: 'openid email profile',
    id: (env) => env.GOOGLE_CLIENT_ID, secret: (env) => env.GOOGLE_CLIENT_SECRET, extra: { prompt: 'select_account' },
    who: async (f, tok) => { const w = await (await f('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok}` } })).json(); return { email: w.email_verified === false ? '' : w.email, name: w.name } },
  },
  microsoft: {
    name: 'Microsoft', auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token', scope: 'openid email profile User.Read',
    id: (env) => env.MS_CLIENT_ID, secret: (env) => env.MS_CLIENT_SECRET, extra: { prompt: 'select_account', response_mode: 'query' },
    who: async (f, tok) => { const w = await (await f('https://graph.microsoft.com/v1.0/me?$select=userPrincipalName,displayName', { headers: { Authorization: `Bearer ${tok}` } })).json(); return { email: w.userPrincipalName, name: w.displayName } },
  },
}
export const providerOn = (env, p) => !!(PROVIDERS[p] && PROVIDERS[p].id(env) && PROVIDERS[p].secret(env) && env.TOKEN_KEY)

const list = (v) => String(v || '').split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)
export function isAllowed(env, email) {
  if (!email) return false
  const e = String(email).toLowerCase(), allowed = list(env.ALLOWED_EMAILS)
  if (list(env.BLOCKED_EMAILS).includes(e)) return false
  return allowed.includes('*') || allowed.includes(e)
}

const cookieOf = (request) => {
  for (const part of (request.headers.get('Cookie') || '').split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === COOKIE) return decodeURIComponent(part.slice(i + 1)) }
  return null
}
export async function sessionFrom(request, env) {
  if (!env.TOKEN_KEY) return null
  const c = cookieOf(request)
  if (!c) return null
  const s = await readState(env, c).catch(() => null)
  if (!s || s.k !== 'session' || !s.e || !isAllowed(env, s.e)) return null
  return s
}
export async function sessionCookie(env, email, name, now = Date.now()) {
  const value = await signState(env, { k: 'session', e: String(email).toLowerCase(), n: name || '', x: now + DAYS * 86400_000 })
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`
}
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
export const shouldRenew = (s, now = Date.now()) => !!s && s.x - now < RENEW_UNDER

const redirect = (to, cookie) => { const h = new Headers({ Location: to, 'cache-control': 'no-store' }); if (cookie) h.append('Set-Cookie', cookie); return new Response(null, { status: 302, headers: h }) }
const json = (data, status = 200, cookie) => { const h = new Headers({ 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' }); if (cookie) h.append('Set-Cookie', cookie); return new Response(JSON.stringify(data), { status, headers: h }) }

// /auth/* — reachable without being signed in.
export async function handleAuth(request, env, url, fetchFn = (...x) => fetch(...x)) {
  const path = url.pathname
  if (path === '/auth/config') return json({ google: providerOn(env, 'google'), microsoft: providerOn(env, 'microsoft') })
  if (path === '/auth/signout') return request.method === 'POST' ? json({ ok: true }, 200, clearCookie()) : redirect('/', clearCookie())
  const m = path.match(/^\/auth\/(google|microsoft)\/(start|callback)$/)
  if (!m) return json({ error: 'No such endpoint' }, 404)
  const [, p, step] = m, P = PROVIDERS[p]
  const back = (msg) => redirect('/?signin_error=' + encodeURIComponent(msg))
  if (!providerOn(env, p)) return back(`Sign in with ${P.name} isn’t set up on this site yet.`)
  const redirectUri = `${url.origin}/auth/${p}/callback`
  if (step === 'start') {
    const state = await signState(env, { k: 'login', p, n: crypto.randomUUID(), x: Date.now() + 10 * 60_000 })
    return redirect(`${P.auth}?${new URLSearchParams({ client_id: P.id(env), redirect_uri: redirectUri, response_type: 'code', scope: P.scope, state, ...P.extra })}`)
  }
  if (url.searchParams.get('error')) return back(url.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : (url.searchParams.get('error_description') || url.searchParams.get('error')).slice(0, 200))
  const st = await readState(env, url.searchParams.get('state')).catch(() => null)
  if (!st || st.k !== 'login' || st.p !== p) return back('That sign-in link expired. Try again.')
  try {
    const body = new URLSearchParams({ client_id: P.id(env), client_secret: P.secret(env), grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: redirectUri, ...(p === 'microsoft' ? { scope: P.scope } : {}) })
    const tr = await fetchFn(P.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString() })
    const tok = await tr.json().catch(() => ({}))
    if (!tr.ok || !tok.access_token) return back(`${P.name} didn’t complete the sign-in (${tok.error || tr.status}).`)
    const w = await P.who(fetchFn, tok.access_token)
    const email = String(w.email || '').toLowerCase()
    if (!email.includes('@')) return back(`That ${P.name} account has no verified email address.`)
    if (!isAllowed(env, email)) return back(`${email} isn’t on the Great Plains Properties invite list.`)
    return redirect('/', await sessionCookie(env, email, w.name || ''))
  } catch (e) { return back(`Sign-in failed: ${String(e.message || e).slice(0, 120)}`) }
}
