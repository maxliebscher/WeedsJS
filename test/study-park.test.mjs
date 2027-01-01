import test from 'node:test'
import assert from 'node:assert/strict'
import * as GL from 'three'
import * as GPU from 'three/webgpu'
import {studyPark,day} from '../lab/park-day.js'
import {lightGrove} from '../lab/mature-light.js'
import {inlineDisplay} from '../lab/mature-output.js'

for(const T of [GL,GPU])test('study sky and meadow, '+(T===GL?'classic':'nodes'),()=>{
  const camera=new T.PerspectiveCamera(),scene=new T.Scene(),renderer={shadowMap:{}}
  const {ground,sun}=lightGrove(T,renderer,scene)
  const geometry=ground.geometry
  const dome=studyPark(T,scene,ground,sun,camera)
  if(T===GPU)inlineDisplay(renderer,scene,ground,{group:new T.Group()},dome)
  assert.equal(sun.intensity,day.power)
  assert.ok(ground.geometry===geometry&&ground.receiveShadow)
  assert.ok(geometry.attributes.uv.array.every(Number.isFinite))
  assert.ok(!dome.material.depthWrite&&dome.renderOrder<0)
  for(const mesh of [dome,ground]){
    const {data,width,height}=mesh.material.map.image
    assert.ok(data.length===4*width*height&&data.length<=262144)
    const reds=new Set()
    for(let i=0;i<data.length;i+=4)reds.add(data[i])
    assert.ok(reds.size>10)
    mesh.geometry.dispose();mesh.material.map.dispose();mesh.material.dispose()
  }
})
