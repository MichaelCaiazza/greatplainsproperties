// Fast lead capture on a phone: speech to text for a lead said out loud (Whisper on Workers AI), and the vision model
// reading a photographed list, mailer or flyer into properties. Nothing is stored; the app shows what came back and
// you choose what to add.
//   POST /api/capture/voice { audio: base64 16 kHz mono WAV } → { text }
//   POST /api/capture/scan  (image/jpeg|png|webp body)       → { leads: [{ address, asking, beds, baths, sqft, notes }], text }
import { runVision, toDataUrl } from './photos.js'
import { scanPrompt, parseScanReply } from '../src/model/capture.js'

const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo'
const SPEECH_FALLBACK = '@cf/openai/whisper'
const MAX_IMAGE = 8 * 1024 * 1024
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' } })
const bytesOf = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return [...u] }

export async function handleCapture(request, env, url) {
  if (!env.AI) return json({ error: 'Workers AI isn’t bound to this Worker (wrangler.toml [ai]).' }, 503)
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  try {
    if (url.pathname === '/api/capture/voice') {
      const body = await request.json().catch(() => null)
      const audio = String(body?.audio || '').replace(/^data:[^,]*,/, '')
      if (!audio) return json({ error: 'No audio.' }, 400)
      if (audio.length > 6_000_000) return json({ error: 'That recording is too long. Keep it under a minute.' }, 413)
      let r
      try { r = await env.AI.run(SPEECH_MODEL, { audio, language: 'en', vad_filter: true, initial_prompt: 'A real estate lead: street address, city, asking price, condition.' }) }
      catch (e) {
        if (/limit|quota|neuron|429|capacity/i.test(String(e?.message || e))) throw e
        r = await env.AI.run(SPEECH_FALLBACK, { audio: bytesOf(audio) })
      }
      return json({ text: String(r?.text ?? '').replace(/\s+/g, ' ').trim() })
    }
    if (url.pathname === '/api/capture/scan') {
      const type = (request.headers.get('content-type') || '').split(';')[0]
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'Photos must be JPEG, PNG or WebP.' }, 415)
      const body = await request.arrayBuffer()
      if (!body.byteLength) return json({ error: 'Empty photo.' }, 400)
      if (body.byteLength > MAX_IMAGE) return json({ error: 'That photo is over 8 MB.' }, 413)
      const r = await runVision(env, toDataUrl(body, type), scanPrompt(), 1200)
      const text = String(r?.response ?? r?.text ?? '')
      return json({ leads: parseScanReply(text), text })
    }
    return json({ error: 'Not found' }, 404)
  } catch (e) {
    const msg = String(e?.message || e)
    return json({ error: /limit|quota|neuron|429/i.test(msg) ? 'The AI is busy or out of today’s free allowance. Try again later.' : `AI error: ${msg.slice(0, 200)}` }, 502)
  }
}
