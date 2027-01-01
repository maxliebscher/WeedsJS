import { fileURLToPath } from 'node:url'
import * as tsl from 'three/tsl'
import { build, normalizePath } from 'vite'

// Vite uses forward slashes for relative imports inside Three. A native
// Windows path for the same module creates a second TSL graph and stack.
const facade = '\0lab-tsl'
const complete = ['specularColorBlended', 'instanceColor', 'VarNode', 'referenceAttribute'].every(key => key in tsl)
const peers = {
  name: 'lab-peers',
  enforce: 'pre',
  resolveId(id, importer) {
    if (id === '@oaks') return normalizePath(fileURLToPath(new URL('../src/canopy/index.js', import.meta.url)))
    if (!complete && id === 'three/tsl' && importer !== facade) return facade
    if (/^(three|groundsjs|allweatherjs)(\/|$)/.test(id)) {
      return normalizePath(fileURLToPath(import.meta.resolve(id)))
    }
  },
  load(id) {
    // Named TSL exports differ across peers. Use the renderer's own nodes.
    // On r185/186 referenceAttribute remains absent so the ground material
    // can choose its interleaved buffer fallback.
    if (id === facade) return `
      export * from 'three/tsl'
      import { TSL } from 'three/webgpu'
      export { VarNode } from 'three/webgpu'
      export const { specularColorBlended, instanceColor, referenceAttribute } = TSL
    `
  }
}

export function checkThreeModules(ids) {
  const seen = new Set()
  for (const id of ids) {
    const file = id.replaceAll('\\', '/').match(/\/three\/build\/(three[.\w]*\.js)(?:\?|$)/)?.[1]
    if (!file) continue
    if (seen.has(file)) throw new Error('Duplicate Three module in one bundle: ' + file)
    seen.add(file)
  }
}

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

export async function labBundle(entry) {
  const bundle = await build({
    configFile: false,
    cacheDir: 'test-results/.vite',
    logLevel: 'warn',
    // On Windows retain the resolved paths through junctions. This also
    // avoids a drive enquiry in a child process for each new build host.
    resolve: { dedupe: ['three'], preserveSymlinks: process.platform === 'win32' },
    plugins: [peers, workers],
    worker: { plugins: () => [peers] },
    build: {
      write: false,
      minify: process.env.PLAIN ? false : undefined,
      assetsInlineLimit: 1e8,
      rollupOptions: { output: { codeSplitting: false } },
      lib: { entry, formats: ['es'] }
    }
  })
  const { output } = Array.isArray(bundle) ? bundle[0] : bundle
  if (output.length !== 1 || !output[0].isEntry) throw new Error('Expected one inline module, got ' + output.map(o => o.fileName))
  checkThreeModules(Object.keys(output[0].modules))
  return output[0].code
}
