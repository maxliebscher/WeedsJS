import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {BoxGeometry,MeshStandardMaterial,OrthographicCamera,PerspectiveCamera,PlaneGeometry,ShaderLib,Vector3} from 'three'
import {createBiome,createCrop,createGrass,createHedge,createTrackProfile,createVineyard,createWallPlant,createWildflowers,createWildPlant} from 'weedsjs'
import {createPlantGeometry} from 'weedsjs/geometry'
import {createTreeCard} from 'weedsjs/cards'
import {createGrove,growLevels} from 'weedsjs/grove'
import {createTurf} from 'weedsjs/turf'
import {createRowCrops,rowLevels} from 'weedsjs/rows'
import {createFloating} from 'weedsjs/floating'
import {growConifer,growTree} from 'weedsjs/trees'
import {growShrub} from 'weedsjs/shrubs'
import {closeBark,closeLeaves,closePlant} from 'weedsjs/close'
import {createPalmateWind} from 'weedsjs/palmate'
import {ruderalShape} from '../src/ruderals.js'

const eye=(x,y,z,tx=0,ty=0,tz=0,fov=50,aspect=1.5)=>{const c=new PerspectiveCamera(fov,aspect,.1,500);c.position.set(x,y,z);c.lookAt(tx,ty,tz);c.updateMatrixWorld();return c}
const compiled=(m,lib=ShaderLib.standard)=>{const s={uniforms:{},vertexShader:lib.vertexShader,fragmentShader:lib.fragmentShader};m.onBeforeCompile(s);return s}
const same=(a,b,message)=>assert.ok(Buffer.from(a.array.buffer).equals(Buffer.from(b.array.buffer)),message)
const meshes=group=>{const out=[];group.traverse(o=>{if(o.isMesh)out.push(o)});return out}
function stage(){
  const gl={COLOR:1,clearBufferfv(){}};let target=null,alpha=1;const colour=new THREE.Color()
  return{capabilities:{maxTextureSize:4096},autoClear:true,shadowMap:{needsUpdate:false},getContext:()=>gl,getRenderTarget:()=>target,setRenderTarget:t=>{target=t},getClearAlpha:()=>alpha,getClearColor:c=>c.copy(colour),setClearColor(c,a){colour.copy(c);alpha=a},clear(){},render(){}}
}

test('cards of trees of different height do not share a program with foreign values',()=>{
  const [a,b]=[growTree('shrub',{seed:2,detail:'low'}),growTree('apple',{seed:2,detail:'low'})].map(t=>createTreeCard(stage(),t).material)
  if(a.customProgramCacheKey()===b.customProgramCacheKey())assert.equal(compiled(a).fragmentShader,compiled(b).fragmentShader)
  assert.notDeepEqual(compiled(a).uniforms.uStand?.value.toArray(),compiled(b).uniforms.uStand?.value.toArray())
})
test('a tree without leaves makes a card with finite values',()=>{
  const bare=growTree('apple',{seed:2,density:0});assert.equal(bare.leaves.attributes.position.count,0)
  const r=stage(),ground=[];r.getContext().clearBufferfv=(a,b,v)=>ground.push(...v)
  const s=compiled(createTreeCard(r,bare).material)
  assert.ok(ground.every(Number.isFinite))
  for(const name of ['uCrown','uShape','uCells'])assert.ok(s.uniforms[name].value.toArray().every(Number.isFinite),name)
  assert.ok(s.uniforms.uShape.value.toArray().every(v=>v>0));assert.ok(s.uniforms.uCrown.value.w>0)
})

test('the hook of a host is part of the key of close detail and palmate wind',()=>{
  for(const patch of [closeLeaves,closeBark,m=>closePlant(m,'cabbage'),m=>(createPalmateWind(m),m)]){
    const a=new MeshStandardMaterial(),b=new MeshStandardMaterial(),c=new MeshStandardMaterial()
    a.onBeforeCompile=s=>{s.vertexShader+='//a'};b.onBeforeCompile=s=>{s.vertexShader+='//b'}
    const keys=[a,b,c].map(m=>patch(m).customProgramCacheKey())
    assert.equal(new Set(keys).size,3);for(const m of [a,b,c])m.dispose()
  }
})
test('close detail asks a material that has rendered to compile again',()=>{
  for(const patch of [closeLeaves,closeBark,m=>closePlant(m,'cabbage')]){
    const m=new MeshStandardMaterial(),before=m.version;patch(m);assert.equal(m.version,before+1)
    patch(m);assert.equal(m.version,before+1);m.dispose()
  }
})
test('a garden leaf map is released with its last material',()=>{
  const a=closePlant(new MeshStandardMaterial(),'cabbage'),b=closePlant(new MeshStandardMaterial(),'chard'),map=compiled(a).uniforms.weedMap.value
  let freed=0;map.addEventListener('dispose',()=>freed++)
  a.dispose();assert.equal(freed,0)
  b.dispose();assert.equal(freed,1)
  const c=closePlant(new MeshStandardMaterial(),'cabbage')
  assert.notEqual(compiled(c).uniforms.weedMap.value,map);c.dispose()
})
test('a material that renders again after disposal holds its map again',()=>{
  const m=closePlant(new MeshStandardMaterial(),'carrot'),map=compiled(m).uniforms.weedMap.value
  let freed=0;map.addEventListener('dispose',()=>freed++)
  m.dispose();const first=freed;compiled(m);m.dispose();assert.equal(freed,first+1)
})

test('shadows of ordinary trees bend with their crowns',()=>{
  const wood=new MeshStandardMaterial(),leaves=new MeshStandardMaterial()
  const g=createGrove([growLevels('shrub',{seed:3},{low:60,far:Infinity})],[{at:[0,0,0]}],{wood,leaves})
  g.group.children.forEach((m,i)=>{
    assert.ok(m.customDepthMaterial?.isMeshDepthMaterial)
    const s=compiled(m.customDepthMaterial,ShaderLib.depth)
    assert.ok(s.vertexShader.includes('groveBend(stood,rootAt,'+(i%2?'1.':'0.')+')'))
  });g.dispose()
})

test('a hedge and a climber that cast shadows stay when they leave the picture',()=>{
  for(const make of [o=>createHedge({species:'yewHedge',...o}),o=>createWallPlant({species:'ivy',lod:'far',...o})]){
    for(const castShadow of [false,true]){
      const plant=make({castShadow})
      plant.update(eye(0,1.5,8,0,1,20),0)
      assert.equal(meshes(plant.group).some(m=>m.visible),castShadow);plant.dispose()
    }
  }
})

test('open biomes pass castShadow to their tall layers, borders keep it to the upper layers',()=>{
  for(const biome of ['meadow','reeds','thicket']){
    const b=createBiome({biome,castShadow:true,quality:0,extent:4});b.update(eye(0,2,3),0)
    const casting=meshes(b.group).filter(m=>m.castShadow).map(m=>m.name)
    assert.ok(casting.length,biome)
    if(biome==='thicket')assert.ok(casting.every(n=>/^(bramble|nettle)/.test(n)),casting.join())
    b.dispose()
  }
})

test('the tobacco pattern is not read for the other strips of a mixed valley',()=>{
  const b=createBiome({biome:'palatinate',quality:0})
  for(const x of [-4,2,4,6])for(let z=-15;z<=15;z+=1){
    const s=b.sample(x,z);assert.equal(s.density,1,x+','+z);assert.equal(s.height,1,x+','+z)
  }
  let gaps=0;for(let z=-15;z<=15;z++)gaps+=b.sample(0,z).density<1
  assert.ok(gaps>0);b.dispose()
})

test('a placement profile follows masks that changed',()=>{
  let m=1
  const p=createTrackProfile({paintMaskAt:()=>m})
  assert.equal(p.sample(0,0).paint,1);m=0;assert.equal(p.sample(0,0).paint,0)
  m=1;const full=p.grass.densityAt(0,0);m=0;assert.notEqual(p.grass.densityAt(0,0),full)
  let damp=.9
  const b=createBiome({biome:'meadow',quality:0,extent:4,moistureAt:()=>damp})
  assert.equal(b.sample(1,1).moisture,.9);damp=.1;assert.equal(b.sample(1,1).moisture,.1);b.dispose()
})

const drawn=field=>meshes(field.group).filter(m=>m.visible).reduce((n,m)=>n+m.geometry.instanceCount,0)
test('an undefined option keeps the default of a plant',()=>{
  for(const [create,options,key] of [[createWildPlant,{species:'dandelion'},'distance'],[createWildPlant,{species:'dandelion'},'jitter'],[createWildflowers,{},'jitter']]){
    const [a,b]=[options,{...options,[key]:undefined}].map(o=>{
      const f=create({...o,extent:30,seed:3});f.update(eye(0,3,6),0)
      const out=meshes(f.group).filter(m=>m.visible).map(m=>[m.geometry.instanceCount,...m.geometry.attributes.root.array.slice(0,8)]);f.dispose();return out
    })
    assert.deepEqual(b,a,key)
  }
})

test('a large floating plant cannot step over a narrow neighbour',()=>{
  const plate=(w,d)=>new PlaneGeometry(w,d).rotateX(-Math.PI/2)
  const water=createFloating({overlap:0})
  assert.ok(water.add(plate(.001,.3).translate(.016,0,0),{at:[0,0,0]}))
  assert.equal(water.add(plate(.1,.1),{at:[0,0,0],scale:3}),null)
})

test('turfs with different rings get their own programs and keep fractional tiles',()=>{
  const ring=o=>createTurf({rings:[{reach:15,density:30,parts:1,tile:4,...o}]}).rings[0].material
  assert.notEqual(ring().customProgramCacheKey(),ring({tile:8}).customProgramCacheKey())
  assert.notEqual(ring().customProgramCacheKey(),ring({reach:20}).customProgramCacheKey())
  assert.match(compiled(ring({tile:1.25})).vertexShader,/mod\(position\.xz[^;]*,1\.25000\)/)
  for(const tile of [0,-4,NaN])assert.throws(()=>ring({tile}),RangeError)
})
test('tiles on a slope stay while part of them is in the picture',()=>{
  const height=(x,z)=>.7*(x+z),turf=createTurf({sample(x,z,o){o.y=height(x,z)}}),f=new THREE.Frustum(),v=new Vector3()
  const reach=[15,38,95],tile=[4,8,16]
  // A steep look down a hillside: only a corner of one tile reaches into the picture.
  for(let once=0;once<1;once++){
    const turn=2.69,c=eye(0,24.83,0,Math.cos(turn)*10,24.83-10*Math.tan(63.38*Math.PI/180),Math.sin(turn)*10,44.37,1)
    turf.update(c);f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
    turf.rings.forEach((mesh,r)=>{
      const T=tile[r],has=new Set(Array.from({length:mesh.count},(_,i)=>mesh.instanceMatrix.array[i*16+12]+','+mesh.instanceMatrix.array[i*16+14]))
      for(let i=-6;i<6;i++)for(let j=-6;j<6;j++)for(const [a,b] of [[.02,.02],[.98,.02],[.02,.98],[.98,.98]]){
        v.set((i+a)*T,height((i+a)*T,(j+b)*T)+.1,(j+b)*T)
        if(v.distanceTo(c.position)<reach[r]*.6&&f.containsPoint(v))assert.ok(has.has(i*T+','+j*T),`ring ${r} tile ${i},${j}`)
      }
    })
  }
  turf.dispose()
})
test('a still camera builds no text keys for turf tiles',()=>{
  const turf=createTurf(),c=eye(0,2,0,10,0,0);turf.update(c)
  const count=turf.rings.map(m=>m.count),{get,set}=Map.prototype;let text=0
  Map.prototype.get=function(k){text+=typeof k==='string';return get.call(this,k)}
  Map.prototype.set=function(k,v){text+=typeof k==='string';return set.call(this,k,v)}
  try{turf.update(c)}finally{Map.prototype.get=get;Map.prototype.set=set}
  assert.equal(text,0);assert.deepEqual(turf.rings.map(m=>m.count),count);turf.dispose()
})

test('a conifer of one whorl has finite points and a broken number of whorls is refused',()=>{
  for(const whorls of [0,1,2]){const t=growConifer({whorls});assert.ok(t.leaves.attributes.position.array.every(Number.isFinite),String(whorls))}
  for(const whorls of [-1,2.5,NaN])assert.throws(()=>growConifer({whorls}),RangeError)
})
test('one field of a nested form can change',()=>{
  same(growShrub('azalea',{form:{frame:{stems:5}}}).leaves.attributes.position,growShrub('azalea').leaves.attributes.position)
  same(growShrub('bramble',{form:{whips:{count:13}}}).wood.attributes.position,growShrub('bramble').wood.attributes.position)
  assert.ok(growTree('apple',{fruit:.5,form:{fruit:{size:.05}}}).leaves.attributes.position.array.every(Number.isFinite))
})
test('willow refuses fruit like every form that bears none',()=>{
  assert.throws(()=>growTree('willow',{fruit:.5}),/bears no fruit/);assert.ok(growTree('willow',{detail:'far'}))
})

const crop=rowLevels('potato')
const planted=f=>f.meshes[0].flat().flatMap(m=>Array.from({length:m.count},(_,i)=>new Vector3().fromArray(m.instanceMatrix.array,i*16+12)))
test('culling keeps what orthographic and zoomed cameras see',()=>{
  const make=cull=>createRowCrops({cull,crops:[{levels:crop,row:.7,step:.35}],sample(x,z,o){o.crop=0}})
  const ortho=new OrthographicCamera(-30,30,15,-15,.1,500);ortho.position.set(0,10,0);ortho.rotation.x=-35.26*Math.PI/180
  const zoomed=eye(0,3,0,0,0,-8);zoomed.zoom=.35;zoomed.updateProjectionMatrix()
  for(const c of [ortho,zoomed]){
    const all=make(false),some=make(true);all.update(c);some.update(c);c.updateMatrixWorld()
    const f=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
    const has=new Set(planted(some).map(p=>p.x.toFixed(3)+p.z.toFixed(3)))
    const lost=planted(all).filter(p=>f.containsPoint(p)&&!has.has(p.x.toFixed(3)+p.z.toFixed(3)))
    assert.equal(lost.length,0)
  }
})
test('row crops release the material they made and leave the one of the host',()=>{
  for(const own of [null,new MeshStandardMaterial()]){
    const f=createRowCrops({...(own?{material:own}:{}),crops:[{levels:crop,row:.7,step:.35}],sample(x,z,o){o.crop=0}})
    let freed=0;f.meshes[0][0][0].material.addEventListener('dispose',()=>freed++);f.dispose();assert.equal(freed,own?0:1)
  }
})

test('a climber fitted to relief keeps its height',()=>{
  const height=1,plant=createWallPlant({species:'ivy',lod:'far',height,depthAt:()=>0})
  assert.throws(()=>plant.setHeight(2),RangeError);plant.setHeight(height);plant.dispose()
})

test('a ripe sunflower of the CPU geometry has shed its rays like the field',()=>{
  const g=createPlantGeometry('sunflower',{maturity:1,lod:'near'}),organ=g.attributes.organ,index=g.index
  let rays=0,seeds=0;for(let i=0;i<index.count;i++){const part=organ.getX(index.getX(i));rays+=part===3;seeds+=part===4}
  assert.equal(rays,0);assert.ok(seeds>0)
})

test('compact dock and burdock keep the stems of the detailed plant',()=>{
  const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z),direction=a=>vec(Math.cos(a),0,Math.sin(a))
  const h={vec,direction,across:d=>vec(-d.z,0,d.x),step:(p,d,f=0,up=0,side=0)=>p.clone().addScaledVector(d,f).add(vec(-d.z*side,up,d.x*side)),paint:()=>0}
  for(const kind of ['dock','burdock'])for(const variant of [0,1]){
    const stems=compact=>{
      const paths=[],b=new Proxy({stalk:path=>paths.push(path.map(p=>p.toArray().map(v=>v.toFixed(5)).join()).join(';'))},{get:(t,k)=>t[k]??(()=>0)})
      let n=0;const rng=()=>(n=(n*9301+49297)%233280)/233280
      ruderalShape(kind,b,rng,h,variant,compact);return paths
    }
    const full=new Set(stems(false))
    for(const path of stems(true))assert.ok(full.has(path),kind+' '+variant)
  }
})

test('moving the camera reuses the upload ranges and copies no views',()=>{
  for(const field of [createGrass({extent:60,distance:60,seed:4}),createCrop({species:'wheat',seed:4}),createVineyard({seed:4})]){
    const look=turn=>eye(0,1.7,0,Math.sin(turn)*10,1,-Math.cos(turn)*10)
    const ranges=()=>meshes(field.group).filter(m=>m.visible).flatMap(m=>Object.values(m.geometry.attributes).map(a=>a.data?.updateRanges?.[0]).filter(Boolean))
    field.update(look(0),0);field.update(look(.01),0);const first=new Set(ranges())
    const {subarray}=Float32Array.prototype;let views=0
    Float32Array.prototype.subarray=function(...a){views++;return subarray.apply(this,a)}
    try{field.update(look(.02),0)}finally{Float32Array.prototype.subarray=subarray}
    assert.equal(views,0)
    assert.ok(first.size);for(const r of ranges())assert.ok(first.has(r));field.dispose()
  }
})
