// A small OpenStreetMap location map, built from map tiles (no key, no library). OpenStreetMap's tile policy allows
// light use like this with the credit "© OpenStreetMap contributors" on the map. Pure math here; the picture is
// LocationMap in DealReport.jsx.
export const TILE = 256
export const tileUrl = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`

// Where a point falls in the whole world map at this zoom, in pixels.
export function worldPixel(lat, lng, zoom) {
  const size = TILE * 2 ** zoom
  const s = Math.sin((Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180)
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size }
}

// The tiles that cover a box halfW × halfH pixels either side of the point, each with its offset from the point.
export function tilesAround(lat, lng, zoom, halfW, halfH) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return []
  const p = worldPixel(lat, lng, zoom), n = 2 ** zoom, out = []
  for (let ty = Math.floor((p.y - halfH) / TILE); ty <= Math.floor((p.y + halfH) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue
    for (let tx = Math.floor((p.x - halfW) / TILE); tx <= Math.floor((p.x + halfW) / TILE); tx++) {
      const x = ((tx % n) + n) % n
      out.push({ key: `${zoom}/${x}/${ty}`, src: tileUrl(zoom, x, ty), dx: Math.round(tx * TILE - p.x), dy: Math.round(ty * TILE - p.y) })
    }
  }
  return out
}
