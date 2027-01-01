import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,DirectionalLight,Frustum,GLSLNodeBuilder,HemisphereLight,Matrix4,Mesh,MeshBasicNodeMaterial,PCFShadowMap,
  PerspectiveCamera,Scene,Vector3,WebGPURenderer,WGSLNodeBuilder} from 'three/webgpu'
import {lights} from 'three/tsl'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createSurfaceMaterial} from 'groundsjs/nodes'
import {footLayers} from '../lab/footprints.js'
import {createGrass} from '../src/grass.js'
import {treeLight} from '../src/canopy/light.js'
import {castsInto} from '../src/canopy/visibility.js'
import {jobs} from '../src/canopy/prepare.js'
import {plantTrees} from '../src/canopy/plant.js'
import {autumnShift,createCanopy} from '../src/canopy/forest.js'
import {emptyCharts} from '../src/canopy/early.js'
import {countCanopy} from '../scripts/canopy-budget.mjs'
import {unpack} from '../lab/packed.js'
import {clumpShade,meadow,terrainOf,trackSun,createParkland,siteCover} from '../lab/parkland.js'
import {places,views,detail,lane,shade,stand,regeneration,seedling,fringe,deeper,woodLitter} from '../lab/stands.js'
import {growCanopy,heightAt} from '../src/canopy/tree.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {crownProfile,edgeCover,edgeStems,roof,woodGaps} from '../scripts/canopy-coverage.mjs'

test('the wood keeps its overhead cover with many small real gaps in the foreground',()=>{
  const all=places({scene:'wood',kind:'beech'}),list=all.filter(p=>stand.includes(p.habit)),at=terrainOf(all)
  const models=new Map(seedsOf.beech.map((seed,i)=>[seed,growCanopy('beech',{seed,habit:stand[i],later(){}})]))
  const cover=roof(list,models,[0,0]).cover
  assert.ok(cover>.86&&cover<.92,'upper canopy '+cover)
  for(const [share,limit] of [[1,1.2],[.25,2],[.125,3]]){
    const {areas,thirds}=woodGaps(list,models,at,share,views.wood)
    assert.ok(thirds.every(n=>n>=12),'lit samples across the view '+thirds)
    const flecks=areas.filter(a=>a>=.125)
    assert.ok(flecks.length>=8&&flecks[0]<=limit,share+' patches '+flecks.length+' largest '+flecks[0])
  }
})

test('three forms of young beech carry level sprays, with smaller seedlings among them',()=>{
  const list=places({scene:'wood',kind:'beech'})
  const tops=[]
  for(const habit of regeneration){
    const group=list.filter(p=>p.habit===habit)
    assert.ok(group.length>=80)
    const {seed,age}=group[0],tree=growCanopy('beech',{seed,age,height:heightAt(age),habit,later(){}})
    const {slope,top}=crownProfile(tree)
    assert.ok(slope<.08&&tree.count>=300,'mean vertical component '+slope+' shoots '+tree.count)
    tops.push(top)
  }
  assert.ok(tops[0]>tops[2]+.7&&tops[2]>tops[1]+1.5,'leader, leaning and forked '+tops)
  const small=list.filter(p=>p.habit===seedling)
  assert.ok(small.length>=60&&small.every(p=>heightAt(p.age)*p.scale*p.tall<1),'seedlings '+small.length)
  const {age,seed}=small[0],tree=growCanopy('beech',{seed,age,height:heightAt(age),habit:seedling,later(){}})
  assert.ok(tree.count>=8&&tree.count<=24,'seedling shoots '+tree.count)
  assert.ok(deeper(places({scene:'wood',kind:'beech',age:.6})).length===230)
})

test('the wood camera sees the floor within the range of three-dimensional twigs',()=>{
  const list=places({scene:'wood',kind:'beech'}),at=terrainOf(list),[x,y,z,a,b,c]=views.wood
  const camera=new PerspectiveCamera(46,16/9,.1,4000),p=new Vector3()
  camera.position.set(x,y+at(x,z),z);camera.lookAt(a,b+at(a,c),c);camera.updateMatrixWorld()
  const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  const litter=woodLitter('beech'),half=litter.size[0]*litter.scale/2
  let area=0,nearest=Infinity
  for(let u=-half;u<half;u+=.125)for(let v=-half;v<half;v+=.125){
    p.set(u,at(0,0)+.05,v)
    if(!frustum.containsPoint(p)||p.y<at(u,v))continue
    const d=p.distanceTo(camera.position)
    nearest=Math.min(nearest,d)
    if(d<6.45*litter.scale)area+=.125**2
  }
  assert.ok(litter.bedType==='forest'&&half===17)
  assert.ok(area>15,'foreground inside twig range '+area+' m², nearest floor '+nearest)
})

test('the ragged autumn edge carries low leaves above the grass across all four species',()=>{
  for(const kind of Object.keys(seedsOf)){
    const list=places({scene:'edge',kind}).filter(p=>p.habit===fringe),models=new Map()
    for(const {seed,age} of list)if(!models.has(seed))models.set(seed,growCanopy(kind,{seed,habit:fringe,age,height:heightAt(age),later(){}}))
    const {fraction,longest,below}=edgeCover(list,models)
    assert.ok(fraction>.85&&longest<=2&&below<.01,kind+' low '+fraction+' gap '+longest+' buried '+below)
    assert.ok(list.some(p=>p.at[2]>-6)&&list.some(p=>p.at[2]<-10))
    if(kind==='beech'){
      const all=places({scene:'edge',kind})
      const grown=new Map(seedsOf[kind].map(seed=>[seed,growCanopy(kind,{seed,later(){}})]))
      const stems=edgeStems(all,p=>(p.age===1?grown:models).get(p.seed),views.edge,terrainOf(all))
      const mean=stems.reduce((sum,p)=>sum+p.seen,0)/stems.length
      assert.ok(stems.length===6&&stems.filter(p=>p.seen>.7).length>=3&&mean>.60,'stem visibility '+mean)
    }
  }
})

test('the edge staggers autumn across crowns while summer and winter stay in sync',()=>{
  const {autumnSpread}=detail('edge')
  for(const season of [0,.5,1,2.5,3])assert.ok(autumnShift(season,autumnSpread).length()===0)
  assert.ok(autumnShift(2,0).length()===0)
  const offset=autumnShift(2,autumnSpread),bins=[0,0,0,0]
  for(const p of places({kind:'beech',scene:'edge'})){
    // Mid-light, median shoot and median leaf. Count green, yellow,
    // transitioning and copper crowns, independently of final lighting.
    const phase=1.62+offset.x*p.warm+offset.y-.5-((1-p.warm)*.45-.12)-.125
    bins[phase<.22?0:phase<.62?1:phase<.94?2:3]++
  }
  assert.ok(bins.every(n=>n>16),'colour cohorts '+bins)
})

test('colour and separate depth shaders build without a device, including a bounded bark loop',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer),camera=new PerspectiveCamera()
  const stand=countCanopy([tree],[{at:[0,0,0]}],{shadowLayer:1,autumnSpread:1,season:2})
  const scene=new Scene(),sun=new DirectionalLight(),sky=new HemisphereLight()
  sun.castShadow=true;scene.add(sun,sky)
  // Generate source only, without init(), a device or a browser.
  for(const Builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
    const renderer=new WebGPURenderer({canvas:{width:1,height:1},antialias:true,forceWebGL:Builder===GLSLNodeBuilder})
    renderer.hasFeature=()=>false;renderer.hasCompatibility=()=>true
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=PCFShadowMap
    renderer._bindings={getSharedBindGroup:group=>group}
    const seen=new Set()
    for(const source of stand.group.children){
      const {geometry,material,castShadow}=source,key=material.id+'/'+castShadow
      if(!geometry.index||seen.has(key))continue
      seen.add(key)
      const m=castShadow?new MeshBasicNodeMaterial():material
      if(castShadow){m.positionNode=material.castShadowPositionNode;m.maskNode=material.maskShadowNode}
      const mesh=new Mesh(geometry,m),builder=new Builder(mesh,renderer)
      mesh.receiveShadow=!castShadow
      builder.scene=scene;builder.material=builder.context.material=m;builder.camera=camera
      builder.lightsNode=lights(castShadow?[]:[sun,sky])
      builder.build()
      const v=builder.vertexShader,f=builder.fragmentShader
      assert.ok(v.length>500&&f.length>300&&!/undefined|NaN/.test(v+f))
      if(geometry.attributes.bough&&!castShadow)assert.ok(f.includes('break;')&&(f.match(/texture(?:Sample)?Grad/g)??[]).length<20)
      if(source.userData.per&&!castShadow){
        const sample=Builder===WGSLNodeBuilder?'textureSampleGrad(':'textureGrad(',cut=f.indexOf('discard;')
        assert.ok(f.indexOf(sample)>=0&&f.indexOf(sample)<cut&&cut<f.lastIndexOf(sample),'reject empty masks before reading normals')
      }
      if(castShadow&&Builder===WGSLNodeBuilder){
        assert.ok(!v.includes('textureSampleLevel('),'no volume lookup on depth pass')
        if(geometry.attributes.bough)assert.ok(!f.includes('textureSample'))
        else assert.ok(f.includes('textureSampleGrad(')&&f.includes('discard;'))
      }
      if(castShadow)m.dispose()
    }
    const twigs=stand.group.children.filter(m=>m.geometry.attributes.baseEnd)
    assert.ok(twigs.length===1&&!twigs[0].castShadow&&twigs[0].geometry.attributes.link.itemSize===4)
    assert.ok(seen.size===8,'colour and depth programs including one local twig program '+seen.size)
  }
  stand.dispose()
})

test('the first oak uses its real crown before fine wood and full sheets, with just two initial programs',async()=>{
  const bytes=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[name,tree]]=unpack(Uint8Array.from(bytes).buffer),charts=emptyCharts([tree]).oak
  const scene=new Scene(),camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(3,1.7,33);camera.lookAt(0,7.8,0)
  let built=0,draws=0,small=null,preview=null,first=0,inFrame=false
  async function drawFrame(draw){
    assert.ok(!inFrame)
    inFrame=true
    const n=draws
    try{draw()}finally{inFrame=false}
    assert.ok(draws===n+1)
  }
  const createRenderPipeline=()=>{},backend={createRenderPipeline}
  const renderer={backend,_pipelines:{isReady:true},initTexture(){},async compileAsync(){built++},render(){assert.ok(inFrame);draws++}}
  const frame=globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame=f=>{assert.ok(backend.createRenderPipeline===createRenderPipeline);queueMicrotask(f)}
  const worker=()=>{
    const w={terminate(){},postMessage:({id,job,kind})=>queueMicrotask(()=>{
      if(job==='preview'){
        small=jobs.preview({kind})
        w.onmessage({data:{id,result:small}})
      }else{
        assert.ok(job==='tree'&&!!preview,'defer fine growth')
        w.onmessage({data:{id,result:{},more:2}})
        for(let i=0;i<2;i++)w.onmessage({data:{id,late:tree.wood[2]}})
      }
    })}
    return w
  }
  try{
    const store=new Map([[name,tree],['pictures oak',charts.pictures],['cork',charts.cork],['bark oak',charts.bark]])
    const stand=await plantTrees(places(),{threads:1,worker,prepared:k=>store.get(k),far:false,shadowLayer:1,
      stage:{renderer,scene,camera,drawFrame,onPreview:c=>{
        assert.ok(built===2&&draws<=6,'initial programs '+built+' draws '+draws)
        assert.ok(c.group.parent===scene&&c.trees[0].packets===tree.packets)
        preview=c;first=c.update(camera,0,undefined,1440).triangles
      }}})
    await stand.complete
    assert.ok(small.pictures.width===16*48&&small.pictures.height===10*48)
    assert.ok(!preview.group.parent&&scene.children.length===1)
    // The test loop did not render while the two late meshes arrived.
    // Count their one-triangle uploads, then compare the settled view.
    const draw=()=>stand.update(camera,0,undefined,1440).triangles
    assert.ok(first>30000&&draw()===first+1&&draw()===first+1&&draw()===first)
    assert.ok(built===5,'two initial programs, two leaf programs and the local twig program, got '+built)
    assert.ok(!tree.wood[0]&&!!stand.trees[0].wood[0],'do not mutate a prepared tree')
    stand.dispose()
    assert.ok(!scene.children.length)
  }finally{globalThis.requestAnimationFrame=frame}
})

test('a busy pool copies each far model once and a discarded scene releases queued jobs',async()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer),chart=emptyCharts([tree]).oak
  const model={...tree,wood:[tree.wood[2],tree.wood[2],...tree.wood.slice(2)]}
  const list=[1,2,3].map(seed=>({seed,kind:'oak',at:[seed*30,0,0]}))
  const prepared=name=>name.startsWith('tree ')?model:({'cork':chart.cork,'bark oak':chart.bark,'pictures oak':chart.pictures})[name]
  const frame=globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame=f=>queueMicrotask(f)
  try{
    for(const cancel of [false,true]){
      let posted=0,busy=false,closed=0,start
      const first=new Promise(r=>{start=r})
      const worker=()=>{
        const w={terminate(){closed++},postMessage({job,id,rows}){
          assert.ok(!busy&&job==='far'&&rows===undefined,'one copy per turn')
          busy=true;posted++;start()
          queueMicrotask(()=>{
            busy=false
            if(!cancel)w.onmessage({data:{id,result:{normal:new Uint8Array(64),cover:new Uint8Array(64),centre:[0,9,0],radius:11}}})
          })
        }}
        return w
      }
      const canopy=await plantTrees(list,{worker,threads:2,prepared})
      await first
      if(cancel)canopy.dispose()
      await canopy.complete
      if(!cancel)canopy.dispose()
      assert.ok(closed===2&&posted===(cancel?1:3),'workers closed '+closed+' sends '+posted)
    }
  }finally{globalThis.requestAnimationFrame=frame}
})

test('large shoot sheets upload one layer at a time and empty distant maps stay off the queue',async()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer),trees=[tree,{...tree,kind:'beech'}],bark=emptyCharts(trees)
  for(const [i,t] of trees.entries()){
    const width=1280,height=800,slab=()=>new Uint8Array(width*height*4).fill(i+1)
    Object.assign(bark[t.kind].pictures,{width,height,normal:slab(),cover:slab()})
  }
  const stand=createCanopy(trees,[{at:[0,0,0]},{at:[20,0,0],tree:1}],{bark,far:'later',farSheet:4,shadowLayer:1})
  const scene=new Scene(),camera=new PerspectiveCamera(46,16/9,.1,1000),loads=[],far=[]
  let frame=0
  scene.add(stand.group)
  const renderer={backend:{},initTexture(t){
    if(!t.isDataArrayTexture)return
    if(t.image.width===4){
      assert.ok(t.layerUpdates.size===1&&t.layerUpdates.has(1)&&t.source.dataReady)
      far.push(frame);t.clearLayerUpdates()
      return
    }
    assert.ok(t.image.width===1280&&t.layerUpdates.size===1)
    const i=[...t.layerUpdates][0]
    assert.ok(t.image.data[i*t.image.width*t.image.height*4]===i+1)
    assert.ok(t.mipmapsAutoUpdate===(i===1))
    loads.push(frame);t.clearLayerUpdates()
  },render(){
    for(const mesh of stand.group.children)if(mesh.visible)assert.ok(mesh.geometry.drawRange.count===3)
  }}
  await stand.warm(renderer,scene,camera,async()=>{frame++},true)
  assert.ok(!far.length&&loads.length===4&&new Set(loads).size===4,'layers on frames '+loads)
  camera.position.set(0,7,500);camera.lookAt(0,7,0)
  const draw=()=>stand.update(camera,0,{},1440)
  assert.ok(draw().far===0)
  await stand.setFar(1,{normal:new Uint8Array(64),cover:new Uint8Array(64),radius:10,centre:[0,9,0]},async()=>{frame++})
  assert.ok(draw().far===1&&far.length===2&&far[1]>far[0])
  stand.dispose()
})

test('the sun sees shadow geometry behind the eye, and rejects trees outside its map',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer)
  const light=treeLight('day',{reach:58,shadow:4096}),follow=trackSun(light)
  const camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(0,1.7,-30);camera.lookAt(0,1.7,-60)
  const stand=countCanopy([tree],[{at:[0,0,0]}],{shadowLayer:1})
  const draw=x=>{
    const shadow=follow(x,0,0,0,stand)
    return stand.update(camera,0,{x:0,z:0},1440,shadow)
  }
  draw(0)
  const back=draw(0)
  assert.ok(back.triangles===0&&back.shadowTriangles>20000,'off camera '+back.triangles+' / '+back.shadowTriangles)
  for(const m of stand.group.children)if(m.visible)assert.ok(m.castShadow&&m.layers.test(light.sun.shadow.camera.layers)&&!m.layers.test(camera.layers))
  assert.ok(draw(400).shadowTriangles===0)
  camera.lookAt(0,7,0)
  const front=draw(0)
  assert.ok(front.triangles>20000&&front.shadowTriangles===back.shadowTriangles)
  stand.dispose()
})

test('only a moving map drops casters whose shadows cannot reach the view',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer),camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(0,1.7,-30);camera.lookAt(0,1.7,-60)
  const stand=countCanopy([tree],[{at:[0,0,0]}],{shadowLayer:1})
  const side=trackSun(treeLight('day',{towards:[1,.8,0]})),behind=trackSun(treeLight('day',{towards:[0,.16,1]}))
  const draw=(sun,wind)=>stand.update(camera,1,{x:wind},1440,sun(0,0,0,wind,stand)).shadowTriangles
  const full=draw(side,0)
  assert.ok(full>20000&&draw(side,.3)===0,'a sideways ray stays behind the eye')
  assert.ok(draw(side,0)===full,'cache the entire map when the wind stops')
  assert.ok(draw(behind,.3)===full,'a low sun casts all the way into frame')
  stand.group.position.z=-46
  assert.ok(draw(side,.3)>20000,'translated canopy in front of the eye')
  stand.dispose()
})

test('the sun cull keeps every sampled caster on a ray through a receiver',()=>{
  const camera=new PerspectiveCamera(46,16/9,.1,500),clip=new Matrix4(),frustum=new Frustum()
  camera.position.set(-5,3,14);camera.lookAt(0,9,0);camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  const box=new Box3(),centre=new Vector3()
  for(const light of [[1,0,0],[0,1,0],[0,.12,-1],[-.8,1,.177],[.36,.1,1]]){
    const L=new Vector3(...light).normalize()
    for(const z of [-.9,.95,.998])for(const x of [-.999,0,.999])for(const y of [-.999,0,.999]){
      for(const d of [0,5,50,175]){
        centre.set(x,y,z).unproject(camera).addScaledVector(L,d)
        box.set(centre,centre).expandByScalar(.04)
        assert.ok(castsInto(box,frustum,L,0),'lost caster '+[x,y,z,d]+' light '+light)
      }
    }
  }
})

test('only covered crowns lose detail and the sun keeps seeing the same trees',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer),camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(0,7,32);camera.lookAt(0,7,0)
  // Rotate each tree about the eye. Sliding sideways would also change
  // distance and could independently put a tree in another detail band.
  function view(angle){
    const place=(d,a)=>({at:[d*Math.sin(a),0,32-d*Math.cos(a)]})
    const rows=[place(32,0),place(50,-angle),place(68,angle)]
    const canopy=countCanopy([tree],rows,{shadowLayer:1,far:false})
    canopy.update(camera,0,{},1440)
    const result=canopy.update(camera,1,{},1440)
    canopy.dispose()
    return result
  }
  const aligned=view(0),part=view(.12),apart=view(.45)
  assert.ok(aligned.covered===2&&apart.covered===0)
  assert.ok(apart.shoots===3*tree.count&&aligned.shoots>tree.count*1.25)
  assert.ok(aligned.shoots<part.shoots&&part.shoots<apart.shoots)
  assert.ok(apart.shadowTriangles===aligned.shadowTriangles)
})

test('in a tall stand a cropped crown leaves the visible stem and its whole shadow',()=>{
  const t=growCanopy('beech',{seed:2,habit:stand[0],later(){}})
  const canopy=countCanopy([t],[{at:[0,0,0]}],{shadowLayer:1,far:false})
  const camera=new PerspectiveCamera(25,1,.1,500)
  camera.position.set(0,.35,5);camera.lookAt(0,1.8,0)
  const draw=()=>canopy.update(camera,0,{},1440)
  draw()
  const low=draw()
  camera.lookAt(0,15,0)
  const high=draw()
  assert.ok(low.shoots===0&&low.triangles>0)
  assert.ok(high.shoots===t.count&&high.shadowTriangles===low.shadowTriangles)
  canopy.dispose()
})

test('a still view reuses draw lists, including wind, until state or levels change',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer),camera=new PerspectiveCamera(46,16/9,.1,1000)
  const stand=countCanopy([tree],[{at:[0,0,0]}],{shadowLayer:1})
  const follow=trackSun(treeLight()),light=follow(0,0,0,0,stand)
  const draw=(h=1440)=>stand.update(camera,10,{x:.3,z:.1},h,light)
  camera.position.set(0,2,30);camera.lookAt(0,7,0)
  draw()
  const a=draw()
  assert.ok(a===stand.update(camera,12,{x:.5},1440,light))
  const b=draw(720)
  assert.ok(a!==b&&b===draw(720))
  const c=draw()
  follow(400,0,0,0,stand)
  assert.ok(c.shadowTriangles>0&&!draw().shadowTriangles)
  camera.position.z=480
  stand.season=2
  const d=draw()
  assert.ok(d.triangles===2&&d.far===1&&draw()===d,'autumn ridge '+d.triangles)
  stand.season=3
  const e=draw()
  assert.ok(e.triangles>2&&e.far===0,'bare branches remain in 3D')
  stand.group.position.x=1000
  assert.ok(draw().triangles===0)
  stand.group.position.x=0;camera.position.z=6
  draw()
  stand.setWood(0,tree.wood[2])
  const f=draw(),g=draw()
  assert.ok(f!==g&&g===draw(),'fresh buffers leave the queue')
  stand.dispose()
})

test('a still sun map redraws on movement, new trees, season and the last gust',()=>{
  const follow=trackSun(treeLight()),trees={season:1}
  const check=(x,wind,source,dirty)=>{
    const s=follow(x,0,0,wind,source)
    assert.ok(s.autoUpdate===!!wind&&s.needsUpdate===dirty,'wind '+wind+' dirty '+s.needsUpdate)
    s.needsUpdate=false
  }
  check(0,0,trees,true);check(0,0,trees,false);check(1,0,trees,true)
  check(1,.4,trees,false);check(1,0,trees,true);check(1,0,trees,false)
  trees.season=2;check(1,0,trees,true);check(1,0,{season:2},true)
})

test('the site worker keeps the host’s cover, colour, relief and world coordinates',async()=>{
  const saved=globalThis.self
  let maps
  const receiver=globalThis.self={postMessage(value,transfer){maps=structuredClone(value,{transfer})}}
  try{
    await import('../lab/site-worker.js')
    const sites=[{at:[-1,0,-1.5],age:1,scale:.8},{at:[.9,0,-.8],age:.3,scale:.65}],span=4.2
    for(const where of ['wood','avenue']){
      receiver.onmessage({data:{places:sites,where,span}})
      const layers=footLayers(sites,shade[where],where==='avenue'?lane:null)
      const ref=createSurfaceMaterial({layers,textures:{},size:[span,span],quality:'high'})
      const prepared=siteCover(layers,{},maps)
      const a=ref.uniforms,b=prepared.uniforms
      assert.ok(b.gBox.value.equals(a.gBox.value))
      for(const key of ['gBake1','gMask','gMap']){
        const x=a[key].value.image,y=b[key].value.image
        if(key!=='gMap')assert.ok(x.width===y.width&&x.height===y.height)
        let different=0
        for(let i=0;i<x.data.length;i++){
          const expected=key==='gMask'?Math.round(255*x.data[i]):x.data[i]
          if(y.data[i%y.data.length]!==expected)different++
        }
        assert.ok(!different,where+' '+key+' samples changed '+different)
      }
      let disposed=0
      b.gMask.value.addEventListener('dispose',()=>disposed++)
      ref.dispose();prepared.dispose()
      assert.ok(disposed===1)
    }
  }finally{if(saved)globalThis.self=saved;else delete globalThis.self}
})

test('the day avenue admits light from both hemispheres without changing exposure or the sun',()=>{
  const renderer={},park=createParkland({renderer,scene:new Scene(),camera:new PerspectiveCamera()})
  function values(light,avenue){
    const {sky,sun}=park.setLight(light,{avenue,bright:1.1,north:40})
    return {above:sky.intensity*sky.color.g,below:sky.intensity*sky.groundColor.g,
      power:sun.intensity,exposure:renderer.toneMappingExposure}
  }
  for(const light of ['day','evening','haze']){
    const normal=values(light,false),lane=values(light,true)
    assert.ok(lane.power===normal.power&&lane.exposure===normal.exposure)
    if(light==='day'){
      assert.ok(lane.above>normal.above*1.4&&lane.above<normal.above*1.55)
      assert.ok(lane.below>normal.below*2.5&&lane.below<lane.above*.5)
    }else assert.ok(lane.above===normal.above&&lane.below===normal.below)
  }
})

test('grass clumps agree locally without repeating in strips',()=>{
  function correlation(dx,dz){
    let cross=0,a=0,b=0
    for(let i=0;i<150;i++)for(let j=0;j<125;j++){
      const x=i*.41,z=j*.51,p=clumpShade(x,z),q=clumpShade(x+dx,z+dz)
      cross+=p*q;a+=p*p;b+=q*q
    }
    return cross/Math.sqrt(a*b)
  }
  assert.ok(correlation(.12,0)>.8&&correlation(0,.12)>.8)
  for(const [x,z] of [[.7,0],[0,.7],[1.5,0],[0,1.5]])assert.ok(Math.abs(correlation(x,z))<.2,'large patch at '+[x,z])
  for(const d of [4.5,9,13.5])for(const axis of [[d,0],[0,d]])assert.ok(Math.abs(correlation(...axis))<.09,'repeat at '+axis)
})

test('near meadow roots keep small changes in height and shade without a common sweep',()=>{
  const camera=new PerspectiveCamera(65,1.8,.1,120),f=meadow([],()=>0)
  camera.position.set(0,1.7,0);camera.lookAt(0,.1,-5);camera.updateMatrixWorld()
  f.update(camera,0,0)
  let n=0,s=0,s2=0,l2=0,h=0,h2=0,dark=0,bright=0
  for(const m of f.group.children)if(m.visible){
    const g=m.geometry,{root,field,ground}=g.attributes
    for(let i=0;i<g.instanceCount;i++){
      if(Math.hypot(root.getX(i),root.getZ(i))>11)continue
      const a=field.getX(i),height=root.getW(i)
      n++;s+=a;s2+=a*a;l2+=ground.getZ(i)**2+ground.getW(i)**2
      h+=height;h2+=height**2
      dark+=a<.32;bright+=a>.9
    }
  }
  f.dispose()
  const sigma=Math.sqrt(s2/n-(s/n)**2),lean=Math.sqrt(l2/n),variation=Math.sqrt(h2/n-(h/n)**2)
  assert.ok(n>12000&&sigma>.09&&sigma<.16&&lean>.03&&lean<.08,'root count, shade, lean '+[n,sigma,lean])
  assert.ok(dark/n<.01&&bright/n<.08&&variation>.09&&variation<.14,'dark, bright, height deviation '+[dark/n,bright/n,variation])
})

test('the lab clips whole tufts, keeps visible roots and spreads even near work over frames',()=>{
  const camera=new PerspectiveCamera(46,16/9,.1,150)
  camera.position.set(1,1.7,2)
  let calls=0
  const options={extent:18,distance:17,quality:0,density:.4,height:.34,heightAt:(x,z)=>.16*Math.sin(x*.31+z*.22),densityAt:()=>{calls++;return 1}}
  const whole=createGrass(options),cut=createGrass({...options,cullTufts:true})
  const point=new Vector3()
  for(const [viewIndex,aim] of [-20,20,-20].entries()){
    camera.lookAt(3,3,aim)
    whole.update(camera,0)
    calls=0
    cut.update(camera,0,.3,null,false,800)
    assert.ok(calls<1000,'initial candidates '+calls)
    if(!viewIndex)assert.ok(cut.pending,'initial tile budget must request another frame')
    cut.update(camera,1)
    assert.ok(!cut.pending)
    const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const roots=new Set()
    let visible=0
    for(const field of [cut,whole])for(const m of field.group.children)if(m.visible){
      const g=m.geometry
      assert.ok(g.instanceCount<=g.attributes.root.count)
      for(let i=0;i<g.instanceCount;i++){
        point.fromBufferAttribute(g.attributes.root,i)
        const key=point.x+','+point.z
        if(field===cut){
          assert.ok(!roots.has(key),'duplicate '+key);roots.add(key)
        }else if(frustum.containsPoint(point)||frustum.containsPoint(point.setY(point.y+.24))){
          assert.ok(roots.has(key),'missing '+key);visible++
        }
      }
    }
    assert.ok(visible>50)
    const version=cut.group.children.reduce((s,m)=>s+m.geometry.attributes.root.data.version,0)
    cut.update(camera,2,.8)
    assert.ok(cut.group.children.reduce((s,m)=>s+m.geometry.attributes.root.data.version,0)===version,'still view uploaded twice')
  }
  cut.dispose();whole.dispose()
})

test('a budgeted meadow can move before distant tiles have buffers',()=>{
  const camera=new PerspectiveCamera(46,16/9,.1,150)
  const plot={extent:30,distance:23,quality:0,density:.3,cullTufts:true}
  const partial=createGrass(plot),direct=createGrass(plot)
  partial.update(camera,0,0,null,false,200)
  assert.ok(partial.pending)
  camera.position.set(17,2,8);camera.lookAt(-5,0,2)
  let steps=0
  do{partial.update(camera,0,0,null,false,800)}while(partial.pending&&++steps<300)
  assert.ok(steps>1&&steps<300)
  direct.update(camera,0)
  const roots=field=>{
    const ids=new Set()
    for(const m of field.group.children)if(m.visible){
      const g=m.geometry,a=g.attributes.root
      for(let i=0;i<g.instanceCount;i++)ids.add(a.getX(i)+','+a.getZ(i))
    }
    return ids
  }
  const a=roots(partial),b=roots(direct)
  assert.ok(a.size>100&&a.size===b.size)
  for(const id of b)assert.ok(a.has(id),'missing root '+id)
  partial.dispose();direct.dispose()
})

test('grass stays within the four camera budgets at unchanged density',()=>{
  for(const [scene,kind,max] of [['one','oak',750000],['grove','oak',690000],['avenue','lime',430000],['wood','beech',60000]]){
    const list=places({scene,kind}),at=terrainOf(list),[x,y,z,a,b,c]=views[scene]
    const camera=new PerspectiveCamera(46,16/9,.1,4000)
    camera.position.set(x,y+at(x,z),z);camera.lookAt(a,b+at(a,c),c)
    const field=meadow(list,at,shade[scene],scene==='avenue'?lane:null)
    field.update(camera,0,.3)
    let triangles=0
    for(const m of field.group.children)if(m.visible)triangles+=m.geometry.instanceCount*m.geometry.drawRange.count/3
    assert.ok(triangles>5000&&triangles<=max,scene+' '+triangles)
    field.dispose()
  }
})
