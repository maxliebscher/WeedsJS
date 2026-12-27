import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshLambertMaterial, PerspectiveCamera } from 'three'
import { growPollard, growTree } from 'weedsjs/trees'
import { createGrove } from 'weedsjs/grove'

for (const grow of [growPollard, options => growTree('willow', options)]) {
  test('willow seasons keep wood, blade order and storage', () => {
    const tree = grow({seed: 5, detail: 'mid'})
    const {position, color, willowSway} = tree.leaves.attributes
    const summer = position.array.slice(), colors = color.array.slice(), wood = tree.wood.attributes.position.array.slice()
    assert.equal(willowSway.count, position.count)
    assert.ok(willowSway.array.every(Number.isFinite))
    tree.setSeason('autumn')
    assert.notDeepEqual(color.array, colors)
    tree.setSeason(2.5)
    assert.notDeepEqual(position.array, summer)
    tree.setSeason('winter')
    assert.equal(tree.leaves.drawRange.count, 0)
    tree.setSeason('spring')
    assert.equal(tree.leaves.drawRange.count, position.count)
    tree.setSeason('summer')
    assert.equal(tree.leaves.attributes.position, position)
    assert.deepEqual(position.array, summer)
    assert.deepEqual(color.array, colors)
    assert.deepEqual(tree.wood.attributes.position.array, wood)
    assert.throws(() => tree.setSeason('bad'), RangeError)
    assert.deepEqual(grow({seed:5, density:0, detail:'mid'}).wood.attributes.position.array,wood)
  })
}

test('willow levels overlap only across the transition, reusing instance buffers', () => {
  const levels = ['low','far'].map((detail,i) => ({tree:growPollard({detail}),upTo:i?Infinity:20}))
  const wood = new MeshLambertMaterial(), camera = new PerspectiveCamera()
  const grove = createGrove([levels],[{at:[0,0,0]}],{wood,leaves:wood})
  const meshes = grove.group.children, buffers = meshes.map(m=>m.instanceMatrix.array)
  for (const [z,n] of [[17,2],[18,4],[20,4],[22,4],[23,2],[16,2]]) {
    camera.position.z=z
    grove.update(camera,z,{x:1,z:1})
    assert.equal(meshes.filter(m=>m.visible).length,n)
    meshes.forEach((m,i)=>assert.equal(m.instanceMatrix.array,buffers[i]))
  }
  grove.dispose()
  wood.dispose()
})

test('spring catkins share the leaf draw and retire without rebuilding', () => {
  for (const grow of [growPollard, options => growTree('willow',options)]) {
    const tree = grow({seed:3,detail:'full'})
    const {position,willowSway} = tree.leaves.attributes
    const summer = tree.leaves.drawRange.count
    assert.ok(summer > 0 && summer < position.count)
    tree.setSeason('spring')
    assert.equal(tree.leaves.drawRange.count,position.count)
    const buds = position.array.slice(3*summer)
    for (let i=summer;i<position.count;i++) {
      const t = willowSway.getX(i)
      assert.ok(t>=willowSway.getZ(i) && t<=willowSway.getW(i))
    }
    tree.setSeason('autumn')
    assert.equal(tree.leaves.drawRange.count,summer)
    tree.setSeason('winter')
    assert.equal(tree.leaves.drawRange.count,0)
    tree.setSeason(4)
    assert.deepEqual(position.array.slice(3*summer),buds)
  }
})

test('far sprays retain staggered tips and open space beneath the canopy', () => {
  for(const seed of [1,3,7,11,55]){
    const {wood,leaves} = growTree('willow',{seed,detail:'far'})
    const p=leaves.attributes.position, t=leaves.attributes.willowSway
    const heights = new Set()
    for(let i=0;i<p.count;i++){
      if(t.getX(i)===1)heights.add(Math.floor(p.getY(i)*10))
      assert.ok(p.getY(i)>0)
    }
    assert.ok(heights.size>35)
    assert.ok((wood.attributes.position.count+p.count)/3<700)
  }
})

test('full willow blades have botanical lengths regardless of their inclination', () => {
  for (const [grow,limit] of [[growPollard,.124],[options=>growTree('willow',options),.150]]) {
    const {leaves}=grow({seed:3,detail:'full'})
    const p=leaves.getAttribute('position')
    let longest=0
    // Each two-triangle blade starts at the bud and ends at the tip.
    for(let i=0;i<leaves.drawRange.count;i+=6){
      const length=Math.hypot(p.getX(i)-p.getX(i+5),p.getY(i)-p.getY(i+5),p.getZ(i)-p.getZ(i+5))
      assert.ok(length>0 && length<=limit)
      longest=Math.max(longest,length)
    }
    assert.ok(longest>limit*.9)
  }
})
