import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4} from 'three'
import {growLimbs,bindLimbs,createLimbMotion} from 'weedsjs/limbs'
import {limbNodes,bodyNodes} from 'weedsjs/limbs-node'
import {createPlantContacts,contactSlots} from '../src/contacts.js'
import {growCanopy} from '../src/canopy/tree.js'
import {buffersOf} from '../src/canopy/prepare.js'

// A stem with one level bough at 1.3 m and a twig on it.
function bush(){
  const nodes=[{x:0,y:0,z:0,radius:.09,parent:-1}]
  for(let i=1;i<6;i++)nodes.push({x:0,y:.5*i,z:0,radius:.08,parent:i-1})
  let from=3
  for(let i=1;i<9;i++){nodes.push({x:.2*i,y:1.3,z:0,radius:.02-.002*i,parent:from});from=nodes.length-1}
  from=10
  for(let i=1;i<5;i++){nodes.push({x:1,y:1.3+.02*i,z:.12*i,radius:.004,parent:from});from=nodes.length-1}
  return nodes
}
const identity=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const walker=(x,z)=>({id:1,x,y:0,z,radius:.28,height:1.76})
const depth=(q,b)=>b.radius-Math.hypot(q[0]-b.x,q[1]-Math.min(Math.max(q[1],b.y+b.radius),b.y+b.height-b.radius),q[2]-b.z)

test('a bough gives way to a walker, keeps its length, swings past its rest and hangs still again',()=>{
  const nodes=bush(),rig=growLimbs(nodes),motion=createLimbMotion([rig],{capacity:1}),plant={rig,slot:-1,inverse:identity()}
  const points=nodes.flatMap(n=>[n.x,n.y,n.z]),limb=bindLimbs(rig,points)
  assert.ok(limb[2]===0&&limb[13]>0&&limb[17]>0)
  let deepest=-1,stretch=0,past=0,moved=0,last=null,jump=0
  for(let f=0;f<360;f++){
    const z=-1.2+f/60*1.3,near=z<1.6,b=walker(1,z)
    motion.update(1/60,near?[b]:[],[plant])
    if(plant.slot<0)continue
    const at=nodes.map((n,i)=>motion.locate(plant.slot,limb[i],n.x,n.y,n.z))
    nodes.forEach((n,i)=>{
      if(near&&i>5)deepest=Math.max(deepest,depth(at[i],b))
      if(n.parent<0)return
      const p=nodes[n.parent],q=at[n.parent]
      stretch=Math.max(stretch,Math.abs(Math.hypot(at[i][0]-q[0],at[i][1]-q[1],at[i][2]-q[2])-Math.hypot(n.x-p.x,n.y-p.y,n.z-p.z)))
    })
    // This bough rides over the shoulder, so it comes back from above.
    const tip=at[13],shift=tip[1]-nodes[13].y
    moved=Math.max(moved,shift)
    if(z>.45)past=Math.min(past,shift)
    if(last)jump=Math.max(jump,Math.hypot(tip[0]-last[0],tip[1]-last[1],tip[2]-last[2]))
    last=tip
  }
  assert.ok(moved>.15,'the tip moves aside: '+moved)
  assert.ok(deepest<.01,'no point inside the body: '+deepest)
  assert.ok(stretch<1e-3,'length is kept: '+stretch)
  assert.ok(past<-.004&&past>-.5*moved,'a small overshoot: '+past)
  assert.ok(jump<.16,'no jump in one frame: '+jump)
  assert.ok(!motion.moving&&plant.slot===-1)
})

test('a plant keeps its place while it swings, and the next one waits for it',()=>{
  const rig=growLimbs(bush()),motion=createLimbMotion([rig],{capacity:1})
  const a={rig,slot:-1,inverse:identity()},b={rig,slot:-1,inverse:identity()};b.inverse[12]=-12
  for(let i=0;i<30;i++)motion.update(1/60,[walker(1,.05*i-.8)],[a,b])
  assert.ok(a.slot===0&&b.slot===-1&&motion.moving)
  motion.update(1/60,[{...walker(13,0),id:2}],[a,b])
  assert.ok(a.slot===0&&b.slot===-1)
  let wait=0
  while(b.slot<0&&wait++<600)motion.update(1/60,[{...walker(13,0),id:2}],[a,b])
  assert.ok(a.slot===-1&&b.slot===0&&wait<600)
  motion.reset([a,b]);assert.ok(b.slot===-1&&!motion.moving)
})

test('limbs rest without a body, ignore invalid steps and take a lying body',()=>{
  const rig=growLimbs(bush()),motion=createLimbMotion([rig,null],{capacity:2}),plant={rig,slot:-1,inverse:identity()}
  assert.ok(motion.update(1/60,[],[plant])===false&&plant.slot===-1)
  assert.ok(motion.update(1/60,[walker(40,0)],[plant])===false)
  for(let i=0;i<40;i++)motion.update(1/60,[{id:3,x:1,y:1.25,z:-1.6+.03*i,radius:.2,height:1.2,up:[0,0,1]}],[plant])
  assert.ok(plant.slot>=0&&motion.state.bent>0&&motion.poses.every(Number.isFinite))
  assert.throws(()=>createLimbMotion([rig],{capacity:0}),RangeError)
  assert.throws(()=>growLimbs([]),RangeError)
})

test('a fixed clock gives the same poses at any frame rate',()=>{
  const run=fps=>{
    const rig=growLimbs(bush()),motion=createLimbMotion([rig],{capacity:1}),plant={rig,slot:-1,inverse:identity()}
    for(let i=0;i<=fps*1.5;i++)motion.update(1/fps,[walker(1,-1+i/fps*1.2)],[plant])
    return motion.locate(0,bindLimbs(rig,[1.6,1.3,0])[0],1.6,1.3,0)
  }
  const a=run(60),b=run(30)
  assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<.06,JSON.stringify([a,b]))
})

test('a grown tree yields limbs only below the reach and a rig that can be cloned',()=>{
  const tree=growCanopy('hornbeam',{seed:3,age:.4,height:9}),rig=structuredClone(growLimbs(tree.nodes,{reach:2.2}))
  const crown=tree.nodes.filter(n=>n.y>6).slice(0,40),trunk=tree.nodes[1]
  assert.ok(rig.joints>20)
  assert.ok(bindLimbs(rig,crown.flatMap(n=>[n.x,n.y,n.z])).every(v=>v===0))
  assert.ok(bindLimbs(rig,[trunk.x,trunk.y,trunk.z])[0]===0)
})

test('the shader side shares the pose memory and frees it',()=>{
  const rig=growLimbs(bush()),motion=createLimbMotion([rig]),nodes=limbNodes(motion),bodies=bodyNodes(2)
  assert.ok(nodes.map.image.data===motion.poses)
  // Only a plant that has moved goes to the graphics card, in its own layer.
  const version=nodes.map.version,plant={rig,slot:-1,inverse:new Matrix4().elements};nodes.upload();assert.equal(nodes.map.version,version)
  motion.update(1/60,[{id:1,x:.5,y:0,z:0,radius:.28,height:1.76}],[plant]);nodes.upload()
  assert.ok(plant.slot===0&&nodes.map.version>version&&nodes.map.layerUpdates.has(0))
  bodies.set(0,0,1,0,0,1,0,1,.3);bodies.clear();nodes.dispose()
})

test('plants behind a body swing for a while, also after it has gone',()=>{
  const c=createPlantContacts({capacity:2})
  for(let i=0;i<90;i++)c.advance(1/60,[{id:'a',x:0,y:0,z:-i/60*1.3,radius:.28,height:1.76}])
  const slot=contactSlots(c).find(s=>s.wake.w>0)
  assert.ok(slot.wake.z<-.7&&slot.wake.length()<5)
  c.advance(1/60,[])
  assert.ok(c.count===0&&slot.wake.w>.5&&slot.wake.w<1)
  for(let i=0;i<200;i++)c.advance(1/60,[])
  assert.ok(contactSlots(c).every(s=>s.wake.w===0))
  const plain=createPlantContacts({capacity:1,swing:0})
  for(let i=0;i<30;i++)plain.advance(1/60,[{id:'a',x:0,y:0,z:-i*.02}])
  assert.ok(contactSlots(plain)[0].wake.w===0)
  assert.throws(()=>createPlantContacts({swing:-1}),RangeError)
})

test('limbs sleep while the body stands still and wake when it moves on',()=>{
  const rig=growLimbs(bush()),motion=createLimbMotion([rig]),plant={rig,slot:-1,inverse:identity()}
  for(let f=0;f<60;f++)motion.update(1/60,[walker(1,-.6+f*.01)],[plant])
  for(let f=0;f<400;f++)motion.update(1/60,[walker(1,0)],[plant])
  const [slot]=motion.slots,version=slot.version,bent=motion.state.bent
  assert.ok(bent>0)
  for(let f=0;f<20;f++)motion.update(1/60,[walker(1,0)],[plant])
  assert.equal(slot.version,version);assert.equal(motion.state.bent,bent)
  motion.update(1/60,[walker(1,.02)],[plant])
  assert.ok(slot.version>version)
})

test('wood that a worker finishes after it handed over the tree still finds its limbs',()=>{
  const later=[],habit={bough:{at:.15}}
  const sent=growCanopy('beech',{seed:1,habit,limbs:{reach:3.4,solid:.05},later:f=>later.push(f)})
  const tree=structuredClone(sent,{transfer:buffersOf(sent)})
  assert.ok(tree.limbs.segments.length>0&&sent.limbs.segments.length===0)
  for(const f of later){const {limb}=f();assert.ok(limb.some(v=>v>0))}
})

test('a low bough leaves the stem upwards, sinks gently and carries leaves along its length',()=>{
  const plain=growCanopy('beech',{seed:1}),tree=growCanopy('beech',{seed:1,habit:{bough:{at:.15,reach:.3}}})
  const own=tree.nodes.filter(n=>n.girth),main=own.filter(n=>n.order===1)
  assert.ok(plain.nodes.every(n=>!n.girth)&&main.length>10)
  const high=Math.max(...main.map(n=>n.y)),first=main[0],last=main.at(-1)
  assert.ok(high>first.y&&high>last.y&&high-last.y<.09*18)
  assert.ok(main.every((n,i)=>!i||n.radius<=main[i-1].radius+1e-9))
  const near=[0,0,0]
  for(let i=0;i<tree.count;i++){
    const [x,y,z]=tree.packets.subarray(12*i,12*i+3),r=Math.hypot(x,z)
    if(y<.2*18&&r<.45*18)near[Math.min(2,Math.floor(r/(.12*18)))]++
  }
  assert.ok(near[1]>10&&near[2]>10,near.join())
})
