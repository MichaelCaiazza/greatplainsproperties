// Signing and encryption with TOKEN_KEY (a long random secret set with `wrangler secret put TOKEN_KEY`).
// signState: tamper-proof little notes (the session cookie, the sign-in round trip). seal/unseal: AES-GCM for
// anything stored that must stay secret even from someone reading the database (the RentCast key).
const enc = new TextEncoder(), dec = new TextDecoder()
const b64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0))
const keyBytes = async (env) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(env.TOKEN_KEY))))

async function hmac(env, text) {
  const k = await crypto.subtle.importKey('raw', await keyBytes(env), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(text))))
}
export async function signState(env, obj) { const p = b64(enc.encode(JSON.stringify(obj))); return `${p}.${await hmac(env, p)}` }
export async function readState(env, s) {
  const [p, sig] = String(s || '').split('.')
  if (!p || !sig || (await hmac(env, p)) !== sig) return null
  const o = JSON.parse(dec.decode(unb64(p)))
  return o.x && o.x < Date.now() ? null : o
}

const aesKey = async (env) => crypto.subtle.importKey('raw', await keyBytes(env), 'AES-GCM', false, ['encrypt', 'decrypt'])
export async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text)))
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12)
  return b64(out)
}
export async function unseal(env, s) {
  const raw = unb64(s)
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, await aesKey(env), raw.slice(12)))
}
