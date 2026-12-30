import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PerspectiveCamera} from 'three'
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
  },[origin],material)
})
for(const [kind,options] of [['oak',{age:1}],['linden',{height:1}],['linden',{height:.05}]])
  test('5 ascending leader '+kind+JSON.stringify(options),()=>{
    const {nodes}=frames.get(grow(kind,options))
    assert.ok(nodes[2].p.y>nodes[1].p.y)
  })
test('6 copied forms keep optics and every LOD',()=>{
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
test('8 private optics cannot poison transmittance',()=>{
  assert.equal(grow('linden',{form:{optics:[[0,0,0],[0,0,0]]}}).surface.translucency,grow().surface.translucency)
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
test('12 published guide',()=>assert.ok(JSON.parse(readFileSync(new URL('../package.json',import.meta.url))).files.includes('docs/MATURE.md')))
