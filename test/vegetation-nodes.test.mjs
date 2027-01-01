import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {gunzipSync} from 'node:zlib'
import {REVISION} from 'three'
import {plantCatalog} from 'weedsjs/geometry'
import {labBundle,checkThreeModules} from '../scripts/lab-bundle.mjs'

test('lab rejects a split Three stack even across path separators or package roots',()=>{
  const id='C:/lab/node_modules/three/build/three.tsl.js'
  checkThreeModules([id,id.replace('.tsl.', '.webgpu.'),id.replace('.tsl.', '.module.')])
  for(const other of [id.replaceAll('/','\\'),id.replace('lab','nested')]){
    assert.throws(()=>checkThreeModules([id,other]),/Duplicate Three module/)
  }
})

test('bundled vegetation builds WGSL with real lights, shadows and instancing',async t=>{
  const code=await labBundle('test/vegetation-nodes.mjs')
  const packed=Uint8Array.from(gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))).buffer
  // Load the minified page module in memory without a browser or a temporary build on disk.
  const url=new URL('./vegetation-nodes.mjs?lab',import.meta.url).href
  const hook=registerHooks({load(id,context,next){
    return id===url?{source:code,format:'module',shortCircuit:true}:next(id,context)
  }})
  let current='module initialisation'
  const problems=new Set()
  // Three can catch a builder exception, report it and return a fallback shader.
  // Capture diagnostics even during imports, shadow compilation and disposal.
  function report(...args){
    const text=args.map(a=>typeof a==='string'?a:a instanceof Error?a.message:'').join(' ')
    problems.add(current+' - '+text.split('\n')[0].slice(0,240))
  }
  for(const method of ['warn','error'])t.mock.method(console,method,report)
  try{
    const {checkVegetation}=await import(url)
    const result=await checkVegetation({packed,onScene:name=>{current=name}})
    const {revision,trials,programs,depth,instances,shadowedLeaves,same}=result
    t.diagnostic('r'+revision+', '+trials+' scenes, '+programs+' shader stages, '+problems.size+' diagnostics')
    assert.ok(same,'renderer and vegetation must share one TSL instance')
    assert.ok(revision===REVISION&&trials>2*Object.keys(plantCatalog).length)
    assert.ok(programs>0&&depth>0&&instances>0&&shadowedLeaves>0,'missing shader, shadow, instancing or leaf receiver')
  }catch(error){report(error)}
  finally{hook.deregister()}
  assert.ok(!problems.size,[...problems].slice(0,12).join('\n'))
})
