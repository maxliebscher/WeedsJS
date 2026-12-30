import assert from 'node:assert/strict'
import {test} from 'node:test'
import {Group,MeshStandardMaterial,PerspectiveCamera} from 'three/webgpu'
import {createClimbingPlant} from 'weedsjs/arches'
import {createGrove,growLevels} from 'weedsjs/grove'
import {createPalmateWind} from 'weedsjs/palmate'
import {createTurf} from 'weedsjs/turf'
import {guides} from '../lab/arch-guides.js'
import {createGrassWind,fieldState} from '../src/foliage.js'
import {windTime} from '../src/wind-time.js'

const camera=new PerspectiveCamera()
const fps=10,seconds=300

// The two traveling waves of gustNode, read from the uniforms a field sends to its shader.
function gustAt(u,x,z){
  const wx=u.flowX.value.x*x+u.flowX.value.z*z+u.flowX.value.w
  const wz=u.flowZ.value.x*x+u.flowZ.value.z*z+u.flowZ.value.w
  const eddy=Math.sin(wz*1.39-wx*.28)
  return .51+.315*Math.sin(wx*1.29+wz*.52+eddy*1.26)+.145*Math.sin(wz*2.43-wx*1.82+eddy*.84)
}

// Correlation of a movement with itself some seconds later: 1 is a perfect loop.
function likeness(samples,from=8,to=40){
  const mean=samples.reduce((n,v)=>n+v,0)/samples.length
  let worst=-1
  for(let s=from*fps;s<=to*fps;s++){
    let ab=0,aa=0,bb=0
    for(let i=0;i+s<samples.length;i++){
      const a=samples[i]-mean,b=samples[i+s]-mean
      ab+=a*b;aa+=a*a;bb+=b*b
    }
    worst=Math.max(worst,ab/Math.sqrt(aa*bb))
  }
  return worst
}

function record(read,windAt=()=>.65,timeAt=i=>i/fps){
  const {u,update}=fieldState(new Group(),[.93,.36],1)
  return Array.from({length:seconds*fps},(_,i)=>{
    update(camera,timeAt(i),windAt(i))
    return read(u)
  })
}

test('gusts do not fall into a loop with scalar, vector or advancing wind',()=>{
  const steady={x:.6,z:.23},weather=createGrassWind(.6,.23)
  const winds={scalar:()=>.65,vector:()=>steady,advancing:i=>i?weather.advance(1/fps):weather}
  for(const [name,windAt] of Object.entries(winds)){
    const samples=record(u=>gustAt(u,.7,-.4),windAt)
    const again=likeness(samples)
    assert.ok(again<.5,name+' '+again)
    assert.ok(samples.every(v=>v>=.05&&v<=.97),name)
    assert.ok(Math.min(...samples)<.15&&Math.max(...samples)>.87,name)
  }
})

test('gusts do not repeat the same poses at another pace',()=>{
  // Host time at which the uneven clock has advanced by equal steps.
  const even=i=>{
    let from=i/fps-3,to=i/fps+3
    for(let n=0;n<40;n++){
      const middle=(from+to)/2
      if(windTime(middle)<i/fps)from=middle
      else to=middle
    }
    return from
  }
  for(const wind of [.65,{x:.6,z:0}]){
    const again=likeness(record(u=>gustAt(u,.7,-.4),()=>wind,even))
    assert.ok(again<.5,again)
  }
})

test('leaf flutter and water surge do not fall into a loop',()=>{
  const flutter=record(u=>Math.sin(u.windTime.value*3.54))
  const surge=record(u=>.72*Math.sin(u.windTime.value*1.21)+.29*Math.sin(u.windTime.value*.74))
  for(const samples of [flutter,surge])assert.ok(likeness(samples)<.5)
})

test('trees, turf, climbing plants and hand-shaped leaves for WebGLRenderer read the same clock',()=>{
  const patched=material=>{
    const shader={uniforms:{},vertexShader:'',fragmentShader:''}
    material.onBeforeCompile(shader)
    return shader.uniforms
  }
  const plain=()=>new MeshStandardMaterial()
  const grove=createGrove([growLevels('shrub',{seed:3},{low:Infinity})],[{at:[0,0,0]}],{wood:plain(),leaves:plain()})
  const turf=createTurf(),vine=createClimbingPlant({curves:guides('arch'),seed:42}),palm=createPalmateWind(plain())
  for(const time of [0,17.3,940]){
    grove.update(camera,time)
    turf.update(camera,time)
    vine.update(time)
    palm.update(time)
    assert.equal(palm.uniforms.uPalmTime.value,windTime(time))
    assert.equal(patched(vine.mesh.material).vineTime.value,windTime(time))
    assert.equal(patched(turf.rings[0].material).uTurf.value.w,windTime(time))
    assert.equal(patched(grove.group.children[0].material).uWind.value.w,windTime(time))
  }
  grove.dispose()
  turf.dispose()
  vine.dispose()
})

test('the same time gives the same wind after a jump or a rewind, on every plot',()=>{
  const pose=u=>[u.windTime.value,...u.flowX.value.toArray(),...u.flowZ.value.toArray()]
  const a=fieldState(new Group(),[.93,.36],1),b=fieldState(new Group(),[.93,.36],2.4)
  a.update(camera,17.3)
  const first=pose(a.u)
  for(const time of [940,0,-31.2,17.3])a.update(camera,time)
  b.update(camera,17.3)
  assert.deepEqual(pose(a.u),first)
  assert.deepEqual(pose(b.u),first)
  assert.equal(a.u.time.value,17.3)
})

test('gusts never travel against an advancing wind, even when it turns at the slowest pace',()=>{
  const step=1/60
  const pace=t=>(windTime(t+step)-windTime(t))/step
  let slow=0
  for(let t=0;t<3600;t+=.1)if(pace(t)<pace(slow))slow=t
  assert.ok(pace(slow)<.4)
  for(const [from,to] of [[0,1.5],[1.5,-1.5],[1.5,0],[-.2,1.5]]){
    const wind=createGrassWind(from,0)
    wind.advance(slow-.3)
    for(let i=0;i<120;i++){
      const {x,offsetX}=wind
      wind.advance(step,to,0)
      const speed=(wind.offsetX-offsetX)/(2*step)
      const range=[.3*x,1.7*x,.3*wind.x,1.7*wind.x]
      assert.ok(speed>=Math.min(...range)&&speed<=Math.max(...range),from+' to '+to+' '+speed)
    }
  }
})

test('the wind clock starts at zero, never jumps and keeps its average pace',()=>{
  assert.equal(windTime(0),0)
  const step=1/60
  for(let t=-200;t<4000;t+=step){
    const pace=(windTime(t+step)-windTime(t))/step
    assert.ok(pace>.3&&pace<1.7,t+' '+pace)
    assert.ok(Math.abs(windTime(t)-t)<=3)
  }
})
