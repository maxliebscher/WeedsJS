import test from 'node:test'
import assert from 'node:assert/strict'
import {growCanopy,heightAt,packetCount} from '../src/canopy/tree.js'
import {Group,PerspectiveCamera,Vector3} from 'three/webgpu'
import {treeLight} from '../src/canopy/light.js'
import {trackSun} from '../lab/parkland.js'
import {coverSize,yearOf,createCanopy} from '../src/canopy/forest.js'
import {plantTrees} from '../src/canopy/plant.js'
import {mergeShoots,shootVariants,variantCount} from '../src/canopy/shoots.js'
import {shootMesh,shootPictures,joinPictures,views,viewBasis,cardEdge,gutter} from '../src/canopy/pictures.js'
import {bakeTrees,jobs} from '../src/canopy/prepare.js'
import {oakSeeds,beechSeeds,limeSeeds,hornbeamSeeds} from '../src/canopy/oaks.js'
import {foliage} from '../src/canopy/habits.js'
import {leafCorners,silhouette,covered,openness,crownProfile,pictureArea} from '../scripts/canopy-coverage.mjs'
import {atHundred,countCanopy} from '../scripts/canopy-budget.mjs'
import {waiting} from '../lab/stands.js'

const tree=growCanopy('oak',{seed:1})

test('the same seed grows the same oak, another seed another one',()=>{
  const same=(a,b)=>Buffer.from(a.packets.buffer).equals(Buffer.from(b.packets.buffer))
  assert.ok(same(tree,growCanopy('oak',{seed:1})),'seed 1 repeats')
  assert.ok(!same(tree,growCanopy('oak',{seed:2})),'seed 2 differs')
})

test('all visible wood faces outward at every level of detail',()=>{
  for(const {position:p,normal:n,index:x,bough} of tree.wood){
    let out=0,all=0
    for(let i=0;i<x.length;i+=3){
      const [a,b,c]=[3*x[i],3*x[i+1],3*x[i+2]],u=[0,1,2].map(k=>p[b+k]-p[a+k]),v=[0,1,2].map(k=>p[c+k]-p[a+k])
      // Wood buried in a joint may fold.
      if([0,1,2].some(k=>bough[4*x[i+k]+3]<0))continue
      all++
      const g=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
      if(g[0]*n[a]+g[1]*n[a+1]+g[2]*n[a+2]>=0)out++
    }
    assert.ok(out/all>.99&&all>x.length*.25,`${out} of ${all} of ${x.length/3} triangles face outward`)
    assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite),'finite mesh')
  }
})

test('three of the five oaks have closed crowns and leaves that lie as flat as measured ones',()=>{
  for(const seed of [oakSeeds[0],oakSeeds[1],oakSeeds[4]]){
    const oak=growCanopy('oak',{seed}),leaves=leafCorners(oak,1,1)
    // Seen from two sides, since any crown has a gap somewhere.
    const core=(openness(silhouette(oak,leaves,0)).core+openness(silhouette(oak,leaves,Math.PI/2)).core)/2
    assert.ok(oak.count>packetCount*.9,`seed ${seed}: ${oak.count} shoots`)
    assert.ok(leaves.tilt>20&&leaves.tilt<32,`seed ${seed}: mean tilt ${leaves.tilt}`)
    assert.ok(core>.02&&core<.24,`seed ${seed}: sky in the core ${core}`)
  }
})

test('beeches, limes and hornbeams have closed crowns and flat leaves too',()=>{
  for(const [kind,seeds] of [['beech',beechSeeds],['lime',limeSeeds],['hornbeam',hornbeamSeeds]])for(const seed of seeds.slice(0,2)){
    const tree=growCanopy(kind,{seed}),leaves=leafCorners(tree,1,1)
    const {limbs}=crownProfile(tree),span=limbs.at(-1)-limbs[0]
    assert.ok(span>2&&span<5&&limbs.every((y,i)=>!i||y-limbs[i-1]>.12),kind+' '+seed+' '+limbs)
    const core=(openness(silhouette(tree,leaves,0)).core+openness(silhouette(tree,leaves,Math.PI/2)).core)/2
    assert.ok(tree.count>packetCount*.9,`${kind} ${seed}: ${tree.count} shoots`)
    assert.ok(leaves.tilt>20&&leaves.tilt<32,`${kind} ${seed}: mean tilt ${leaves.tilt}`)
    assert.ok(core>.01&&core<.2,`${kind} ${seed}: sky in the core ${core}`)
  }
})

test('shoot frames enclose every projected vertex with less empty area, including after a worker join',()=>{
  for(const kind of Object.keys(foliage)){
    const leaf=foliage[kind],shoots=shootVariants(leaf,1)
    const parts=[[0,5],[5,10]].map(rows=>shootPictures(shoots,leaf,{rows,size:48,fine:1}))
    const {skew:s,frames:f}=joinPictures(parts)
    let before=0,after=0,max=0
    for(let i=0;i<variantCount;i++){
      const {position:p}=shootMesh(shoots,leaf,i)
      views.forEach((v,k)=>{
        const j=4*(i*views.length+k),[r,u]=viewBasis(v),det=s[j]*s[j+3]-s[j+1]*s[j+2]
        let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity
        for(let a=0;a<p.length;a+=3){
          const x=p[a]*r[0]+p[a+1]*r[1]+p[a+2]*r[2],y=p[a]*u[0]+p[a+1]*u[1]+p[a+2]*u[2]
          const X=((s[j+3]*x-s[j+2]*y)/det-f[j])/f[j+2],Y=((s[j]*y-s[j+1]*x)/det-f[j+1])/f[j+3]
          max=Math.max(max,Math.abs(X),Math.abs(Y))
          x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
        }
        before+=(x1-x0)*(y1-y0)/(1-2*gutter/48)**2
        after+=4*f[j+2]*f[j+3]*det
      })
    }
    assert.ok(max<cardEdge(48)&&max<1-2*gutter/48+1e-5,kind+' largest coordinate '+max)
    assert.ok(after/before<.9,kind+' area fraction '+after/before)
  }
})

test('merged cards keep each isolated cloud and all original shoots in the full level',()=>{
  const count=40,p=new Float32Array(count*12)
  // Interleave five compact groups so that taking the first few slots
  // cannot substitute for merging neighbours.
  for(let i=0;i<count;i++)p.set([10*(i%5),.05*(i%8),0,1,0,0,0,1,0,i,0,0],12*i)
  const q=mergeShoots(p,count),unique=new Set()
  for(let i=0;i<count;i++){
    const id=q[12*i+9]
    unique.add(id)
    assert.ok(q[12*i]===p[12*id]&&q[12*i+1]===p[12*id+1])
  }
  assert.ok(unique.size===count)
  for(const n of [5,10,20]){
    const groups=new Uint8Array(5)
    for(let i=0;i<n;i++)groups[q[i*12]/10]++
    assert.ok(groups.every(x=>x===n/5),'per cloud at '+n+' slots '+groups)
  }
  for(const n of [1,3,7,9,14,23,39]){
    const a=mergeShoots(p,n),ids=new Set()
    for(let i=0;i<n;i++)ids.add(a[12*i+9])
    assert.ok(ids.size===n&&Math.max(...ids)<n,'uneven group '+n)
  }
})

test('merged shoots and the whole-tree chart keep the coverage of the crown',()=>{
  const full=covered(silhouette(tree,leafCorners(tree,1,1),0))
  for(const share of [.5,.25,.125]){
    const now=covered(silhouette(tree,leafCorners(tree,share,coverSize(foliage.oak.cover,share)),0))
    assert.ok(Math.abs(now/full-1)<.05,`share ${share} covers ${now.toFixed(1)} of ${full.toFixed(1)} m2`)
  }
  const chart=jobs.far({tree,sheet:jobs.pictures({kind:'oak'}).sheet,rows:[0,1]})
  const ratio=pictureArea(chart)/full
  assert.ok(Math.abs(ratio-1)<.03,'whole-tree coverage ratio '+ratio)
})

test('growth beyond the node limit ends cleanly',()=>{
  const wild=growCanopy('oak',{seed:2,habit:{years:34,shade:.05,veil:.02}})
  assert.ok(wild.nodes.every((n,i)=>i===0||n.parent>=0&&n.parent<i),'every node has an earlier parent')
})

test('a young tree is smaller, slimmer and has fewer shoots of the same size',()=>{
  const young=growCanopy('oak',{seed:1,age:.4,height:heightAt(.4)}),wide=t=>Math.sqrt(t.packets.reduce((s,v,i)=>i%12===0||i%12===2?s+v*v:s,0)/t.count)
  assert.ok(young.count<tree.count*.7,`${young.count} shoots`)
  assert.ok(wide(young)<.8*wide(tree),`${wide(young)} against ${wide(tree)}`)
  assert.ok(young.packets[3]>.7&&young.packets[3]<1.2,'leaf size '+young.packets[3])
  assert.ok(young.nodes[0].radius<.6*tree.nodes[0].radius,'stem')
})

test('the finest wood stays within the budget of a close tree',()=>{
  const size=tree.wood.map(w=>w.index.length/3)
  assert.ok(size[0]<230000&&size[1]<175000&&size[2]<40000&&size[3]<4000,size.join(' '))
})

test('one tree at 100 m fits 12,000 submitted triangles, even bare or through a long lens',()=>{
  const camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(0,1.7,100);camera.lookAt(0,9,0)
  for(const kind of ['oak','beech','lime','hornbeam']){
    const model=kind==='oak'?tree:growCanopy(kind,{seed:1,later(){}})
    const {total}=atHundred(model)
    assert.ok(total<=12000,kind+' with a redraw '+total)
    const canopy=countCanopy([model],[{at:[0,0,0],scale:1.08}],{far:false})
    for(const season of [1,2,3])for(const zoom of [1,4]){
      camera.zoom=zoom;camera.updateProjectionMatrix();canopy.season=season
      canopy.update(camera,0,undefined,1440)
      const info=canopy.update(camera,1,undefined,1440)
      const submitted=canopy.group.children.reduce((sum,m)=>sum+(m.visible?Math.min(m.geometry.index.count,m.geometry.drawRange.count)*m.geometry.instanceCount/3:0),0)
      assert.ok(submitted===info.triangles&&submitted>2*info.shoots&&submitted<=12000,kind+' season '+season+' submits '+submitted)
      assert.ok(info.shoots>=model.count/8&&info.shoots<=2560,kind+' shoots '+info.shoots)
    }
    canopy.dispose()
  }
})

test('the 100 m limit is in world metres when the stand has a scaled parent',()=>{
  const camera=new PerspectiveCamera(46,16/9,.1,1000),parent=new Group()
  const shadow=trackSun(treeLight('day',{reach:120}))(0,0,0,.3,tree)
  parent.scale.set(1.5,2,2);parent.position.set(13,0,10);parent.rotation.y=.6
  const root=new Vector3(3,0,-6),world=parent.localToWorld(root.clone())
  camera.position.copy(world).add(new Vector3(0,0,100))
  camera.lookAt(world.x,world.y+16,world.z)
  for(const shadowLayer of [0,1]){
    const stand=countCanopy([tree],[{at:root.toArray()}],{far:false,shadowLayer})
    parent.add(stand.group)
    for(const season of [1,2.6]){
      stand.season=season
      const {triangles,shadowTriangles}=stand.update(camera,0,{},1440,shadow)
      assert.ok(triangles>2000&&shadowTriangles>2000&&triangles+shadowTriangles<=12000,'scaled tree '+triangles+' + '+shadowTriangles)
    }
    stand.dispose()
  }
})

test('a late mesh upload at 100 m submits only a speck, even for an unusually tall tree',()=>{
  const model=growCanopy('oak',{height:36,seed:5,later(){}})
  assert.ok(atHundred(model).total<=12000)
  const camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(0,1.7,100);camera.lookAt(0,9,0)
  const stand=countCanopy([model],[{at:[0,0,0]}],{far:false})
  const draw=()=>stand.update(camera,0,{},1440)
  const first=draw()
  stand.setWood(0,tree.wood[0])
  const uploading=draw(),done=draw()
  assert.ok(uploading.triangles===first.triangles+1&&done.triangles===first.triangles)
  assert.ok(uploading.triangles+uploading.shadowTriangles<=12000)
  stand.dispose()
})

test('summer skips the entire litter suffix, and an empty view without shadows submits nothing',()=>{
  const camera=new PerspectiveCamera(46,16/9,.1,500)
  camera.position.set(0,1.7,33);camera.lookAt(0,9,0)
  const canopy=countCanopy([tree],[{at:[0,0,0]}],{castShadow:false})
  const draw=()=>canopy.update(camera,0,undefined,1440).triangles
  draw()
  const summer=draw()
  assert.ok(summer===tree.wood[2].index.length/3-1400+2*tree.count,'summer '+summer)
  canopy.season=1.52
  assert.ok(draw()===summer+140,'one tenth of litter')
  camera.lookAt(0,1.7,50)
  assert.ok(draw()===0,'no work behind the eye')
  canopy.dispose()
})

test('a young beech gets both a small prefix and actual leaves close to the eye',()=>{
  const model=growCanopy('beech',{seed:2,age:.3,height:heightAt(.3),habit:waiting,later(){}})
  const camera=new PerspectiveCamera(55,16/9,.1,500),p=model.packets
  const canopy=countCanopy([model],[{at:[0,0,0]}],{far:false})
  camera.position.set(p[0],p[1],p[2]+1);camera.lookAt(p[0],p[1],p[2])
  canopy.update(camera,0,undefined,1440)
  const {shoots,close}=canopy.update(camera,1,undefined,1440)
  assert.ok(shoots>=model.count&&shoots<=model.count*1.25,'prefix '+shoots+' for '+model.count)
  assert.ok(close[0]>0,'missing arched leaves')
  canopy.dispose()
})

test('among small trees every close shoot is drawn as leaves or as a picture',()=>{
  const places=Array.from({length:64},(_,i)=>({at:[(i%8-3.5)*2.6,0,((i>>3)-3.5)*2.6],scale:.2,turn:i})),canopy=createCanopy([{...tree,far:null}],places,{far:false})
  const camera=new PerspectiveCamera(60,1.6,.1,500);camera.position.set(0,1.7,0);camera.lookAt(5,3,1)
  const {close}=canopy.update(camera,0,undefined,1080),usual=6*.75
  assert.ok(close[0]<=400&&close[1]<=5000,close.join(' '))
  assert.ok(canopy.near>0&&canopy.near<=6,'near '+canopy.near)
  // In a crowd of whole crowns the radius shrinks instead of dropping shoots.
  const tight=createCanopy([{...tree,far:null}],places.map(p=>({...p,at:p.at.map(v=>v*.1)})),{far:false}),info=tight.update(camera,0,undefined,1080)
  assert.ok(tight.near<usual,'near '+tight.near)
  assert.ok(info.close[0]<=400&&info.close[1]<=5000,info.close.join(' '))
  canopy.dispose();tight.dispose()
})

test('unknown species and sizes are refused',()=>{
  assert.throws(()=>growCanopy('plastic'),RangeError)
  assert.throws(()=>growCanopy('oak',{height:0}),RangeError)
})

test('baked trees plant without a worker, with far pictures only where asked for',async()=>{
  const store=new Map(bakeTrees('oak',[1]))
  const frame=globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame=f=>setTimeout(f)
  try{
    const jobs=[],worker=()=>({postMessage:t=>jobs.push(t.job),terminate(){}})
    const canopy=await plantTrees([{at:[0,0,0]}],{worker,threads:1,prepared:name=>store.get(name)})
    await canopy.complete
    assert.ok(!jobs.length,'jobs left for the worker: '+jobs)
    assert.ok(canopy.trees[0].far,'no far pictures');canopy.dispose()
    const near=await plantTrees([{at:[0,0,0]}],{worker,threads:1,far:['beech'],prepared:name=>store.get(name)})
    await near.complete
    assert.ok(!near.trees[0].far&&!jobs.length,'far pictures drawn');near.dispose()
  }finally{globalThis.requestAnimationFrame=frame}
})

test('the season turns, drops and brings back the leaves',()=>{
  const [spring,summer,autumn,bare]=[0,1,2,3].map(s=>yearOf(s))
  assert.ok(spring.x===1&&spring.z>.3&&spring.z<.6,'spring')
  assert.ok(summer.x===0&&summer.y===0&&summer.z===0&&summer.w===1,'summer leaves everything as it is')
  assert.ok(autumn.y===1&&autumn.z<.35,'autumn keeps most leaves')
  assert.ok(bare.z>=1&&bare.w<.2,'winter is bare')
})

test('a worker whose script does not load is replaced, but not for ever',async()=>{
  let made=0,closed=0
  const make=broken=>()=>{
    const bad=made++<broken
    const w={terminate(){closed++},postMessage({id,job,...task}){setTimeout(()=>{
      if(bad)return w.onerror({})
      const rest=[],result=jobs[job](task,f=>rest.push(f))
      w.onmessage({data:{id,result,more:rest.length}})
      for(const f of rest)w.onmessage({data:{id,late:f()}})
    })}}
    return w
  }
  const places=[{at:[0,0,0],kind:'beech',seed:1,age:.3}],frame=globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame=f=>setTimeout(f)
  try{
    const canopy=await plantTrees(places,{threads:3,worker:make(2)})
    await canopy.complete;canopy.dispose()
    assert.ok(made===5,'workers made: '+made)
    made=0
    await assert.rejects(plantTrees(places,{threads:2,worker:make(99)}),/did not start/)
    assert.ok(made===4,'workers made: '+made)
  }finally{globalThis.requestAnimationFrame=frame}
})
