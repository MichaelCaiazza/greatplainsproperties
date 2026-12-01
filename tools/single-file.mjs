// The preview: the whole app as one self-contained HTML file (code, styles, brand images, favicon inlined), opening
// with sample deals. Nothing is sent anywhere; whatever you change stays in that browser. Not the real app: that's
// `npm run build` / `npm run deploy`, which never contains the sample data.
import { createRequire } from 'module'
const esbuild = createRequire(import.meta.url)('esbuild') // comes with vite
import { readFileSync, writeFileSync } from 'fs'
const r = await esbuild.build({ entryPoints: ['src/main.jsx'], bundle: true, write: false, outdir: '/tmp/x', format: 'iife', jsx: 'automatic', loader: { '.js': 'jsx' }, define: { 'process.env.NODE_ENV': '"production"', __PREVIEW__: 'true' }, minify: true, legalComments: 'none' })
let js = r.outputFiles.find((f) => f.path.endsWith('.js')).text
const css = r.outputFiles.find((f) => f.path.endsWith('.css')).text
const uri = (p) => 'data:image/png;base64,' + readFileSync('public' + p).toString('base64')
for (const p of ['/brand/key-green.png', '/brand/key-cream.png', '/brand/logo-green.png', '/brand/logo-cream.png']) js = js.split(p).join(uri(p))
js = js.replace(/<\/script/gi, '<\\/script')
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<title>Great Plains Properties (preview)</title>
<link rel="icon" type="image/png" href="${uri('/icons/favicon-64.png')}" />
<link rel="apple-touch-icon" href="${uri('/icons/apple-touch-icon.png')}" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap" rel="stylesheet" />
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script>${js}</script>
</body>
</html>
`
writeFileSync('gpp-deals-preview.html', html)
console.log((html.length / 1024).toFixed(0) + ' KB')
