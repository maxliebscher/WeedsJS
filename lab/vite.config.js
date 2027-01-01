import {realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('..',import.meta.url))
export default {
  // GroundsJS finds its maps next to its modules, so leave it unbundled.
  optimizeDeps:{exclude:['groundsjs','allweatherjs'],include:['three','three/webgpu','three/tsl']},
  // OAKS points the page at a built pack instead of the sources.
  resolve:{dedupe:['three'],alias:{'@oaks':process.env.OAKS??fileURLToPath(new URL('../src/canopy/index.js',import.meta.url))}},
  // Shared checkouts may link node_modules from elsewhere.
  server:{fs:{allow:[root,realpathSync(root+'node_modules'),...process.env.OAKS?[fileURLToPath(new URL('.','file:///'+process.env.OAKS.replaceAll('\\','/')))]:[]]}}
}
