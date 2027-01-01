import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {PerspectiveCamera,Scene} from 'three/webgpu'
import * as api from 'weedsjs/canopy'

const base=new URL('../',import.meta.url),read=path=>readFileSync(new URL(path,base),'utf8')
const manifest=JSON.parse(read('package.json'))

test('the published tree entries resolve with matching declarations and a closed dependency graph',()=>{
  const seen=new Set()
  function visit(url){
    if(seen.has(url.href))return
    seen.add(url.href)
    assert.ok(url.href.startsWith(new URL('src/',base).href),'runtime import outside src')
    const source=readFileSync(url,'utf8')
    for(const [,name] of source.matchAll(/(?:from\s*|import\s*\(|new URL\(\s*)['"]([^'"]+)['"]/g)){
      if(name.startsWith('.'))visit(new URL(name,url))
      else assert.ok(name==='three'||name.startsWith('three/'),'undeclared dependency '+name)
    }
  }
  for(const path of ['./canopy','./canopy/worker']){
    const entry=manifest.exports[path]
    assert.ok(entry.types.endsWith('.d.ts')&&Object.keys(entry)[0]==='types')
    const source=import.meta.resolve(manifest.name+path.slice(1))
    assert.ok(source===new URL(entry.default,base).href)
    visit(new URL(source))
    assert.ok(read(entry.types).includes('export'))
  }
  assert.ok(manifest.files.includes('src')&&manifest.files.includes('docs/BROADLEAVES.md'))
  assert.ok(manifest.sideEffects.includes(manifest.exports['./canopy/worker'].default))
  assert.ok(seen.size>12&&seen.has(import.meta.resolve('weedsjs/canopy/worker')))
  assert.throws(()=>import.meta.resolve('weedsjs/src/canopy/tree.js'),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'})
})

test('the runtime entry and its types expose the same documented planting and lighting API',()=>{
  const types=read(manifest.exports['./canopy'].types)
  const names=[...types.matchAll(/export (?:function|const) (\w+)/g)].map(m=>m[1]).sort()
  const supported=['plantTrees','plantOaks','plantBeeches','plantLimes','plantHornbeams','bakeTrees','lights','treeLight',
    'seedsOf','oakSeeds','limeSeeds','beechSeeds','hornbeamSeeds'].sort().join(' ')
  assert.ok(Object.keys(api).sort().join(' ')===supported&&names.join(' ')===supported)
  assert.ok(!/growCanopy|createCanopy|heightAt|GrownTree/.test(types))
  assert.ok(/twigTriangles: number/.test(types))
  assert.ok(Object.values(api.seedsOf).every(a=>a.length===5&&new Set(a).size===5))
  const profile=api.treeLight('evening')
  assert.ok(profile.sun.castShadow&&profile.sky.isHemisphereLight&&profile.exposure===api.lights.evening.exposure)
  profile.sun.shadow.dispose()
})

test('the package worker transfers real tree data and both fine levels into an application',async()=>{
  const host=globalThis.self,raf=globalThis.requestAnimationFrame,messages=[]
  const receiver={postMessage(data,transfer){messages.push(structuredClone(data,{transfer}))}}
  globalThis.self=receiver
  globalThis.requestAnimationFrame=f=>queueMicrotask(f)
  try{
    await import('weedsjs/canopy/worker')
    const kind='beech',seed=api.beechSeeds[0],age=.3
    receiver.onmessage({data:{id:5,job:'tree',kind,options:{seed,age,height:10.44}}})
    assert.ok(messages.length===3&&messages[0].more===2&&messages.every(m=>m.id===5&&!m.error))
    const {result:tree}=messages[0]
    assert.ok(tree.count>0&&tree.wood[2].index.length>0&&tree.packets.byteLength>0)
    tree.wood[1]=messages[1].late;tree.wood[0]=messages[2].late
    assert.ok(tree.wood.every(w=>w.index.length>0&&w.position.length>0))
    assert.ok(tree.wood[0].twigs instanceof Float32Array&&tree.wood[0].twigs.byteLength>0)
    assert.ok(tree.wood[0].spurs instanceof Float32Array&&!tree.wood[1].spurs)
    receiver.onmessage({data:{id:6,job:'preview',kind}})
    const {bark,cork,pictures}=messages[3].result
    const saved=new Map([['tree '+kind+' '+seed+' 18 age '+age,tree],['bark beech',bark],['cork',cork],['pictures beech',pictures]])
    const stand=await api.plantBeeches([{at:[0,0,0],seed:1,age}],{prepared:key=>saved.get(key),far:false})
    await stand.complete
    assert.ok(Object.keys(stand).sort().join(' ')==='complete dispose group info near season update warm')
    stand.season=1.8
    assert.ok(stand.season===1.8&&stand.info.draws===0&&stand.info.triangles===0)
    const camera=new PerspectiveCamera(45,1,.1,500)
    camera.position.set(0,2,100);camera.lookAt(0,5,0)
    const info=stand.update(camera,0,{x:0,z:0},1440)
    assert.ok(info===stand.info&&stand.near>0)
    assert.ok(info.draws>0&&info.triangles+info.shadowTriangles<=12000&&info.twigTriangles===0)
    const p=tree.packets
    camera.position.set(p[0],p[1]+.28,p[2]+.32);camera.lookAt(p[0],p[1],p[2])
    const close=stand.update(camera,0,{x:0,z:0},1440)
    assert.ok(close.twigTriangles>0&&close.twigTriangles<close.triangles)
    stand.dispose()

    // The short-lived view has the same public controls without completion.
    const scene=new Scene(),renderer={backend:{},compileAsync(){},initTexture(){},render(){}}
    const worker=()=>({terminate(){},postMessage({id,job}){
      assert.ok(job==='preview')
      queueMicrotask(()=>this.onmessage({data:{id,result:{bark,cork,pictures}}}))
    }})
    let first
    const stage={scene,camera,renderer,onPreview(value){first=value}}
    const mixed=await api.plantTrees([{at:[0,0,0],kind,seed,age}],{prepared:key=>saved.get(key),threads:1,worker,stage,far:false})
    await mixed.complete
    assert.ok(Object.keys(first).sort().join(' ')==='dispose group info near season update warm')
    assert.ok(!first.group.parent&&mixed.group.parent===scene)
    mixed.dispose()
    assert.ok(!scene.children.length)
  }finally{
    if(host)globalThis.self=host;else delete globalThis.self
    if(raf)globalThis.requestAnimationFrame=raf;else delete globalThis.requestAnimationFrame
  }
})

test('the lab entry is discoverable and every README tree picture exists',()=>{
  const part=read('README.md').split('### Broadleaf trees')[1].split('### Mature broadleaves')[0]
  const pictures=part.match(/docs\/media\/broadleaves\/[\w-]+\.webp/g)??[]
  assert.ok(pictures.length>0&&pictures.every(path=>existsSync(new URL(path,base))))
  assert.ok(read('lab/index.html').includes('href="./broadleaves.html"'))
  assert.ok(read('docs/API.md').includes('(BROADLEAVES.md)'))
  assert.ok(read('docs/BROADLEAVES.md').includes('weedsjs/canopy/worker'))
})
