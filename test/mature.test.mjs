import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {growMatureTree,matureForms,growTree} from '../src/trees.js'
import {createMatureGrove,createGrove} from '../src/grove.js'
import {matureMaterial} from '../src/grove-nodes.js'

test('season preserves twig transforms and suppresses blades in winter',()=>{
  const a=growTree('linden',{detail:'mature',seed:42,height:18})
  const b=growMatureTree('linden',{seed:42,height:18,season:'winter'})
  assert.ok(a.leafCount>=100000&&a.leafCount<=200000)
  assert.equal(b.leafCount,0)
  assert.equal(a.instances.length,b.instances.length)
  for(let i=0;i<a.instances.length;i+=23)assert.deepEqual(a.instances[i].slice(0,6),b.instances[i].slice(0,6))
  assert.equal(a.twigs.length,8)
  for(const twig of a.twigs){
    assert.equal(twig.blades.length,32)
    assert.equal(twig.position.length,twig.color.length)
    assert.ok(twig.index.every(k=>k>=0&&3*k<twig.position.length))
    for(const k of twig.blades){
      const p=twig.position
      const length=Math.hypot(...[0,1,2].map(j=>p[3*(k+9)+j]-p[3*(k-12)+j]))
      assert.ok(length>=.07&&length<.102)
    }
  }
  assert.ok(b.twigs.every(t=>t.index.length===t.woodIndices))
  const bare=createMatureGrove([b],[{at:[0,0,0]}])
  const [near,mid,far]=bare.triangles[0]
  assert.ok(near<=60000&&mid<=8000&&far===4)
  bare.dispose()
  assert.ok(a.ground.litter.every(item=>item.kind==='linden'&&item.at[1]===0))
  assert.ok(a.wood.position.every(Number.isFinite))
  assert.equal(a.wood.position.length,a.wood.color.length)
})

test('all forms fit the three budgets and share draw ranges',()=>{
  const trees=Object.keys(matureForms).map(kind=>growMatureTree(kind,{seed:42}))
  const places=Array.from({length:25},(_,i)=>({tree:i%6,at:[0,0,i*6],turn:i}))
  const grove=createGrove(trees,places)
  for(const [near,mid,far] of grove.triangles){
    assert.ok(near>mid&&near<=60000)
    assert.ok(mid>far&&mid<=8000)
    assert.equal(far,4)
  }
  const camera=new PerspectiveCamera()
  assert.equal(grove.update(camera),25)
  const meshes=grove.group.children
  assert.equal(meshes.filter(m=>m.visible).length,3)
  // A leaf must span several texels at the cluster scale. Otherwise the
  // mip chain erases the entire crown before the middle level appears.
  const {data,width}=meshes[1].material.map.image
  for(const y of [514,758]){
    let occupied=0
    for(let j=y;j<y+220;j++)for(let i=778;i<998;i++){
      if(data[(j*width+i)*4+3])occupied++
    }
    assert.ok(occupied>220*220*.12)
  }
  const buffers=meshes.map(m=>m.geometry.index.array)
  assert.equal(grove.update(camera,1),0)
  camera.position.z=-200
  assert.ok(grove.update(camera,2)>0)
  assert.equal(meshes[2].geometry.drawRange.count,25*12)
  const revision=meshes[2].geometry.attributes.position.version
  grove.update(camera,3)
  assert.equal(meshes[2].geometry.attributes.position.version,revision)
  for(const [i,m] of meshes.entries())assert.equal(m.geometry.index.array,buffers[i])
  grove.dispose()
})

test('shaping, age, wind and adjacent crowns remain finite with node materials',()=>{
  for(const shape of ['clipped','pollard']){
    const tree=growMatureTree('oak',{age:32,shape,wind:[.2,0],neighbours:[[4,0,3]]})
    assert.ok(tree.height<18)
    assert.ok(tree.instances.length&&tree.instances.every(row=>row.every(Number.isFinite)))
    const grove=createMatureGrove([tree],[{at:[0,0,0]}],{material:matureMaterial})
    assert.ok(grove.group.children.every(m=>m.material.isNodeMaterial))
    grove.dispose()
  }
  assert.throws(()=>growMatureTree('missing'),RangeError)
  assert.throws(()=>growMatureTree('beech',{height:0}),RangeError)
})
