import test from 'node:test'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {unpack} from '../lab/packed.js'
import assert from 'node:assert/strict'
import {diameterMM,branches} from '../src/canopy/wood.js'
import {growCanopy} from '../src/canopy/tree.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {twigBatch} from '../src/canopy/twigs.js'
import {PerspectiveCamera,Vector3} from 'three/webgpu'
import {countCanopy} from '../scripts/canopy-budget.mjs'
import {socketSize,placeSpray,fitAmount,clearReturn} from '../src/canopy/sprays.js'
import {jobs,buffersOf} from '../src/canopy/prepare.js'
import {waiting,row} from '../lab/stands.js'
import {bladeFinish} from '../scripts/canopy-close.mjs'
import {contact,solidWood} from '../src/canopy/clearance.js'
import {branchMeasures,soundBends,sprayMeasures} from '../scripts/canopy-branches.mjs'
import {detailView,inspect} from '../lab/close-view.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {shootDetail,organ} from '../src/canopy/buds.js'
import {shootVariants,shootPaths,shootPoint,variantCount,slots,shootBounds} from '../src/canopy/shoots.js'
import {margin,fringe,bladePoint,veinChart,leafWidth,leafHeight} from '../src/canopy/lamina.js'
import {outlineAt,hullShape,sinus} from '../src/canopy/blades.js'
import {foliage} from '../src/canopy/habits.js'

test('inspection cameras follow placement and hold the requested world distances',()=>{
  for(const [kind,f] of Object.entries(foliage)){
    const tree={kind,height:18,count:1,shoots:shootVariants(f),packets:[0,3,7,1,.7071,0,0,.7071,2,1,1,.5]}
    const place={at:[2,1,3],turn:1.6,scale:.7,tall:1.1}
    for(const d of [.3,1,3]){
      const shot=detailView(tree,d===3?'limb':'twig',place,d),{eye,target,packet,fov}=shot
      const camera=new PerspectiveCamera(),controls=new OrbitControls(camera)
      controls.minDistance=1.5;controls.maxPolarAngle=1.75
      inspect(camera,controls,shot)
      assert.ok(camera.position.distanceTo(eye)<1e-6&&controls.target.distanceTo(target)<1e-6)
      assert.ok(camera.near<=.01&&camera.fov===fov)
      assert.ok(Math.abs(eye.distanceTo(target)-d)<1e-6&&eye.y>.4)
      assert.ok(packet===(d===3?-1:0))
      assert.ok(fov===(d===3?44:d===1?42:30))
    }
  }
})

test('a wire crossing a solid between two clear buds is detected, including parallel and cap contacts',()=>{
  const stem=[{x:0,y:0,z:0,parent:-1,kids:[1],radius:.12},{x:0,y:2,z:0,parent:0,kids:[],radius:.12}]
  const a={x:-.25,y:1,z:0},b={x:.25,y:1,z:0},wood=solidWood(stem)
  const [v]=wood.nearby(a,b,.001)
  assert.ok(!contact(a,a,v)&&!contact(b,b,v))
  assert.ok(Math.abs(contact(a,b,v).t-.5)<1e-6)
  assert.ok(contact({...a,x:.10},{...a,x:.10,y:2},v))
  assert.ok(contact({...a,y:2.08},{...b,y:2.08},v))
  assert.ok(!contact({...a,y:2.2},{...b,y:2.2},v))
})

test('a short shoot with clear end poses cannot sweep through a limb during the handoff',()=>{
  const stem=[{x:0,y:0,z:0,parent:-1,kids:[1],radius:.12},{x:0,y:2,z:0,parent:0,kids:[],radius:.12}]
  const grid=solidWood(stem),q=[0,0,0,1]
  const frame={axes:[0,0,0,.001,0,.08,0,.001,0,0,0,1],reach:.082,drift:.10}
  const move=z=>clearReturn(grid,frame,{x:.55,y:1,z},q,1,.4,[-.25,1,z],0)
  assert.ok(!move(0))
  assert.ok(move(.3))
})

test('the growth curve keeps its root, bends under load and turns back to the sky',()=>{
  for(const near of [.5,2,4,6,9]){
    const end=Math.min(near*.72,4.8)
    assert.ok(fitAmount(.8*end,near)===1&&fitAmount(near*.72,near)===0)
    assert.ok(fitAmount(.99*near,near,true)===1&&fitAmount(near,near,true)===0)
    const partial=fitAmount(.905*end,near)
    assert.ok(Math.abs(partial-.5)<1e-5)
  }
  const move=y=>shootPoint({x:0,y,z:0},.52)
  assert.ok(move(0).z===0&&move(.31).z<-.015&&move(.76).z>0)
  assert.ok(move(.76).y<.39)
  const p=new Float32Array([1,2,3,1,0,0,0,1,4,2,.8,.42])
  const s=new Float32Array([1.2,1.9,3,.52,0,.8,0,.6,.73,0]),out=new Float32Array(12)
  for(let i=0;i<=10;i++){
    const u=i/10,amount=placeSpray(p,0,s,u,out,0)
    assert.ok(Math.abs(out[0]-1-.2*u)<1e-6&&Math.abs(out[10]-.8+.07*u)<1e-6)
    assert.ok(Math.abs(Math.hypot(out[4],out[5],out[6],out[7])-1)<1e-6)
    assert.ok(Math.abs(amount-.52*u)<1e-6&&p[3]===out[3]&&p[11]===out[11])
  }
})

test('coarse packets can leave the worker before the fine wood and its sockets are ready',()=>{
  const work=[],tree=jobs.tree({kind:'beech',options:{age:.3,height:10.44,seed:4,habit:waiting}},fn=>work.push(fn))
  const copy=structuredClone(tree,{transfer:buffersOf(tree)})
  assert.ok(!tree.packets.byteLength&&copy.packets.length>0&&work.length===2)
  const middle=work[0]()
  structuredClone(middle,{transfer:buffersOf(middle)})
  const mesh=work[1]()
  assert.ok(mesh.sockets.length===copy.count*socketSize&&mesh.sockets.every(Number.isFinite))
  const stand=countCanopy([copy],[{at:[0,0,0]}],{far:false})
  stand.setWood(0,mesh)
  const shot=detailView(copy,'twig'),camera=new PerspectiveCamera(shot.fov,16/9,.009,500)
  camera.position.copy(shot.eye);camera.lookAt(shot.target)
  const info=stand.update(camera,0,{},1440)
  assert.ok(info.twigTriangles>0&&info.twigTriangles<300000)
  const tubes=stand.group.children.find(m=>m.geometry.attributes.baseEnd).geometry
  const bindings=new Map()
  for(const m of stand.group.children)if(m.geometry.attributes.slot&&m.visible){
    const {link,socket}=m.geometry.attributes
    for(let i=0;i<m.geometry.instanceCount;i++)if(socket.getX(i)>0)
      bindings.set(link.getY(i),[socket.getX(i),socket.getY(i)])
  }
  let paired=0
  for(let i=0;i<tubes.instanceCount;i++){
    const {link,socket,growth}=tubes.attributes
    if(growth.getW(i)<=0||link.getY(i)<0)continue
    const fit=bindings.get(link.getY(i))
    assert.ok(fit&&fit[0]===socket.getX(i)&&fit[1]===socket.getY(i))
    paired++
  }
  assert.ok(paired>0)
  stand.dispose()
})

test('basal lime shoots extend down into the soil along the emerging stem',()=>{
  const tree=growCanopy('lime',{seed:seedsOf.lime[0],habit:row[0]})
  const m=branchMeasures(tree),p=tree.wood[0].twigs
  assert.ok(soundBends('lime',m))
  let starts=0
  for(let i=0;i<p.length;i+=12){
    if(p[i+11]>=0||p[i+1]>=0)continue
    starts++
    assert.ok(p[i+5]>0&&Math.hypot(p[i],p[i+2])>.1)
  }
  assert.ok(starts>0)
})

test('lateral shoots fade by radius without moving the fitted twig through a limb',()=>{
  const tips=twigBatch(geometry=>({geometry}),null),draw=[]
  const leaves={cap:1,count:0,link:{setXYZW:(...v)=>draw.push(v)}}
  const owner={root:new Vector3(),cos:1,sin:0,scale:1,tall:1,bounds:{wind:0}}
  const p=new Float32Array([0,0,3.8,.83,0,0,0,1,variantCount,1,.4,.3])
  const data=new Float32Array(12),table={image:{data}}
  tips.laterals(p,owner,0,new Vector3(),{intersectsSphere:()=>true},'beech',leaves,table,0)
  assert.ok(leaves.count===1&&data[3]===p[3]&&draw[0][2]===-1)
  const weight=draw[0][3],{link}=tips.mesh.geometry.attributes
  assert.ok(weight>0&&weight<1&&draw[0][4]===weight*shootDetail('beech',variantCount).extension)
  const n=tips.finish()
  assert.ok(n>0)
  for(let i=0;i<n;i++)assert.ok(Math.abs(link.getZ(i)-weight)<1e-6)
  tips.mesh.geometry.dispose()
})

test('the close draw always has room for whole buds, stalks, blades and side shoots',()=>{
  const limits=[84,192,700]
  for(const kind of Object.keys(foliage))for(let v=0;v<=variantCount;v++){
    const {axes,stalks,buds}=shootDetail(kind,v)
    const n=[axes,stalks,buds].map(a=>a.length/12)
    if(v===variantCount)assert.ok(n[0]+n[1]+n[2]<=54)
    else assert.ok(n.every((size,i)=>size<=limits[i]))
  }
})

test('backs stay green and highlights broaden behind the nearest shoot',()=>{
  for(const f of Object.values(foliage)){
    for(const d of [.3,1,2,3.55]){
      const back=bladeFinish(d,false,-1,f.gloss,.4)
      const colour=f.face.map((v,i)=>v+(f.back[i]-v)*back.back)
      assert.ok(colour[1]>f.face[1]&&colour[1]<f.back[1]&&colour[1]>colour[2]*1.3)
      assert.ok(back.rough>=.85&&back.strength<.08)
    }
    const a=bladeFinish(.3,true,1,f.gloss,.4),b=bladeFinish(1.6,true,1,f.gloss,.4)
    assert.ok(a.strength>2*b.strength&&a.rough+.1<b.rough)
    const far=bladeFinish(5,true,1,f.gloss,.4)
    assert.ok(far.rough===f.gloss&&far.strength<=b.strength&&far.strength>0)
  }
})

test('fine wood resolves every living tip at a socket and caps the dead ones',()=>{
  for(const [kind,[lo,hi]] of Object.entries(diameterMM)){
    const tree=growCanopy(kind,{seed:seedsOf[kind][0]}),{nodes,packets:p,count,wood}=tree
    const report=branchMeasures(tree),shoots=sprayMeasures(tree)
    assert.ok(shoots.blocked===0&&shoots.segments>300000,kind+' spray fit '+JSON.stringify(shoots))
    assert.ok(shoots.chords>=count*12&&shoots.held>0&&shoots.held<count*.10)
    assert.ok(shoots.shortened>100&&shoots.meanCut>.12&&shoots.meanCut<.55)
    assert.ok(report.live>4000&&report.joints>12000)
    assert.ok(report.longRuns>3000&&report.straight<report.longRuns*.15,kind+' straight supports '+report.straight)
    assert.ok(soundBends(kind,report),kind+' bends '+JSON.stringify(report))
    const key=(a,b,c)=>[a,b,c].map(x=>Math.round(x*1e4)).join()
    const sockets=new Map(),ends=new Set(),s=wood[0].twigs
    assert.ok(wood[0].sockets.length===count*socketSize&&wood[0].sockets.every(Number.isFinite))
    const base=Array.from({length:variantCount},(_,v)=>shootDetail(kind,v).axes[3])
    const fitted=wood[0].sockets
    let shorter=0
    for(let i=0;i<count*12;i+=12){
      const j=i/12*socketSize
      if(Math.hypot(p[i]-fitted[j],p[i+1]-fitted[j+1],p[i+2]-fitted[j+2])>.08)shorter++
      sockets.set(key(fitted[j],fitted[j+1],fitted[j+2]),{flex:fitted[j+8],radius:base[p[i+8]]*p[i+3]})
    }
    assert.ok(shorter>100&&shorter<count*.45,kind+' moved '+shorter+' sockets')
    assert.ok(report.reach===0,kind+' over-thick sections '+report.reach)
    for(let i=0;i<s.length;i+=12){
      assert.ok(s[i+3]>0&&s[i+7]>0&&s[i+7]<=s[i+3]+1e-6)
      ends.add(key(s[i+4],s[i+5],s[i+6]))
    }
    // The triangular continuation of a full branch has a ring of
    // three sides plus a repeated vertex at the seam.
    const {position:xyz,bough}=wood[0]
    for(let i=0;i<xyz.length/3-3;i++){
      if(bough[4*i+2]>.0021||Math.abs(xyz[3*i]-xyz[3*i+9])>1e-6)continue
      const centre=j=>Math.fround((xyz[3*i+j]+xyz[3*i+j+3]+xyz[3*i+j+6])/3)
      ends.add(key(centre(0),centre(1),centre(2)))
    }
    let live=0,min=Infinity,max=0
    for(const {line} of branches(nodes)){
      const n=nodes[line.at(-1)],a=nodes[n.parent],d=2000*n.radius
      if(n.dead){
        assert.ok(!n.kids.length&&Math.hypot(n.x-a.x,n.y-a.y,n.z-a.z)<a.radius+2.71*n.radius)
        continue
      }
      const k=key(Math.fround(n.x),Math.fround(n.y),Math.fround(n.z))
      const socket=sockets.get(k)
      assert.ok(n.leafy&&Math.abs(n.flex-socket?.flex)<1e-5,kind+' lost its last socket')
      assert.ok(socket.radius<=n.radius+1e-7&&socket.radius>.68*n.radius,kind+' mismatched tip '+d)
      // A sub-micron float rounding error in the centroid can cross a
      // rounding boundary. Include the neighbouring cells in that case.
      let found=ends.has(k)
      if(!found)for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++)
        if(ends.has(key(n.x+a*1e-4,n.y+b*1e-4,n.z+c*1e-4)))found=true
      assert.ok(found,kind+' missing a visible support')
      assert.ok(d>=lo&&d<=hi)
      min=Math.min(min,d);max=Math.max(max,d);live++
    }
    const turns=[],pending=[]
    for(const {line,parent} of branches(nodes)){
      const path=line.map(i=>nodes[i])
      let start=0,arc=0
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],p=path[start],r=path[start+1].radius
        arc+=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)
        if(b.kids.length===1&&!b.leafy)continue
        if(parent&&!b.dead&&i-start>=3&&arc>.75&&r>=.006&&r<.036)
          assert.ok(arc<1.35*Math.hypot(b.x-p.x,b.y-p.y,b.z-p.z),kind+' hooked lateral')
        start=i;arc=0
      }
      for(let i=1;i<path.length-1;i++){
        const a=path[i-1],b=path[i],c=path[i+1]
        if(!b.order||b.dead||c.dead||b.radius<.04)continue
        const u=[b.x-a.x,b.y-a.y,b.z-a.z],v=[c.x-b.x,c.y-b.y,c.z-b.z]
        const len=Math.hypot(...u),next=Math.hypot(...v),dot=u.reduce((s,x,k)=>s+x*v[k],0)
        const angle=Math.acos(Math.max(-1,Math.min(1,dot/(len*next))))
        turns.push(angle*b.radius*2/(len+next))
      }
      if(parent&&path.length>=8&&path[1].radius>.025&&!path.at(-1).dead&&
        Math.max(...path.map(n=>n.y))-path.at(-1).y>.62)pending.push(path.at(-1).y-path.at(-2).y)
    }
    const worst=Math.max(...turns)
    assert.ok(worst<(kind==='oak'?.09:kind==='beech'?.05:.07),kind+' corner '+worst)
    assert.ok(pending.length&&pending.every(rise=>rise>0),kind+' pendant tips '+pending.join(', '))
    assert.ok(live>4000&&max-min>.5*(hi-lo))
    const spurs=wood[0].spurs
    assert.ok(spurs.length>0&&spurs.every(Number.isFinite))
    for(let i=0;i<spurs.length;i+=12)assert.ok(spurs[i+8]===variantCount&&spurs[i+3]>.6)
    assert.ok(wood.slice(1).every(w=>!w.twigs&&!w.spurs))
    const place={at:[0,0,0],scale:1.08},stand=countCanopy([tree],[place],{far:false})
    const grove=countCanopy([tree],[place,...[1,2,3].map(i=>({at:[1000+30*i,0,-1800]}))],{far:false})
    for(const d of [.3,1,3,100]){
      const shot=detailView(tree,d===3?'limb':'twig',place,d),c=new PerspectiveCamera(shot.fov,16/9,.009,500)
      if(d===100){shot.eye.set(0,8,d);shot.target.set(0,8,0)}
      c.position.copy(shot.eye);c.lookAt(shot.target)
      const info=stand.update(c,0,{},1440),mesh=stand.group.children.find(m=>m.geometry.attributes.baseEnd)
      const extra=stand.group.children.find(m=>m.geometry.attributes.slot&&m.geometry.index.count<500)
      assert.ok(info.twigTriangles===mesh.geometry.instanceCount*mesh.geometry.index.count/3+extra.geometry.instanceCount*extra.geometry.index.count/3)
      assert.ok(d===100?info.twigTriangles===0:info.twigTriangles>0&&info.twigTriangles<300000)
      if(d<4){
        const beside=grove.update(c,0,{},1440)
        assert.ok(beside.triangles===info.triangles&&beside.twigTriangles===info.twigTriangles,kind+' lost its support in a grove')
      }
      if(d<3){
        const selected=stand.group.children.some(m=>{
          if(!m.visible||!m.geometry.attributes.slot)return false
          const link=m.geometry.attributes.link
          for(let i=0;i<m.geometry.instanceCount;i++)if(link.getY(i)===shot.packet&&link.getZ(i)===1&&link.getW(i)>0)return true
          return false
        })
        assert.ok(selected,kind+' missing the inspected shoot at '+d)
        const windy=stand.update(c,1,{x:.35,z:.14},1440)
        assert.ok(windy.close[0]+windy.close[1]>=info.close[0]+info.close[1])
        assert.ok(windy===stand.update(c,2,{x:-.25,z:.3},1440))
        assert.ok(info.triangles===stand.update(c,3,{},1440).triangles)
      }
    }
    stand.dispose();grove.dispose()
  }
})

test('sprays keep a stalk at each blade, a bud on every axis and a finite taper',()=>{
  for(const [kind,f] of Object.entries(foliage)){
    const {data}=shootVariants(f),bounds=shootBounds(data)
    for(let v=0;v<variantCount;v++){
      const detail=shootDetail(kind,v),{paths,leaves}=shootPaths(f,v),s=detail.stalks
      const segments=detail.axes.length/12,{along,radius}=bounds[v]
      assert.ok(paths.length===f.arms+1&&segments<=84)
      assert.ok(kind==='oak'?segments>70:segments===84)
      for(const parts of [s,detail.buds,detail.axes]){
        assert.ok(parts.every(Number.isFinite))
        for(let i=0;i<parts.length;i+=12){
          const d=Math.hypot(parts[i]-parts[i+4],parts[i+1]-parts[i+5],parts[i+2]-parts[i+6])
          assert.ok(d>1e-6&&parts[i+3]>0&&parts[i+7]>0)
          for(const cut of [0,.38,.76,1]){
            const p=shootPoint({x:parts[i+4],y:parts[i+5],z:parts[i+6]},cut)
            assert.ok(Math.hypot(p.x+parts[i+8],p.y+parts[i+9]-along*(1-cut),p.z+parts[i+10])+parts[i+7]<=radius)
          }
        }
      }
      assert.ok(detail.buds.length/12<=700&&s.length/12<=192)
      let n=0
      for(let j=0;j<s.length;j+=12)if(s[j+11]===organ.stalk){
        const l=leaves[n],k=(slots*v+n)*12
        for(let a=0;a<3;a++){
          assert.ok(Math.abs(s[j+4+a]-data[k+a])<1e-6)
          assert.ok(Math.abs(s[j+8+a]-l.d[a]*l.L*detail.extension)<1e-6)
        }
        assert.ok(detail.numbers[n]===data[k+11])
        n++
      }
      assert.ok(n===leaves.length&&n>=90)
    }
  }
})

test('a moving shoot can enter the view, but a reach above it cannot promote the whole tree',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer)
  const packets=new Float32Array([0,4.2,0,1,0,0,0,1,0,0,0,.5])
  const sockets=new Float32Array([0,6,0,.43,0,0,0,1,0,0])
  const wood=tree.wood.slice()
  wood[0]={...wood[2],sockets,twigs:new Float32Array(),spurs:new Float32Array()}
  const stand=countCanopy([{...tree,packets,count:1,wood}],[{at:[0,0,0]}],{near:6,far:false})
  const camera=new PerspectiveCamera(46,16/9,.009,500)
  camera.position.set(0,2,2.4);camera.lookAt(0,2,0)
  const visible=()=>{
    camera.position.z+=.01
    return stand.update(camera,0,{},1440).close.reduce((sum,n)=>sum+n)
  }
  // Both ends above the frame, one end inside, then opposite ends outside.
  assert.ok(visible()===0)
  sockets[1]=1.7
  assert.ok(visible()===1)
  sockets[1]=-.2
  assert.ok(visible()===1)
  stand.dispose()
})

test('buds, stalks and axes fade in order, preserving the blade socket throughout',()=>{
  const data=gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))
  const [[,tree]]=unpack(Uint8Array.from(data).buffer)
  // Isolate one real template so crowding cannot shorten the range.
  const packets=new Float32Array([0,2,0,1,0,0,0,1,0,0,0,.5])
  const stand=countCanopy([{...tree,packets,count:1}],[{at:[0,0,0]}],{near:6,far:false})
  const camera=new PerspectiveCamera(46,16/9,.009,500)
  const detail=shootDetail(tree.kind,0),tube=stand.group.children.find(m=>m.geometry.attributes.baseEnd)
  const {link,growth}=tube.geometry.attributes
  let last=[1,1,1]
  const partial=[0,0,0]
  for(let step=10;step<=50;step++){
    camera.position.set(0,2,step/10);camera.lookAt(0,2,0)
    const info=stand.update(camera,0,{},1440)
    const g=stand.group.children.find(m=>m.visible&&m.geometry.attributes.slot).geometry
    const weight=[]
    for(let i=0;i<tube.geometry.instanceCount;i++)weight[growth.getW(i)]=link.getZ(i)
    const layers=[weight[organ.shoot]??0,weight[organ.stalk]??0,weight[organ.bud]??0]
    assert.ok(layers[0]>=layers[1]&&layers[1]>=layers[2])
    assert.ok(g.attributes.link.getZ(0)===layers[0])
    assert.ok(Math.abs(g.attributes.link.getW(0)-detail.extension*layers[1])<1e-6)
    for(let k=0;k<3;k++){
      assert.ok(layers[k]<=last[k]&&last[k]-layers[k]<.28)
      if(layers[k]>0&&layers[k]<1)partial[k]++
    }
    if(step>42)assert.ok(info.twigTriangles===0)
    last=layers
  }
  assert.ok(partial.every(n=>n>=5)&&last.every(w=>w===0))
  stand.dispose()
})

test('the terminal bud, annual rings and leaf rows belong to their own shoot',()=>{
  for(const [kind,f] of Object.entries(foliage))for(let v=0;v<variantCount;v++){
    const {paths,leaves}=shootPaths(f,v),{buds}=shootDetail(kind,v)
    const bases=[]
    let scales=0,rings=0
    for(let i=0;i<buds.length;i+=12){
      const type=buds[i+11]
      if(type===organ.scar)rings++
      if(type!==organ.scale)continue
      scales++;bases.push(i-12)
    }
    const oak=kind==='oak',n=oak?4:1
    assert.ok(scales===n*paths.length+leaves.length)
    assert.ok(rings===3*(paths.length+1))
    for(const [j,path] of paths.entries()){
      const end=path.at(-1),at=bases[j*n]
      const gap=p=>Math.hypot(...end.map((x,k)=>x-p[k]))
      assert.ok(gap(buds.subarray(at,at+3))<1e-6)
      const length=gap(buds.subarray(at+(oak||kind==='lime'?40:28)))
      assert.ok(kind==='beech'?length>.010&&length<.016:length<.009)
      const attached=leaves.filter(l=>l.path===path)
      const crowded=attached.filter(l=>gap(l.node)<.065)
      assert.ok(crowded.length>=(oak?4:1))
      if(oak)continue
      // The end also carries a forward-facing leaf. Select the lateral
      // by the component perpendicular to the local growth direction.
      const row=path.slice(1).map((p,i)=>{
        const a=path[i],b=path[Math.min(i+2,path.length-1)]
        return attached.filter(l=>l.node===p).map(l=>(b[1]-a[1])*l.d[0]-(b[0]-a[0])*l.d[1])
          .sort((a,b)=>Math.abs(b)-Math.abs(a))[0]
      })
      assert.ok(row.every((x,k)=>!k||x*row[k-1]<0),kind+' failed to alternate')
    }
    if(!oak){
      // A hornbeam bud hugs its twig. Other species' axillary buds open out.
      let sum=0
      for(const [j,l] of leaves.entries()){
        const {path,node}=l,k=path.indexOf(node),a=path[k-1]
        const i=bases[j+paths.length],direction=node.map((x,m)=>x-a[m])
        const aim=node.map((_,m)=>buds[i+4+m]-buds[i+m])
        sum+=direction.reduce((s,x,k)=>s+x*aim[k],0)/(Math.hypot(...direction)*Math.hypot(...aim))
      }
      assert.ok(kind==='hornbeam'?sum/leaves.length>.95:sum/leaves.length<.93)
    }
  }
})

test('close blades keep the socket fixed and each oak margin has individual bays',()=>{
  const f=foliage.oak
  let old=0,newArea=0,eaten=0,different=0
  for(let i=1;i<200;i++)for(let j=-100;j<100;j++){
    const x=j/100,y=i/200
    if(Math.abs(x)<outlineAt(f.outline,y+(.09*x-.36*Math.abs(x))*y*(1-y)))old++
    const a=margin(f,'oak',x,y,.39),b=margin(f,'oak',x,y,.96)
    if(a>=0)newArea++
    if(a>=0&&b<0)eaten++
    different+=Math.abs(a-margin(f,'oak',-x,y,.39))
  }
  assert.ok(newArea/old>.76&&newArea/old<1.06&&eaten>250&&different>800)
  for(const h of [.05,.51,.96]){
    const p=bladePoint(0,0,.09,.05,.22,h),a=bladePoint(-1,.5,.09,.05,.22,h),b=bladePoint(1,.5,.09,.05,.22,h)
    assert.ok(p.x===0&&p.y===0&&p.z===0)
    assert.ok(a.z+b.z>0&&Math.abs(a.z-b.z)>.0001)
  }
})

test('the triangles contain the old and close blade edges, also in a mixed canopy',()=>{
  for(const [kind,f] of Object.entries(foliage)){
    const meshes=[[kind],Object.keys(foliage)].flatMap(kinds=>[0,8].map(rows=>{
      const {p}=hullShape(kinds,rows),step=rows?9:6
      return Array.from({length:p.length/step},(_,i)=>[p[i*step+1],-p[i*step]])
    }))
    for(let i=0;i<=120;i++){
      const y=i/120
      for(const rows of meshes){
        let j=1
        while(rows[j][0]<y)j++
        const [u,a]=rows[j-1],[v,b]=rows[j],x=a+(b-a)*(y-u)/(v-u)
        for(const side of [-1,1]){
          const old=outlineAt(f.outline,y+(.09*side*x-.36*x)*y*(1-y))
          assert.ok(x>=old,kind+' distant margin at '+y)
          for(let k=0;k<32;k++){
            const light=kind==='beech'?fringe(x*side,y,k/32):0
            assert.ok(margin(f,kind,x*side,y,k/32)+light<0,kind+' clipped at '+y)
            assert.ok(margin(f,kind,x*side,y,k/32,0)<0,kind+' clipped in transition at '+y)
          }
        }
      }
    }
  }
})

test('nearest blades close at the petiole and point, with a round beech shoulder and fine fringe',()=>{
  for(const kind of ['beech','lime','hornbeam']){
    const f=foliage[kind]
    for(const x of [-.01,.01])for(const y of [0,1])assert.ok(margin(f,kind,x,y,.3)<0)
    for(const side of [-1,1])for(let i=1;i<=128;i++){
      const y=i/128
      assert.equal(margin(f,kind,0,y,.27)>=0,!f.cordate||y>=sinus)
      if(kind!=='beech')continue
      const hair=fringe(side,y,.27)
      assert.ok(hair>=0&&hair<.03)
      if(i===100)assert.ok(margin(f,kind,.70*side,y,.27)>0)
      if(i===125)assert.ok(margin(f,kind,.16*side,y,.27)<0)
    }
  }
  let lit=0
  for(let i=0;i<2000;i++)if(fringe(1,i/2000,.4)>.004)lit++
  assert.ok(lit>220&&lit<510)
})

test('the midrib and forks have relief, attenuate transmission and leave clear blade tissue',()=>{
  const W=leafWidth,H=leafHeight
  for(const kind of Object.keys(foliage)){
    const map=veinChart(kind)
    assert.ok(map.length===4*W*H)
    let thick=0,clear=0,left=0,right=0,spots=0,lit=0
    for(let i=0;i<map.length;i+=4){
      const x=(i/4)%W,dx=map[i]-128,rib=map[i+2]/255
      if(x===W/2&&(!foliage[kind].cordate||Math.floor(i/4/W)/H>=sinus))assert.ok(rib>.37&&1-.78*rib<.72)
      if(Math.abs(x-W/2)>4&&rib>.25)thick++
      if(dx>20)left++
      if(dx< -20)right++
      if(map[i+3]<49)spots++
      if(map[i+3]>211)lit++
      if(rib<.04)clear++
    }
    assert.ok(clear>.57*W*H&&thick>700&&left>450&&right>450&&spots>20&&lit>70,kind+' relief '+[thick,left,right,spots,lit].join('/'))
  }
})
