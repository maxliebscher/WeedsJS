import test from 'node:test'
import assert from 'node:assert/strict'
import {CatmullRomCurve3,LineCurve3,Vector3} from 'three'
import {createClimbingPlant} from 'weedsjs/arches'
import {guides} from '../lab/arch-guides.js'

const make=options=>createClimbingPlant({curves:guides('arch'),seed:42,...options})
const array=(plant,key)=>plant.mesh.geometry.attributes[key].array

test('arbitrary spatial guides, deterministic seed and stable update buffers',()=>{
  const curves=[new CatmullRomCurve3([[0,0,0],[1,1,1],[0,2,1],[1,2,-1]].map(p=>new Vector3(...p)))]
  const plant=make({curves})
  const positions=array(plant,'position')
  assert.ok(positions.every(Number.isFinite))
  assert.deepEqual(positions,array(make({curves}),'position'))
  assert.notDeepEqual(positions,array(make({curves,seed:1}),'position'))
  plant.update(2,.8)
  assert.equal(positions,array(plant,'position'))
  assert.ok(plant.mesh.material.customProgramCacheKey())
  assert.throws(()=>plant.update(NaN,.5),TypeError)
  assert.throws(()=>plant.update(1,Infinity),TypeError)
  plant.dispose()
  assert.throws(()=>make({curves:[]}))
  assert.throws(()=>make({curves:[new LineCurve3(new Vector3(),new Vector3())]}))
  for(const curves of [[null],[{}],new Array(1)])assert.throws(()=>make({curves}),TypeError)
  assert.throws(()=>make({lod:'low'}))
})

// A grape blade begins at the petiole with zero flexibility. The next
// vertex belongs to the blade, while stems have zero flex throughout.
function roots(plant,near=true){
  const flex=array(plant,'flex'),p=array(plant,'position'),c=array(plant,'color')
  const result=[]
  for(let i=1;i<flex.length;i++)if(flex[i]>0&&!flex[i-1]){
    // Opposite vertices of the final petiole ring straddle the blade base.
    const a=near?i-6:i-3,b=near?i-4:i-2
    for(let k=0;k<3;k++){
      const center=(p[3*a+k]+p[3*b+k])/2
      assert.ok(Math.abs(center-p[3*(i-1)+k])<1e-6)
    }
    result.push([...p.slice(i*3-3,i*3),...c.slice(i*3-3,i*3)])
  }
  return result
}

test('LOD preserves each grape blade origin and pigment, including with fruit',()=>{
  const options={season:'autumn',fruit:true}
  const plants=['near','mid','far'].map(lod=>make({...options,lod}))
  const initial=roots(plants[0])
  assert.ok(initial.length>100)
  assert.deepEqual(initial,roots(plants[1],false))
  assert.deepEqual(initial,roots(plants[2],false))
  const counts=plants.map(p=>p.mesh.geometry.index.count)
  assert.ok(counts[0]>counts[1]&&counts[1]>counts[2])
  assert.ok(counts[0]>make().mesh.geometry.index.count)
  assert.deepEqual(initial,roots(make({...options,fruit:false})))
})

test('winter removes deciduous foliage but retains ivy',()=>{
  for(const species of ['houseVine','climbingRose','ivy']){
    const winter=make({species,season:'winter',fruit:true})
    assert.equal(array(winter,'flex').some(Boolean),species==='ivy')
    assert.ok(array(winter,'position').length)
    assert.ok(array(make({species}),'flex').some(Boolean))
  }
})
