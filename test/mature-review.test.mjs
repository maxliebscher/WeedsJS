import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Color,CubeTexture,PerspectiveCamera,Texture} from 'three'
import {growTree,growMatureTree,matureForms} from '../src/trees.js'
import {createMatureGrove} from '../src/grove.js'
import {frames} from '../src/mature.js'
import {matureMaterial} from '../src/grove-nodes.js'

const origin={at:[0,0,0]}
const grow=(kind,options)=>growMatureTree(kind,{seed:42,...options})
function check(tree,inspect,places=[origin],material){
  const grove=createMatureGrove([tree],places,{material})
  try{return inspect(grove.group.children,grove)}finally{grove.dispose()}
}
for(const kind of ['oak','horseChestnut'])test('1 atlas follows indexed petioles of '+kind,()=>{
  const tree=grow(kind)
  const atlas=()=>check(tree,([mesh])=>mesh.material.map.image.data)
  const first=atlas()
  // Move only wood vertices and remap their indices. Blades stay in place.
  for(const t of tree.twigs){
    const shift=t.position.length/3
    t.position.push(...t.position)
    for(let i=0;i<t.woodIndices;i++){
      const k=t.index[i]
      t.position.fill(0,k*3,k*3+3)
      t.index[i]+=shift
    }
  }
  const pixels=atlas()
  assert.ok(first.every((v,i)=>v===pixels[i]))
})
for(const [kind,options] of [['horseChestnut',{age:5}],['linden',{height:2}],['horseChestnut',{height:.48,seed:4}],['horseChestnut',{height:2,form:{leaf:[.12,.19,4]}}]])
  test('2 nonzero ambient light for '+kind+JSON.stringify(options),()=>check(grow(kind,options),meshes=>{
    for(const mesh of meshes)assert.ok(mesh.geometry.attributes.rind.array.every((v,i)=>i%4!==3||v>0))
  }))
for(const scale of [1e-50,1e-200,1e-30])test('3 reject collapsed placement '+scale,()=>{
  assert.throws(()=>check(grow(),()=>{},[{...origin,scale,tall:scale===1e-50?1:scale},{at:[1,0,0]}]),RangeError)
})
for(const material of [undefined,matureMaterial])test('4 transparent coverage '+(material?.name??'classic'),()=>{
  check(grow(),([mesh])=>{
    // A covered sample must write unit alpha on a transparent destination.
    const m=mesh.material
    assert.ok(m.alphaToCoverage)
    for(const alpha of [0,1]){
      mesh.onBeforeRender({getClearAlpha:()=>alpha},{})
      assert.equal(m.transparentTarget?.value,alpha===0)
    }
    const clear={getClearAlpha:()=>0}
    for(const scene of [{background:new Color()},{background:new Texture()},
      {background:new CubeTexture()},{backgroundNode:{isNode:true}}]){
      mesh.onBeforeRender(clear,scene)
      assert.equal(m.transparentTarget.value,false,'opaque background')
    }
    mesh.onBeforeRender(clear,{background:null,backgroundNode:null})
    assert.equal(m.transparentTarget.value,true)
  },[origin],material)
})
for(const [kind,options] of [['oak',{age:1}],['linden',{height:1}],['linden',{height:.05}]])
  test('5 ascending leader '+kind+JSON.stringify(options),()=>{
    const {nodes}=frames.get(grow(kind,options))
    assert.ok(nodes[2].p.y>nodes[1].p.y)
  })
test('6 copied forms keep their leaf palette and every LOD',()=>{
  matureForms.myBirch={...matureForms.birch}
  try{
    const a=grow('birch'),b=grow('myBirch')
    assert.deepEqual(b.surface,a.surface)
    const colors=tree=>check(tree,ms=>ms.map(m=>m.geometry.attributes.color.array))
    const expected=colors(a)
    colors(b).forEach((c,j)=>assert.ok(c.every((v,i)=>v===expected[j][i])))
  }finally{delete matureForms.myBirch}
})
test('7 classic shadow compensation includes spot and sun lights',()=>check(grow(),([,,mesh])=>{
  const s={uniforms:{},vertexShader:'',fragmentShader:'#include <alphatest_fragment>'}
  mesh.material.onBeforeCompile(s)
  for(const type of ['SPOT','SUN'])assert.ok(s.fragmentShader.includes('NUM_'+type+'_LIGHT_SHADOWS'))
}))
test('8 a custom colour cannot replace internal leaf parameters',()=>{
  const tree=grow('linden',{form:{green:0,surface:{through:[NaN,NaN,NaN]}}})
  assert.ok(tree.instances.every(row=>row.slice(6).every(v=>v===0)))
  assert.equal(tree.surface.translucency,0)
  assert.ok([...tree.surface.back,...tree.surface.through].every(Number.isFinite))
})
test('9 vertical view preserves billboard height',()=>check(grow(),([,,mesh],grove)=>{
  const cam=new PerspectiveCamera()
  cam.position.y=-150
  grove.update(cam)
  const p=mesh.geometry.attributes.position
  assert.ok(Math.abs(p.getZ(0)-p.getZ(1))>0)
}))
test('11 far shading follows world position',()=>check(grow(),([,,mesh],grove)=>{
  const camera=new PerspectiveCamera()
  function shade(z){
    camera.position.z=z
    grove.update(camera)
    return mesh.geometry.attributes.color.getY(0)
  }
  const a=shade(150),b=shade(-150)
  assert.notEqual(a,b)
  assert.equal(a,shade(150))
},[origin,{at:[6,0,0]}]))
test('12 mature default',()=>assert.equal(growTree(undefined,{detail:'mature'}).kind,'linden'))
test('the package includes the mature guide and the scaffold licence',()=>{
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8').replaceAll('\r','')
  const {files}=JSON.parse(read('package.json'))
  for(const file of ['src','docs/MATURE.md','NOTICE'])assert.ok(files.includes(file),file)
  const notice=read('NOTICE')
  const header=read('src/beech-growth.js').split('*/')[0].replace(/^ \* ?/gm,'')
  const licence=notice.slice(notice.indexOf('MIT License')).trim()
  assert.match(licence,/Copyright \(c\) 2026 SamG-Coder and contributors/)
  assert.ok(header.includes(licence))
})

test('seasonal albedos conserve energy on both sides of each shoot',()=>{
  const saturation=([r,g,b])=>1-Math.min(r,g,b)/Math.max(r,g,b)
  const yellow=([r,g])=>Math.min(r,g)/Math.max(r,g)
  const palettes=new Set()
  for(const season of ['spring','summer','autumn','winter']){
    const surfaces={}
    for(const kind of Object.keys(matureForms)){
      const {surface:s,instances,leafCount}=grow(kind,{season})
      surfaces[kind]=s
      const label=kind+' '+season
      assert.ok(s.thickness>0&&s.roughness>0&&s.roughness<s.backRoughness&&s.backRoughness<=1,label)
      if(season==='winter'){
        assert.equal(leafCount,0)
        assert.equal(s.translucency,0)
        assert.deepEqual(s.through,[0,0,0])
        continue
      }
      assert.ok(s.translucency>0&&s.translucency<1,label)
      palettes.add(JSON.stringify([s.back,s.through]))
      // Green leaves peak in green. After senescence the peak moves to red.
      const peak=season==='autumn'?0:1
      for(const row of instances){
        const face=row.slice(6),back=face.map((v,i)=>v*s.back[i]),pass=face.map((v,i)=>v*s.through[i])
        for(let i=0;i<3;i++){
          assert.ok(face[i]>0&&back[i]>face[i]&&pass[i]>0&&back[i]+pass[i]<1,label)
          if(i!==peak)assert.ok(face[i]<face[peak]&&back[i]<back[peak]&&pass[i]<pass[peak],label)
        }
        assert.ok(saturation(back)<saturation(face)&&saturation(face)<saturation(pass),label)
        assert.ok(yellow(pass)>Math.max(yellow(face),yellow(back)),label)
      }
    }
    for(const kind of ['beech','birch']){
      assert.ok(surfaces[kind].thickness<surfaces.oak.thickness)
      if(season!=='winter')assert.ok(surfaces[kind].translucency>surfaces.oak.translucency)
    }
  }
  assert.equal(palettes.size,3*Object.keys(matureForms).length)
})

test('far birch coverage saturates even above unit opacity',()=>{
  const tree=growTree('birch',{detail:'mature',form:{coverage:1.1}})
  check(tree,([,,far])=>{
    const {data}=far.material.map.image
    let leaves=0
    for(let i=0;i<data.length;i+=4)if(data[i+1]>data[i]&&data[i+3]===255)leaves++
    assert.ok(leaves>10000,'opaque foliage in the thirteen views: '+leaves)
  })
})

test('a registered green overrides the profile and a per-tree green takes priority',()=>{
  const green=0x5a1f24
  matureForms.copper={...matureForms.beech,green}
  try{
    for(const season of ['spring','summer','autumn']){
      const registered=grow('copper',{season}),direct=grow('beech',{season,form:{green}})
      assert.deepEqual(registered.instances[0],direct.instances[0],season)
      const override=grow('copper',{season,form:{green:0x0011bb}})
      assert.ok(override.instances.every(a=>a[6]===0&&a[8]>a[7]),season)
    }
  }finally{delete matureForms.copper}
})

test('an explicit leaf colour keeps its hue through the leafy seasons',()=>{
  const green=0x427b9d,c=new Color(green)
  for(const season of ['spring','summer','autumn']){
    const tree=grow('oak',{season,form:{green}})
    for(const row of tree.instances){
      assert.ok(Math.abs(row[6]/row[7]-c.r/c.g)<1e-10,season)
      assert.ok(Math.abs(row[8]/row[7]-c.b/c.g)<1e-10,season)
    }
  }
})

test('both mature guides warn about blocking setup and prototype reuse',()=>{
  for(const name of ['API','MATURE']){
    const text=readFileSync(new URL('../docs/'+name+'.md',import.meta.url),'utf8')
    const section=name==='API'?text.split('### Mature broadleaves')[1].split('### Orchard trees')[0]:text
    assert.match(section,/block[s]? the calling thread/i,name)
    assert.match(section,/loading screen/i,name)
    assert.match(section,/few prototypes/i,name)
  }
})

// The first scaffold follows the uninterrupted stem chain in growth order.
function scaffold(tree){
  const {nodes}=frames.get(tree)
  const next=nodes.findIndex((n,i)=>i>0&&n.parent!==i-1)
  return [next-1,nodes[next].parent]
}

for(const seed of [1,5])test('an explicit leader beats the growth history for seed '+seed,()=>{
  for(const leader of [.4,.6]){
    const [length]=scaffold(grow('linden',{seed,form:{leader}}))
    assert.equal(length,Math.ceil(leader/.028))
  }
})

test('a supplied leader can start its scaffolds below the profile fork height',()=>{
  const [length,first]=scaffold(grow('plane',{seed:11,form:{leader:.21}}))
  assert.equal(length,Math.ceil(.21/.028))
  assert.ok(first<length)
})

test('an explicit fork height takes priority over an early split',()=>{
  assert.equal(scaffold(grow('linden',{seed:2,form:{floor:.22}}))[1],8)
})

test('a registered leader yields to an explicit leader',()=>{
  matureForms.long={...matureForms.linden,leader:.6}
  try{
    assert.equal(scaffold(grow('long',{seed:1}))[0],22)
    assert.equal(scaffold(grow('long',{seed:1,form:{leader:.4}}))[0],15)
  }finally{delete matureForms.long}
})

test('a grove retains the last world wind when only time or the group changes',()=>{
  const camera=new PerspectiveCamera()
  check(grow('linden'),([mesh],grove)=>{
    const shader={uniforms:{},vertexShader:'',fragmentShader:''}
    mesh.material.onBeforeCompile(shader)
    const wind=shader.uniforms.gust.value
    grove.update(camera,1,{x:0,z:0})
    grove.update(camera,2)
    assert.deepEqual(wind.toArray(),[0,0,0,2])
    const air={x:2}
    grove.update(camera,3,air)
    assert.deepEqual(wind.toArray(),[2,0,0,3])
    air.x=7
    grove.group.rotation.y=Math.PI/2
    grove.update(camera,4)
    assert.ok(Math.abs(wind.x)<1e-10&&Math.abs(wind.z-2)<1e-10)
    assert.throws(()=>grove.update(camera,5,{x:NaN}),RangeError)
    grove.update(camera,6)
    assert.ok(Math.abs(wind.z-2)<1e-10)
  })
})
