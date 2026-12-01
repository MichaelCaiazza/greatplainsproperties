// Run before every build: copies VERSION from src/model/version.js into package.json and the service worker's
// cache name, so the version is only ever edited in one place.
import { readFileSync, writeFileSync } from 'node:fs'
const root = new URL('../', import.meta.url)
const { VERSION } = await import(new URL('src/model/version.js', root))
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
if (pkg.version !== VERSION) { pkg.version = VERSION; writeFileSync(new URL('package.json', root), JSON.stringify(pkg, null, 2) + '\n') }
const swUrl = new URL('public/sw.js', root)
const sw = readFileSync(swUrl, 'utf8').replace(/const CACHE = 'gppdeals-v[^']*'/, `const CACHE = 'gppdeals-v${VERSION}'`)
writeFileSync(swUrl, sw)
console.log(`Great Plains Properties ${VERSION}`)
