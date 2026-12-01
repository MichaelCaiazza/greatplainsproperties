// Property photos: stored in R2 under the signed-in email, read by a Workers AI vision model.
//   POST   /api/photos?deal=<id>            body: the image (JPEG, resized in the browser) → { id }
//   GET    /api/photos/<deal>/<id>           → the image (only your own)
//   DELETE /api/photos/<deal>/<id>
//   POST   /api/photos/read { deal, id }     → { tags: { room, items: [{ item, condition, note }], concerns } }
// The model only tags what it sees (src/model/rehab.js keeps it to a fixed vocabulary); prices come from your cost table.
import { photoPrompt, parsePhotoTags } from '../src/model/rehab.js'

export const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct'
const MAX_BYTES = 8 * 1024 * 1024
const ID = /^[a-z0-9-]{4,40}$/
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json;charset=UTF-8', 'cache-control': 'no-store' } })
const keyOf = (email, deal, id) => `${email}/${deal}/${id}`
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export function toDataUrl(bytes, type) {
  let s = ''
  const u8 = new Uint8Array(bytes)
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
  return `data:${type};base64,${btoa(s)}`
}

// Meta's licence must be accepted once per account before this model answers; do it the first time it's asked.
export async function runVision(env, image, prompt = photoPrompt(), max_tokens = 700) {
  const input = { messages: [{ role: 'user', content: prompt }], image, max_tokens }
  try { return await env.AI.run(VISION_MODEL, input) } catch (e) {
    if (!/agree|licen[cs]e/i.test(String(e?.message || e))) throw e
    await env.AI.run(VISION_MODEL, { prompt: 'agree' })
    return env.AI.run(VISION_MODEL, input)
  }
}

export async function handlePhotos(request, env, url, email) {
  if (!env.PHOTOS) return json({ error: 'Photo storage isn’t set up: add the R2 bucket (SETUP.md).' }, 503)
  const method = request.method
  const parts = url.pathname.split('/').filter(Boolean) // api, photos, ...
  if (parts.length === 2 && method === 'POST') {
    const deal = url.searchParams.get('deal') || ''
    if (!ID.test(deal)) return json({ error: 'Which deal?' }, 400)
    const type = (request.headers.get('content-type') || '').split(';')[0]
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'Photos must be JPEG, PNG or WebP.' }, 415)
    const body = await request.arrayBuffer()
    if (!body.byteLength) return json({ error: 'Empty photo.' }, 400)
    if (body.byteLength > MAX_BYTES) return json({ error: 'That photo is over 8 MB.' }, 413)
    const id = newId()
    await env.PHOTOS.put(keyOf(email, deal, id), body, { httpMetadata: { contentType: type } })
    return json({ id, bytes: body.byteLength })
  }
  if (parts.length === 3 && parts[2] === 'read' && method === 'POST') {
    if (!env.AI) return json({ error: 'AI is off.' }, 503)
    const { deal, id } = await request.json().catch(() => ({}))
    if (!ID.test(deal || '') || !ID.test(id || '')) return json({ error: 'Which photo?' }, 400)
    const obj = await env.PHOTOS.get(keyOf(email, deal, id))
    if (!obj) return json({ error: 'Photo not found.' }, 404)
    try {
      const r = await runVision(env, toDataUrl(await obj.arrayBuffer(), obj.httpMetadata?.contentType || 'image/jpeg'))
      const tags = parsePhotoTags(r?.response ?? r?.description ?? '')
      if (!tags) return json({ error: 'The AI couldn’t read that photo. Try again, or set the items yourself.' }, 502)
      return json({ tags, model: VISION_MODEL })
    } catch (e) {
      const msg = String(e?.message || e)
      return json({ error: /limit|quota|neuron|429|capacity/i.test(msg) ? 'Today’s free AI allowance is used up. It resets tomorrow.' : `AI error: ${msg.slice(0, 200)}` }, 502)
    }
  }
  if (parts.length === 4) {
    const [, , deal, id] = parts
    if (!ID.test(deal) || !ID.test(id)) return json({ error: 'Which photo?' }, 400)
    const key = keyOf(email, deal, id)
    if (method === 'GET') {
      const obj = await env.PHOTOS.get(key)
      if (!obj) return new Response('Not found', { status: 404 })
      return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } })
    }
    if (method === 'DELETE') { await env.PHOTOS.delete(key); return json({ ok: true }) }
  }
  return json({ error: 'No such endpoint.' }, 404)
}
