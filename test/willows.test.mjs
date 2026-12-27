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
