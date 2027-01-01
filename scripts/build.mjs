import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { labBundle } from './lab-bundle.mjs'

// The forest embeds three workers as well as Three. Compress the module as
// one dictionary, leaving the already compressed WebP and tree data alone.
// Reassemble bytes (not decoded strings) so even split UTF-8 stays intact.
function packedModule(js) {
  const assets = []
  const marker = '\0'
  if (js.includes(marker)) throw new Error('Unexpected NUL in module')
  const source = js.replace(/;base64,([A-Za-z0-9+/]{16384,}=*)/g, (_, data) => {
    assets.push(data)
    return ';base64,' + marker
  })
  const compressed = gzipSync(source, { level: 9 }).toString('base64')
  return `const assets = ${JSON.stringify(assets)}
const data = await fetch('data:application/gzip;base64,${compressed}')
const bytes = new Uint8Array(await new Response(data.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
const parts = []
let start = 0
for (let i = 0; i < assets.length; i++) {
  const end = bytes.indexOf(0, start)
  parts.push(bytes.subarray(start, end), assets[i])
  start = end + 1
}
parts.push(bytes.subarray(start))
const url = URL.createObjectURL(new Blob(parts, {type:'text/javascript'}))
try { await import(url) } finally { URL.revokeObjectURL(url) }`
}

// Relative links and embedded scripts let each page run from a project
// subpath or a local folder. Each page keeps the license of its dependencies.
const read = file => readFile(file, 'utf8')
const license = await read('LICENSE')
const threeLicense = await read(new URL('../LICENSE', import.meta.resolve('three')))
const notice = await read('NOTICE')
const notices = '\n<!-- WeedsJS\n' + license.trim() + '\n\nThree.js\n' + threeLicense.trim() + '\n\n' + notice.trim() + '\n-->\n'

await mkdir('dist', { recursive: true })
const style = (await read('lab/bar.css')).replace('./previews.webp', 'data:image/webp;base64,' + (await readFile('lab/previews.webp')).toString('base64'))
for (const [page, entry] of [['canopy', 'canopy'], ['oaks', 'oaks'], ['backlight', 'backlight'], ['broadleaves', 'broadleaves'], ['mature', 'mature'], ['willows', 'willows'], ['arches', 'arches'], ['index', 'main'], ['example', 'example'], ['plants', 'plants'], ['contact', 'contact'], ['climbers', 'climbers'], ['moss', 'moss'], ['trees', 'trees'], ['turf', 'turf'], ['rows', 'rows'], ['grove', 'grove'], ['cards', 'cards'], ['coat', 'coat'], ['shrubs', 'shrubs']]) {
  // Name pages to build just those.
  if (process.argv.length > 2 && !process.argv.includes(page)) continue
  const html = (await read('lab/' + page + '.html')).replace('<link rel="stylesheet" href="./bar.css">', () => '<style>' + style + '</style>')
  const code = await labBundle('lab/' + entry + '.js')
  const tag = '<script type="module" src="./' + entry + '.js"></script>'
  if (!html.includes(tag)) throw new Error('Missing module tag in ' + page)
  const js = page === 'broadleaves' && !process.env.PLAIN ? packedModule(code) : code.replaceAll('</script', '<\\/script')
  const content = html.replace(tag, () => '<script type="module">' + js + '</script>')
  await writeFile('dist/' + page + '.html', content + notices)
}
