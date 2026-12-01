// Every push to main is a release: bump the version first.
//   npm run bump -- "One sentence on what changed."            → 0.2.6 → 0.2.7
//   npm run bump -- minor "One sentence on what changed."      → 0.2.6 → 0.3.0
// Updates VERSION and adds the CHANGELOG line (newest first) in src/model/version.js, then stamps package.json and
// the service worker's cache name (tools/stamp.mjs), so a new version also refreshes the installed app.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const file = new URL('../src/model/version.js', import.meta.url)
const args = process.argv.slice(2)
const part = ['major', 'minor', 'patch'].includes(args[0]) ? args.shift() : 'patch'
const note = args.join(' ').trim()
if (!note) { console.error('Say what changed: npm run bump -- "One sentence."'); process.exit(1) }
const src = readFileSync(file, 'utf8')
const cur = src.match(/export const VERSION = '(\d+)\.(\d+)\.(\d+)'/)
if (!cur) { console.error('No VERSION found in src/model/version.js'); process.exit(1) }
let [maj, min, pat] = cur.slice(1).map(Number)
if (part === 'major') { maj++; min = 0; pat = 0 } else if (part === 'minor') { min++; pat = 0 } else pat++
const next = `${maj}.${min}.${pat}`
const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' })
const esc = note.replace(/\\/g, '\\\\').replace(/'/g, '’')
const out = src.replace(cur[0], `export const VERSION = '${next}'`)
  .replace('export const CHANGELOG = [\n', `export const CHANGELOG = [\n  ['${next}', '${day}', '${esc}'],\n`)
writeFileSync(file, out)
execFileSync(process.execPath, [new URL('./stamp.mjs', import.meta.url).pathname], { stdio: 'inherit' })
console.log(`${cur.slice(1).join('.')} → ${next}`)
