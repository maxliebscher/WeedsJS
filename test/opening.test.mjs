import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {GLSLNodeBuilder,Mesh,MeshBasicNodeMaterial,PerspectiveCamera,Scene,WebGPURenderer,WGSLNodeBuilder} from 'three/webgpu'
import {plantBatch,plantTrees} from '../src/canopy/plant.js'
import {treeName} from '../src/canopy/prepare.js'
import {growCanopy,heightAt} from '../src/canopy/tree.js'
import {createCanopy} from '../src/canopy/forest.js'
import {emptyCharts} from '../src/canopy/early.js'
import {treeLight} from '../src/canopy/light.js'
import {openingSteps,showOpening} from '../lab/opening.js'
import {places,views,detail} from '../lab/stands.js'
import {terrainOf,trackSun} from '../lab/parkland.js'
import {unpack,unzip} from '../lab/packed.js'

const bytes=name=>readFileSync(new URL('../lab/'+name+'.bin',import.meta.url))
const read=name=>unpack(Uint8Array.from(gunzipSync(bytes(name))).buffer)
const wood=places({scene:'wood',kind:'beech'})
function setup(name){
  const scene=new Scene(),camera=new PerspectiveCamera(46,16/9,.1,4000),light=treeLight()
  const list=name==='wood'?places({scene:name,kind:'beech'}):places(),at=terrainOf(list)
  for(const p of list)p.at[1]+=at(p.at[0],p.at[2])
  const [x,y,z,a,b,c]=views[name]
  camera.position.set(x,y+at(x,z),z);camera.lookAt(a,b+at(a,c),c)
  const data=read(name==='wood'?'wood':'start'),options=detail(name)
  scene.add(light.group)
  return {scene,camera,light,list,data,options}
}
test('the opening wood contains the actual ten seeds and their live sprays',async()=>{
  const data=await unzip(new Response(bytes('wood'))),seen=new Set()
  assert.ok(bytes('wood').length<2000000&&bytes('start').length<1300000)
  for(const {kind,seed,habit,age} of wood){
    const key=treeName('tree',kind,seed,18,habit,age)
    if(seen.has(key))continue
    seen.add(key)
    const t=data.get(key),grown=growCanopy(kind,{seed,habit,age,height:heightAt(age),later(){}})
    assert.ok(t?.count===grown.count&&t.packets.length===grown.count*12)
    assert.ok(t.sky.length===t.count&&t.sky.some(x=>x>100))
    assert.ok(t.packets.every((x,j)=>Math.abs(x-grown.packets[j])<.0005),'stale packets, run scripts/bake-start.mjs')
    for(const i of [2,3]){
      const w=t.wood[i],v=grown.wood[i]
      assert.ok(w.position.length>0&&w.position.every((x,j)=>Math.abs(x-v.position[j])<.0005))
      assert.ok(w.index.length>0&&w.index.every((x,j)=>x===v.index[j]&&3*x<w.position.length))
    }
  }
  assert.ok(seen.size===10&&data.size===11)
})

test('opening geometry works before workers or full textures with the same camera and LOD',async()=>{
  for(const name of ['one','wood']){
    const {scene,camera,light,list,data,options}=setup(name)
    const previous=globalThis.requestAnimationFrame,loads=[]
    let frames=0,built=0,draws=0
    const renderer={backend:{},compileAsync(){built++},initTexture(t){loads.push([frames,t.image.data.byteLength])},render(){draws++}}
    globalThis.requestAnimationFrame=f=>{frames++;queueMicrotask(f)}
    try{
      const preview=await showOpening(list,data,options,{scene,camera,renderer,drawFrame:async f=>{frames++;f()}})
      preview.light(light)
      const shadow=trackSun(light)(0,0,0,.3,preview)
      const info=preview.update(camera,0,{x:.3,z:.1},1440,shadow)
      assert.ok(info.draws>0&&info.triangles>30000&&info.triangles<1200000&&info.shoots>=10000)
      assert.ok(!info.close.some(Boolean)&&info.shadowTriangles>10000)
      assert.ok(!!preview.group.parent&&draws<=5&&built===2,'first programs '+built+' draws '+draws)
      assert.ok(loads.length===2&&loads.every(([,bytes])=>bytes<5e6))
      if(name==='wood')assert.ok(loads[0][0]!==loads[1][0])
      assert.ok(!preview.group.children.some(m=>m.geometry.attributes.link))
      const originals=Array.from(data).filter(([key])=>key.startsWith('tree ')).map(([,tree])=>tree)
      for(const [i,model] of preview.trees.entries()){
        const before=originals[i],p=model.packets,source=before.packets,sky=before.sky??data.get('sky')
        assert.ok(p!==source)
        let different=0
        for(let j=0;j<model.count;j++){
          const k=12*j
          if(p[k+9]!==source[k+9]||p[k+10]!==source[k+10]||(p[k+11]<0)!==(source[k+11]<0)||
            Math.abs(p[k+11])!==1+sky[j])different++
        }
        assert.ok(!different,'changed motion, foot or skylight '+different)
      }
      preview.dispose();assert.ok(!preview.group.parent)
    }finally{globalThis.requestAnimationFrame=previous}
  }
})
test('opening stem and shoot materials build for both backends including the depth pass',()=>{
  const {scene,camera,light,list,data,options}=setup('wood')
  const steps=openingSteps(list,data,options)
  let result
  do{result=steps.next()}while(!result.done)
  const stand=result.value
  stand.light(light)
  for(const Builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
    const renderer=new WebGPURenderer({canvas:{width:1,height:1},antialias:true,forceWebGL:Builder===GLSLNodeBuilder})
    renderer.hasFeature=()=>false;renderer.hasCompatibility=()=>true
    renderer._bindings={getSharedBindGroup:group=>group}
    const seen=new Set()
    for(const {material,geometry,castShadow} of stand.group.children){
      const key=material.id+'/'+castShadow
      if(!geometry.index||seen.has(key))continue
      seen.add(key)
      const m=castShadow?new MeshBasicNodeMaterial():material
      if(castShadow){m.positionNode=material.castShadowPositionNode??material.positionNode;m.maskNode=material.maskShadowNode}
      const builder=new Builder(new Mesh(geometry,m),renderer)
      builder.scene=scene;builder.material=builder.context.material=m;builder.camera=camera
      builder.build()
      const v=builder.vertexShader,f=builder.fragmentShader
      assert.ok(v.length>500&&f.length>200&&!/undefined|NaN|texture_3d|sampler3D\s+\w+/.test(v+f))
      if(!geometry.attributes.normal)assert.ok(f.includes('discard;'))
      if(castShadow)m.dispose()
    }
    assert.ok(seen.size===4)
  }
  stand.dispose()
})

test('full shoot and bark charts reach every row in bounded WebGPU copies',async()=>{
  const oak=read('start').values().next().value
  const models=[oak,{...oak,kind:'lime'}],bark=emptyCharts(models)
  for(const [i,t] of models.entries()){
    const width=2560,height=1600,slab=k=>new Uint8Array(4*width*height).fill(k+i)
    Object.assign(bark[t.kind].pictures,{width,height,normal:slab(1),cover:slab(3)})
  }
  const bytes=1024*2048*4
  Object.assign(bark.oak.bark,{width:1024,height:2048,colour:new Uint8Array(bytes),surface:new Uint8Array(bytes)})
  const canopy=createCanopy(models,[{at:[0,0,0]},{at:[60,0,0],tree:1}],{far:false,bark})
  const scene=new Scene(),camera=new PerspectiveCamera(),copies=new Map(),frames=new Set()
  let frame=0
  scene.add(canopy.group)
  const renderer={backend:{isWebGPUBackend:true},render(){},
    initTexture(t){
      if(t.image.data.byteLength<=6e6)return
      assert.ok(!t.source.dataReady&&!t.mipmapsAutoUpdate)
      copies.set(t,0)
    },
    copyTextureToTexture(strip,target,region,at){
      const {width,height,data}=strip.image,d=target.image
      assert.ok(width===d.width&&data.byteLength<=4194304&&data.byteLength===width*height*4)
      assert.ok(!frames.has(frame)&&!target.source.dataReady);frames.add(frame)
      const offset=4*(at.z*d.height+at.y)*width
      assert.ok(offset===copies.get(target)&&offset===data.byteOffset-d.data.byteOffset&&data.buffer===d.data.buffer)
      const end=offset+data.length
      assert.ok(target.mipmapsAutoUpdate===(end===d.data.byteLength))
      copies.set(target,end)
    }}
  await canopy.warm(renderer,scene,camera,async()=>{frame++},true)
  assert.ok(copies.size===4&&frames.size>=20)
  for(const [t,n] of copies)assert.ok(t.source.dataReady&&t.mipmapsAutoUpdate&&n===t.image.data.byteLength)
  canopy.dispose()
})

test('a second planting reuses growth, late wood, bark and pictures without starting workers',async()=>{
  const oak=read('start').values().next().value
  const chart=emptyCharts([oak]).oak,shared=new Map(),places=[{at:[0,0,0],kind:'oak',seed:5}]
  const make=globalThis.Worker,frame=globalThis.requestAnimationFrame
  let open=0,stopped=0,posts=0
  globalThis.requestAnimationFrame=f=>queueMicrotask(f)
  globalThis.Worker=class {
    constructor(){open++}
    terminate(){stopped++}
    postMessage({id,job}){
      posts++
      queueMicrotask(()=>{
        if(job==='tree'){
          this.onmessage({data:{id,more:2,result:{...oak}}})
          for(let k=0;k<2;k++)this.onmessage({data:{id,late:oak.wood[2]}})
        }else{
          assert.ok(job==='far')
          this.onmessage({data:{id,result:{normal:new Uint8Array(64),cover:new Uint8Array(64),radius:10,centre:[0,9,0]}}})
        }
      })
    }
  }
  try{
    const options={threads:1,farSheet:4,prepared:k=>({'cork':chart.cork,'bark oak':chart.bark,'pictures oak':chart.pictures})[k]}
    const front=await plantBatch(places,options,shared)
    await front.complete
    assert.ok(open===1&&posts===2&&stopped===1&&shared.size===5)
    const back=await plantTrees(places,{...options,prepared:k=>shared.get(k)})
    await back.complete
    assert.ok(open===1&&posts===2&&stopped===1)
    assert.ok(back.trees[0].wood[0]===front.trees[0].wood[0]&&back.trees[0].far===front.trees[0].far)
    front.dispose();back.dispose()
  }finally{
    globalThis.requestAnimationFrame=frame
    if(make)globalThis.Worker=make;else delete globalThis.Worker
  }
})
