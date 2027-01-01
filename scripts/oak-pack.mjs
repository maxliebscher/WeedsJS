// Writes the oaks as one module file, the worker included: node scripts/oak-pack.mjs <folder>
// The file only imports three/webgpu and three/tsl.
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'

const folder=process.argv[2]
if(!folder)throw new Error('Name a folder')
const at=p=>fileURLToPath(new URL('../src/canopy/'+p,import.meta.url))
const bundle=async(entry,format,plugins=[])=>{
  const [out]=[].concat(await build({configFile:false,logLevel:'warn',plugins,build:{write:false,minify:true,target:'es2022',
    lib:{entry,formats:[format],name:'trees',fileName:'x'},rollupOptions:{external:/^three/}}}))
  return out.output.find(f=>f.type==='chunk').code
}
const worker=await bundle(at('worker.js'),'iife'),pack=at('plant.js')
const code=await bundle(at('index.js'),'es',[{name:'inline-worker',enforce:'pre',transform(text,id){
  if(resolve(id.split('?')[0])!==resolve(pack))return
  const from="new Worker(new URL('./worker.js',import.meta.url),{type:'module'})"
  if(!text.includes(from))throw new Error('The worker call has changed')
  return `const source=new Blob([${JSON.stringify(worker)}],{type:'text/javascript'})\nlet link\n`+text.replace(from,"new Worker(link??=URL.createObjectURL(source))")
}}])
await mkdir(folder,{recursive:true})
await writeFile(resolve(folder,'oaks.js'),'/*! WeedsJS oaks, MIT License */\n'+code)
console.log(`oaks.js ${(code.length/1024).toFixed(0)} KB, of which the worker ${(worker.length/1024).toFixed(0)} KB`)
