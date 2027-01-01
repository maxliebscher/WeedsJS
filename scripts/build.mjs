import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { labBundle } from './lab-bundle.mjs'

// Relative links and embedded scripts let each page run from a project
// subpath or a local folder. Each page keeps the license of its dependencies.
const read = file => readFile(file, 'utf8')
const license = await read('LICENSE')
const threeLicense = await read(new URL('../LICENSE', import.meta.resolve('three')))
const notice = await read('NOTICE')
const notices = '\n<!-- WeedsJS\n' + license.trim() + '\n\nThree.js\n' + threeLicense.trim() + '\n\n' + notice.trim() + '\n-->\n'

await mkdir('dist', { recursive: true })
for (const [page, entry] of [['backlight', 'backlight'], ['broadleaves', 'broadleaves'], ['mature', 'mature'], ['willows', 'willows'], ['arches', 'arches'], ['index', 'main'], ['example', 'example'], ['plants', 'plants'], ['contact', 'contact'], ['climbers', 'climbers'], ['moss', 'moss'], ['trees', 'trees'], ['turf', 'turf'], ['rows', 'rows'], ['grove', 'grove'], ['cards', 'cards'], ['coat', 'coat'], ['shrubs', 'shrubs']]) {
  // Name pages to build just those.
  if (process.argv.length > 2 && !process.argv.includes(page)) continue
  const html = await read('lab/' + page + '.html')
  const code = await labBundle('lab/' + entry + '.js')
  const tag = '<script type="module" src="./' + entry + '.js"></script>'
  if (!html.includes(tag)) throw new Error('Missing module tag in ' + page)
  const js = code.replaceAll('</script', '<\\/script')
  const content = html.replace(tag, () => '<script type="module">' + js + '</script>')
  await writeFile('dist/' + page + '.html', content + notices)
}
