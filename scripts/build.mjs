import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// Relative links and embedded scripts let each page run from a project
// subpath or a local folder. Each page keeps the license of its dependencies.
const read = file => readFile(file, 'utf8')
const license = await read('LICENSE')
const threeLicense = await read('node_modules/three/LICENSE')
const notice = await read('NOTICE')
const notices = '\n<!-- WeedsJS\n' + license.trim() + '\n\nThree.js\n' + threeLicense.trim() + '\n\n' + notice.trim() + '\n-->\n'

// Each page embeds its tree, site and weather workers as text.
const workers = {
  name: 'inline-workers',
  enforce: 'pre',
  transform(text, id) {
    const file = id.replaceAll('\\', '/')
    if (!/\/src\/canopy\/plant\.js$|\/lab\/parkland\.js$|\/allweatherjs\/src\/prepare\.js$/.test(file)) return
    const imports = []
    const code = text.replace(/new Worker\(new URL\('([^']+)',import\.meta\.url\),\{type:'module'\}\)/g, (_, path) => {
      const name = 'InlineWorker' + imports.length
      imports.push(`import ${name} from '${path}?worker&inline'\n`)
      return `new ${name}()`
    })
    if (!imports.length) throw new Error('The worker calls have changed in ' + file)
    return imports.join('') + code
  }
}

await mkdir('dist', { recursive: true })
for (const [page, entry] of [['broadleaves', 'broadleaves'], ['mature', 'mature'], ['willows', 'willows'], ['arches', 'arches'], ['index', 'main'], ['example', 'example'], ['plants', 'plants'], ['contact', 'contact'], ['climbers', 'climbers'], ['moss', 'moss'], ['trees', 'trees'], ['turf', 'turf'], ['rows', 'rows'], ['grove', 'grove'], ['cards', 'cards'], ['coat', 'coat'], ['shrubs', 'shrubs']]) {
  // Name pages to build just those.
  if (process.argv.length > 2 && !process.argv.includes(page)) continue
  const html = await read('lab/' + page + '.html')
  const bundle = await build({
    configFile: false,
    plugins: [workers],
    build: {
      write: false,
      minify: process.env.PLAIN ? false : undefined,
      assetsInlineLimit: 1e8,
      rollupOptions: { output: { codeSplitting: false } },
      lib: { entry: 'lab/' + entry + '.js', formats: ['es'] }
    }
  })
  const { output } = Array.isArray(bundle) ? bundle[0] : bundle
  if (output.length !== 1 || !output[0].isEntry) throw new Error('Expected one inline module, got ' + output.map(o => o.fileName))
  const tag = '<script type="module" src="./' + entry + '.js"></script>'
  if (!html.includes(tag)) throw new Error('Missing module tag in ' + page)
  const js = output[0].code.replaceAll('</script', '<\\/script')
  const content = html.replace(tag, () => '<script type="module">' + js + '</script>')
  await writeFile('dist/' + page + '.html', content + notices)
}
