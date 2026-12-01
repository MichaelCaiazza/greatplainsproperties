// Encryption with TOKEN_KEY (an optional long random secret). seal/unseal: AES-GCM for anything stored that must
// stay secret even from someone reading the database (the RentCast key).
const enc = new TextEncoder(), dec = new TextDecoder()
const b64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0))
const keyBytes = async (env) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(env.TOKEN_KEY))))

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
