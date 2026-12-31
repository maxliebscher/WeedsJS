import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {WebGPURenderer,WGSLNodeBuilder,MeshLambertNodeMaterial} from 'three/webgpu'
import {lights} from 'three/tsl'
import {unrootedFans,raster,skyWindows} from './tree-raster.mjs'
import {daylight,crownShade} from '../scripts/oak-setting.mjs'
import {createStudy,azimuth,distances,foot,rendererOptions} from '../scripts/oak-study.mjs'
import {timings} from '../scripts/capture-oak.mjs'
import {faces,panorama,afternoon,oakFloor} from '../scripts/oak-scene/host.mjs'
import {crownLight} from '../src/crown-light.js'
import {growMatureTree,frames,leafyFrame} from '../src/mature.js'
import {closeTwig} from '../src/mature-close.js'
import {createMatureGrove} from '../src/mature-grove.js'
import {grain,grainScale,oakWeather,oakAspect,treeSkin} from '../src/tree-skin.js'

const {Color,PerspectiveCamera,ShaderLib,Vector3}=T
const oak=options=>growMatureTree('oak',{height:18,age:70,seed:42,...options})

test('an off-centre obstacle leaves the opposite sky clear',()=>{
  const instances=Array.from({length:80},()=>[0,1.55,5.52,0,0,0])
  const tree={height:12,leafCount:2560,instances}
  const f={leaf:[.085,.135,.58],summerOak:true}
  const light=crownLight(tree,f)
  const [east,west,south,north,zenith]=light.sun.map(sample=>sample(0,6,0))
  assert.ok(east<.62&&west>.99&&zenith>.99&&north>.99&&south>.99)
  assert.ok(light(0,6,0)<1)
  assert.equal(crownLight(tree,{...f,summerOak:false}).sun,undefined)
})

test('summer competition carries leaf area outwards and leaves some tips bare',()=>{
  const tree=oak(),rest=frames.get(tree),loaded=leafyFrame(tree)
  assert.equal(rest.instances.length,loaded.instances.length)
  assert.ok(loaded.tips.some(n=>n.dormant))
  const inside=frame=>frame.instances.filter(([,x,,z])=>x*x+z*z<6.25).length
  assert.ok(inside(loaded)<.8*inside(rest))
  const v=new Vector3()
  for(let i=1;i<rest.nodes.length;i++){
    const a=rest.nodes[i],b=loaded.nodes[i]
    if(a.root||a.rootBranch)assert.ok(a.p.equals(b.p))
    const length=a.p.distanceTo(rest.nodes[a.parent].p)
    const span=v.subVectors(b.p,loaded.nodes[b.parent].p).length()
    assert.ok(span>=.79*length-1e-7&&span<=1.13*length+1e-7)
  }
  assert.equal(loaded,leafyFrame(tree))
  for(const other of [oak({season:'spring'}),oak({season:'autumn'}),oak({season:'winter'}),growMatureTree('beech')]){
    assert.equal(leafyFrame(other),frames.get(other))
    assert.ok(!frames.get(other).woodForm.summerOak)
  }
})

test('long, low oak limbs dip below the shoulder and carry an upturned end',()=>{
  for(const seed of [42,8]){
    const tree=oak({seed}),{nodes,tips,leader,instances}=leafyFrame(tree)
    const boughs=new Set()
    for(const tip of tips){
      if(tip.p.y>6.5||tip.dormant)continue
      let arm=tip
      while(arm.parent>leader)arm=nodes[arm.parent]
      const base=nodes[arm.parent].p
      const run=p=>Math.hypot(base.x-p.x,base.z-p.z)
      const reach=run(tip.p)
      if(reach<7.7)continue
      let shoulder=base.y,low=tip.p.y
      for(let n=tip;n!==arm;n=nodes[n.parent]){
        const t=run(n.p)/reach
        if(t<.4)shoulder=Math.max(shoulder,n.p.y)
        if(t>.4&&t<.82)low=Math.min(low,n.p.y)
      }
      if(shoulder-low>.26&&tip.p.y-low>.6&&Math.abs(low-base.y)<1.25)boughs.add(arm)
    }
    assert.ok(boughs.size>=2,'missing loaded limbs for seed '+seed)
    assert.ok(instances.every(([,x,,z])=>Math.hypot(x,z)<tree.height*.62))
  }
})

test('five to eight leaves share a terminal flush and the younger growth is lighter',()=>{
  let shortest=Infinity,longest=0,pale=0,green=0
  const counts=new Set()
  for(const t of oak().twigs){
    const at=i=>new Vector3().fromArray(t.position,3*i)
    for(let arm=0;arm<4;arm++){
      // The centre of each petiole base is the insertion on the shoot.
      const bases=[]
      let light=0
      for(let j=0;j<8;j++){
        const i=arm*8+j,k=t.blades[i],p=t.index[(38+i)*18]
        bases.push(at(p).add(at(p+2)).add(at(p+4)).multiplyScalar(1/3))
        const size=at(k-18).distanceTo(at(k+18))
        shortest=Math.min(shortest,size);longest=Math.max(longest,size)
        if(j>=3)light+=t.color[k*3+1]/5
      }
      const n=bases.filter(p=>p.distanceTo(bases[7])<.15).length
      assert.ok(n>=5&&n<=8)
      counts.add(n)
      if(light>1.17)pale++
      if(light<1.05)green++
    }
  }
  assert.ok(counts.size>=3&&longest>2*shortest)
  assert.ok(pale>=3&&pale<13&&green>16)
  const fixed=oak({form:{leaf:[.1,.1,.58]}})
  for(const t of fixed.twigs)for(const k of t.blades){
    const root=new Vector3().fromArray(t.position,3*(k-18))
    const tip=new Vector3().fromArray(t.position,3*(k+18))
    assert.ok(Math.abs(root.distanceTo(tip)-.1)<.002)
  }
})

test('oak blades have continuous curved margins, varying thickness and a lignified shoot',()=>{
  const tree=oak(),f=frames.get(tree).woodForm
  let damaged=0
  for(const t of tree.twigs){
    const twig=closeTwig(t,f,0,0,1024)
    const {index,position,normal,uv,thickness,flex,color}=twig
    let low=Infinity,high=0,blades=0
    const wood=new Set(),bands=new Set()
    for(let i=0;i<position.count;i++){
      if(flex[i]<0){
        wood.add(Math.floor(color[3*i]*255))
        if(uv[2*i]*1024<976)bands.add(Math.round(uv[2*i]*1024))
      }
      else{
        low=Math.min(low,thickness[i]);high=Math.max(high,thickness[i])
        if(uv[2*i]*1024>=576)damaged++
      }
    }
    assert.ok(low>.45&&high-low>.24&&wood.size>12&&bands.size>20)
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
    for(let j=0;j<index.length;j+=3){
      const k=index[j]
      if(flex[k]<0)continue
      a.fromBufferAttribute(position,k)
      b.fromBufferAttribute(position,index[j+1]).sub(a)
      c.fromBufferAttribute(position,index[j+2]).sub(a)
      const face=b.cross(c)
      assert.ok(face.lengthSq()>1e-20)
      n.fromBufferAttribute(normal,k)
      for(let i=1;i<=2;i++)n.add(a.fromBufferAttribute(normal,index[j+i]))
      assert.ok(n.dot(face)>0)
      blades++
    }
    assert.equal(blades,260*t.blades.length)
    assert.equal(index.length/3,11390)
  }
  assert.ok(damaged>0)
})

test('old oak cork splits at unequal intervals and crosses the grain',()=>{
  const {woodForm:f,nodes}=leafyFrame(oak()),c=new Color()
  // Sample in metres so atlas size and tessellation cannot change the spacing.
  const width=560,height=312
  const h=Float32Array.from({length:width*height},(_,i)=>
    grain(f,(i%width-width/2)*.006,Math.floor(i/width)*.008+.06,c.setScalar(1)))
  const widths=[]
  for(let y=1;y<height-1;y++){
    let last
    for(let x=1;x<width-1;x++){
      const i=y*width+x
      if(h[i]>-.007||h[i-1]<h[i]||h[i+1]<=h[i])continue
      if(x-last>=4)widths.push((x-last)*.006)
      last=x
    }
  }
  // A break is a notch with sound cork above and below. Count them in
  // windows of 16 x 25 cm. A row spacing that drifts with the height
  // packs the breaks near the first fork into a fine regular grid.
  const at=(x,y)=>grain(f,x,y,c.setScalar(1)),windows=new Map()
  let breaks=0,level=0
  for(let x=-1.6;x<1.6;x+=.02){
    let last=-1
    for(let y=.1;y<2.6;y+=.002){
      const h=at(x,y)
      if(h>-.0024||at(x,y-.002)<h||at(x,y+.002)<=h)continue
      if(Math.min(at(x,y-.011),at(x,y+.011))<h+.003||y-last<.006)continue
      last=y
      breaks++
      const key=Math.floor(x/.16)+','+Math.floor(y/.25)
      windows.set(key,(windows.get(key)??0)+1/(8*.25))
      // Follow the cut 8 mm to both sides. It is level if it stays
      // within ten degrees, like the joints of a wall.
      const side=s=>{
        let low=1,at0=0
        for(let k=-7;k<=7;k++){
          const v=at(x+s*.008,y+k*.0015)
          if(v<low){low=v;at0=k*.0015}
        }
        return low<h+.002?at0:NaN
      }
      if(Math.abs(side(-1)-side(1))<.18*.016)level++
    }
  }
  const mean=a=>a.reduce((s,n)=>s+n,0)/a.length
  const w=mean(widths)
  assert.ok(w>.035&&w<.067&&Math.sqrt(mean(widths.map(x=>(x-w)**2)))>.42*w)
  assert.ok(breaks>1200&&level<.07*breaks,'level joints '+level/breaks)
  assert.ok(Math.max(...windows.values())<14,'packed breaks per metre '+Math.max(...windows.values()))
  // Walk up the middle of the ridges. Some run on for half a metre.
  const runs=[]
  for(const y0 of [.1,.8,1.5])for(let x0=-1.6;x0<1.6;x0+=.04){
    let x=x0,y=y0
    for(;y<2.6;y+=.004){
      let l=0,r=0
      while(l<.05&&at(x-l,y)>-.0045)l+=.002
      while(r<.05&&at(x+r,y)>-.0045)r+=.002
      if(!l&&!r)break
      x+=Math.max(-.004,Math.min(.004,(r-l)*.5))
    }
    runs.push(y-y0)
  }
  runs.sort((a,b)=>a-b)
  assert.ok(runs[Math.floor(.9*runs.length)]>.4,'every ridge is cut into blocks')
  // Younger wood reads the chart on a finer, hence shallower, scale.
  const scales=[.5,.3,.2,.11,.05,.02].map(grainScale)
  assert.equal(scales[0],1)
  assert.ok(scales.every((v,i)=>!i||v>scales[i-1])&&scales[3]>1.9&&scales.at(-1)<2.8)
  const deep=h.filter(v=>v<-.01).length/h.length
  assert.ok(deep>.1&&deep<.3&&h.every(v=>v>-.031&&v<.01),'fissures between broad worn ridges')
  // Several buds on a burr share one grain direction. A reversed chart
  // would turn the relief inside out just below the branch scar.
  const {points,faces,coords}=treeSkin(nodes,f,0),{R,top}=f.stem
  const circumference=R*2*Math.PI
  const wrap=u=>u-circumference*Math.round(u/circumference)
  let tested=0
  for(let j=0;j<faces.length;j+=3){
    const tri=faces.slice(j,j+3)
    if(tri.some(i=>points[i].y<.8*R||points[i].y>(top-.32)*R))continue
    const [[a,b],[u,v],[x,y]]=tri.map(i=>coords[i])
    assert.ok(wrap(x-a)*(v-b)>wrap(u-a)*(y-b))
    tested++
  }
  assert.ok(tested>1000)
})

test('oak weathering wraps and respects age, aspect and disabled colonisation',()=>{
  const {woodForm:f}=frames.get(oak()),half=Math.PI*f.height*f.girth
  const p=new Vector3(0,1.2,.6)
  function tone(n){
    const c=new Color(0xffffff)
    oakAspect(f,p,n,.65,c)
    return c.g/c.r
  }
  assert.ok(tone(new Vector3(-1,0,0))>tone(new Vector3(1,0,0)))
  let high=0,young=0
  const dark={...f,moss:0},sapling={...f,age:7},colour=new Color()
  for(let y=0;y<2.6;y+=.027){
    const a=new Color(),b=new Color()
    oakWeather(f,half,y,0,a);oakWeather(f,-half,y,0,b)
    assert.ok(a.toArray().every((v,i)=>Math.abs(v-b.toArray()[i])<1e-9))
    for(let x=-half;x<half;x+=.021){
      high+=oakWeather(f,x,y,0,colour.setScalar(1))
      young+=oakWeather(sapling,x,y,0,colour.setScalar(1))
      assert.equal(oakWeather(dark,x,y,0,colour.setScalar(1)),0)
    }
  }
  assert.ok(high>young&&young>0)
})

// Shift the full sheet along both screen axes so a mip with the correct
// mean opacity but a flickering outline also fails.
function sampleArea({data,width},step){
  let low=Infinity,high=0,area=0
  for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++){
    const u=(dx+.5)/4,v=(dy+.5)/4
    let visible=0
    for(let y=512/step;y<896/step;y++)for(let x=0;x<768/step;x++){
      const i=4*(y*width+x)+3,j=i+4*width
      const a=((data[i]*(1-u)+data[i+4]*u)*(1-v)+(data[j]*(1-u)+data[j+4]*u)*v)/255
      const coverage=Math.max(0,Math.min(1,(a-.0125)/.56))
      const rank=52.982*((.06711*(x+.5)+.00584*(y+.5))%1)%1
      visible+=Math.round(4*Math.max(0,coverage+(rank-.5)*Math.min(.245,2*(1-coverage))))
      if(!dx&&!dy)area+=data[i]*step*step
    }
    low=Math.min(low,visible)
    high=Math.max(high,visible)
  }
  return {area,drift:(high-low)/high}
}

// A folded pair of triangles can leave a dark diagonal on the sky.
// Check both the physical plane and the empty margin submitted to MSAA.
function checkSprays(mesh,near){
  const {loose,position,uv}=mesh.geometry.attributes
  const p=new Vector3(),q=new Vector3()
  let area=0,count=0
  for(let i=0;i<position.count-3;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    p.fromBufferAttribute(position,i).add(q.fromBufferAttribute(position,i+3))
      .sub(q.fromBufferAttribute(position,i+1)).sub(q.fromBufferAttribute(position,i+2))
    assert.ok(p.lengthSq()<1e-9)
    const cell=near?180:uv.getX(i)>.75?208:352
    const width=1024*(uv.getX(i+3)-uv.getX(i)),height=1024*(uv.getY(i+3)-uv.getY(i))
    assert.ok(width>0&&height>0&&width<=cell&&height<=cell)
    area+=width*height/(cell*cell)
    count++
    i+=3
  }
  assert.ok(area/count<(near?.68:.84),'unused atlas borders')
}

// Count edges by position so that duplicating a vertex across the
// texture seam does not look like a break in the wood.
function checkContinuations(tree,{index,attributes,drawRange},wood){
  const {nodes,woodForm}=leafyFrame(tree)
  const {chart}=treeSkin(nodes,woodForm,0)
  const {position:p,uv}=attributes
  const site=i=>p.getX(i)+','+p.getY(i)+','+p.getZ(i)
  const ends=new Map(),edges=new Map(),caps=new Set()
  for(const {rim,cap} of chart.values())if(rim){
    caps.add(cap)
    for(let i=0;i<rim.length;i++){
      const a=rim[i],b=rim[(i+1)%rim.length]
      ends.set(site(a),a)
      edges.set(a*wood+b,0)
      edges.set(b*wood+a,0)
    }
  }
  assert.ok(caps.size>30)
  const vertex=Array.from({length:wood},(_,i)=>ends.get(site(i)))
  for(let j=0;j<drawRange.count;j++){
    const a=index.getX(j),b=index.getX(j%3===2?j-2:j+1)
    assert.ok(!caps.has(a),'premature cap on a continuing limb')
    if(vertex[a]===undefined)continue
    assert.ok(Math.abs(uv.getX(a)-uv.getX(b))<.5,'stretched bark across the texture seam')
    const edge=vertex[a]*wood+vertex[b]
    if(edges.has(edge))edges.set(edge,edges.get(edge)+1)
  }
  for(const n of edges.values())assert.equal(n,1,'each rim must carry a face on both sides')
}

test('rotated oak shoots carry their own sunlight and stable coverage through the close swap',()=>{
  const tree=oak(),grove=createMatureGrove([tree],[{at:[0,0,0]},{at:[60,0,0],turn:Math.PI/2}])
  try{
    const camera=new PerspectiveCamera(),[near,mid,far]=grove.group.children
    const a=near.geometry.attributes
    const first=a.rind.array.findIndex((v,i)=>i%4===2&&v>0)
    assert.ok(first>0)
    const begin=(first-2)/4,end=begin+4*tree.instances.length
    const stride=end
    // At the reference size the entire twig network fits as textured
    // sections without having to discard shoots to make room.
    assert.deepEqual(grove.triangles[0],[60000,6000,4])
    camera.position.set(0,1.65,25)
    grove.update(camera,0)
    checkContinuations(tree,near.geometry,begin)
    for(let i=0;i<begin;i++){
      assert.ok(a.rind.getX(i)>.5&&a.rind.getZ(i)<0,'unshaded twig '+i)
    }
    let sunny=0,shaded=0
    for(let k=begin;k<end;k+=4){
      assert.ok(Math.abs(a.detail.getZ(k)-a.detail.getX(k+stride))<1e-6)
      assert.ok(Math.abs(a.detail.getY(k)-a.detail.getZ(k+stride))<1e-6)
      if(a.detail.getX(k)-a.detail.getY(k)>.12)sunny++
      if(a.rind.getW(k)<.24)shaded++
    }
    assert.ok(sunny>50&&shaded>50)
    for(const mesh of [near,mid]){
      checkSprays(mesh,mesh===near)
      assert.ok(mesh.material.defines.TREE_OAK)
      const shader={...ShaderLib.standard,uniforms:{}}
      mesh.material.onBeforeCompile(shader)
      assert.match(shader.vertexShader,/towardSun\*directionalLightShadows/)
      assert.match(shader.fragmentShader,/oakHorizon\(baked/)
      // A direction has w=0. Multiplication on the left gives the
      // transpose also used by the node material, without a chunk alias.
      assert.match(shader.fragmentShader,/vec4\(directLight\.direction,0\.\)\s*\*\s*modelViewMatrix/)
      assert.match(shader.fragmentShader,/dot\(openSky,ray\*ray\)/)
    }
    assert.ok(!far.material.defines.TREE_OAK)
    const {map}=near.material
    // A cut through the fourth blade swatch, with tissue in the same
    // position on a healthy blade. The opening must survive filtering.
    for(const {data,width} of map.mipmaps.slice(0,2)){
      const sample=x=>data[4*(Math.floor(952*width/1024)*width+Math.floor(x*width/1024))+3]
      assert.ok(sample(705)<55&&sample(129)>240)
    }
    for(const texture of [map,mid.material.map]){
      const levels=texture.mipmaps.slice(0,3).map((mip,i)=>sampleArea(mip,2**i))
      for(const level of levels){
        assert.ok(Math.abs(1-level.area/levels[0].area)<.01)
        assert.ok(level.drift<.075)
      }
    }
    camera.position.set(0,1.65,60)
    grove.update(camera,0)
    assert.ok(mid.visible&&!near.visible)
    const geometry=mid.geometry,count=geometry.drawRange.count
    assert.ok(count>0&&count<=2*6000*3)
    assert.equal(unrootedFans({geometry,count},1),0)
    const slopes=map.userData.baked.image
    assert.equal(mid.material.map.userData.baked,map.userData.baked)
    assert.notEqual(map.userData.oakChart,mid.material.map.userData.oakChart)
    for(const material of [near.material,mid.material]){
      const {x,y,dx,dy}=material.map.userData.oakChart
      let thick=0,thin=0,left=0,right=0
      for(let j=y;j<y+384/dy;j++)for(let i=x;i<x+768/dx;i++){
        const k=4*(j*slopes.width+i)
        if(slopes.data[k+3]<180)continue
        if(slopes.data[k]>168)right++
        if(slopes.data[k]<88)left++
        if(slopes.data[k+2]>146)thick++
        if(slopes.data[k+2]<87)thin++
      }
      assert.ok(Math.min(thick,thin,left,right)>30,'individual inclinations and thickness must survive both layouts')
    }
    const card=leafyFrame(tree).instances[1503]
    camera.position.fromArray(card,1)
    grove.update(camera,0)
    let blades=0
    const {index,drawRange}=near.geometry
    for(let i=0;i<drawRange.count;i++){
      const k=index.getX(i)
      if(a.rind.getX(k)!==-2)continue
      assert.ok(a.rind.getZ(k)>0&&a.detail.getX(k)>0)
      blades++
    }
    assert.ok(blades>0&&grove.closeTriangles<=79716)
    const version=a.detail.version
    grove.update(camera,1,{x:.18,z:0})
    assert.equal(a.detail.version,version)
  }finally{grove.dispose()}
})

// Join vertices by position. A seam of the bark chart is not a gap.
function weld(position,index,keep){
  const ids=new Map(),points=[],site=new Map(),edges=new Map(),parent=[],tris=[]
  function at(i){
    if(!site.has(i)){
      const key=position.getX(i)+','+position.getY(i)+','+position.getZ(i)
      if(!ids.has(key)){ids.set(key,points.length);parent.push(points.length);points.push(new Vector3().fromBufferAttribute(position,i))}
      site.set(i,ids.get(key))
    }
    return site.get(i)
  }
  const find=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i}
  for(let j=0;j<index.length;j+=3){
    if(!keep(index[j]))continue
    const tri=[at(index[j]),at(index[j+1]),at(index[j+2])]
    tris.push(tri)
    parent[find(tri[0])]=find(tri[1]);parent[find(tri[1])]=find(tri[2])
    for(let k=0;k<3;k++){
      const a=tri[k],b=tri[(k+1)%3],back=b*2**21+a
      if(edges.has(back))edges.delete(back)
      else edges.set(a*2**21+b,a)
    }
  }
  return {points,tris,find,open:edges.size}
}

for(const seed of [42,8])test('every twig of the close range grows out of its parent and ends closed, seed '+seed,()=>{
  const tree=oak({seed}),f=frames.get(tree).woodForm
  for(const t of tree.twigs){
    const {position,index,flex}=closeTwig(t,f,0,0,1024)
    const {tris,open}=weld(position,index,i=>flex[i]<0)
    assert.ok(tris.length>2500)
    assert.equal(open,0,'cut tube on a shoot')
  }
  const grove=createMatureGrove([tree],[{at:[0,0,0]}])
  try{
    const g=grove.group.children[0].geometry,{position,rind}=g.attributes,camera=new PerspectiveCamera()
    camera.position.set(0,1.65,20)
    grove.update(camera,0)
    const {points,tris,find,open}=weld(position,g.index.array.subarray(0,g.drawRange.count),i=>rind.getX(i)>.5&&rind.getZ(i)<0)
    assert.equal(open,0,'cut tube on a bough')
    const pieces=tris.map(t=>find(t[0])),first=new Map()
    for(const [i,p] of points.entries()){
      const k=find(i)
      if(!first.has(k))first.set(k,p)
    }
    const trunk=find(0)
    assert.ok(first.size>500)
    // Count signed crossings of a ray with each other piece. Any surplus
    // means that the point lies inside that piece of wood.
    const ray=new T.Ray(),hit=new Vector3(),triangle=new T.Triangle(),n=new Vector3()
    const balls=tris.map(t=>new T.Sphere().setFromPoints(t.map(i=>points[i])))
    const ways=[[1,.13,.21],[-.31,1,.17],[.11,-.23,1]].map(d=>new Vector3(...d).normalize())
    function embedded(p,own){
      let votes=0
      for(const way of ways){
        const sum=new Map()
        ray.set(p,way)
        for(let j=0;j<tris.length;j++){
          if(pieces[j]===own||!ray.intersectsSphere(balls[j]))continue
          const [a,b,c]=tris[j].map(i=>points[i])
          if(!ray.intersectTriangle(a,b,c,false,hit))continue
          triangle.set(a,b,c).getNormal(n)
          sum.set(pieces[j],(sum.get(pieces[j])??0)+Math.sign(n.dot(way)))
        }
        if([...sum.values()].some(v=>v))votes++
      }
      return votes>1
    }
    let floating=0
    for(const [piece,root] of first)if(piece!==trunk&&!embedded(root,piece))floating++
    assert.equal(floating,0,'twigs without a joint')
    // The shoots around the lens stand on this wood as well.
    const surface=p=>tris.reduce((d,t)=>Math.min(d,triangle.set(...t.map(i=>points[i])).closestPointToPoint(p,hit).distanceTo(p)),Infinity)
    const low=leafyFrame(tree).instances.filter(([,,y])=>y<5)
    assert.ok(low.length>100)
    for(let i=0;i<low.length;i+=Math.floor(low.length/40)){
      const p=new Vector3().fromArray(low[i],1)
      assert.ok(embedded(p)||surface(p)<.004,'shoot beside its bough')
    }
  }finally{grove.dispose()}
})

test('the shade on the meadow runs on past the shadow map without an edge',()=>{
  const {trees,aim,sun,scene,camera,dispose}=createStudy({shadowMap:{}},false)
  const shade=crownShade(T,trees[1].shoots,18),{data,width:n}=shade.chart.image
  try{
    for(const altitude of [25,55]){
      const grove=aim(1,25,azimuth.side,altitude),mesh=grove.group.children.find(m=>m.visible)
      shade.turn(sun.position.clone().sub(sun.target.position).normalize())
      let step=0,area=0
      for(let i=0;i<data.length;i++){
        const x=i%n,y=Math.floor(i/n)
        if(!x||!y||x===n-1||y===n-1)assert.equal(data[i],255,'crown outside the chart')
        else step=Math.max(step,Math.abs(data[i]-data[i-1]),Math.abs(data[i]-data[i-n]))
        area+=1-data[i]/255
      }
      assert.ok(step<115,'hard edge '+step)
      const map=raster({scene,camera,sun,mesh},18,16,false,true).casters/1024**2
      assert.ok(Math.abs(area/data.length/map-1)<.15,'shaded area')
    }
  }finally{shade.dispose();dispose()}
})

test('the meadow blends both shades in the generated shader',()=>{
  // Generate the source only. No device and no canvas are involved.
  const renderer=new WebGPURenderer({canvas:{width:1,height:1}})
  renderer.hasFeature=()=>false
  renderer.hasCompatibility=()=>true
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer._bindings={getSharedBindGroup:group=>group}
  const sun=new T.DirectionalLight(),shade=crownShade(T,[[0,1,9,2]],18)
  const material=new MeshLambertNodeMaterial(),mesh=new T.Mesh(new T.PlaneGeometry(),material)
  mesh.receiveShadow=sun.castShadow=true
  function source(){
    const builder=new WGSLNodeBuilder(mesh,renderer)
    builder.scene=new T.Scene()
    builder.material=builder.context.material=material
    builder.camera=new PerspectiveCamera()
    builder.lightsNode=lights([sun])
    builder.build()
    return builder.fragmentShader
  }
  const plain=source()
  material.receivedShadowNode=shade.receiver(sun)
  const blended=source()
  assert.doesNotMatch(plain,/textureSampleLevel/)
  assert.match(blended,/textureSampleCompare/)
  assert.match(blended,/textureSampleLevel/)
  assert.match(blended,/smoothstep\( 0\.62, 0\.96/)
  shade.dispose();material.dispose();mesh.geometry.dispose()
})

test('oak study uses a lit linear horizon and enforces the time limit at every distance',()=>{
  assert.equal(rendererOptions.outputBufferType,T.HalfFloatType)
  const {sky,haze}=daylight(T)
  try{
    const {data,width,height}=sky.image
    for(const y of [height/2-1,height/2]){
      const rgb=haze.color.toArray()
      for(let j=0;j<3;j++)assert.ok(Math.abs(T.DataUtils.fromHalfFloat(data[y*width*4+j])-rgb[j])<.001)
    }
  }finally{sky.dispose()}
  for(const d of [...distances,foot,.3]){
    assert.ok(timings(d,[[10],[12.5]]).pass)
    assert.ok(!timings(d,[[10],[12.51]]).pass)
  }
})

// Photograph a sky whose colour is a function of direction. Reading the
// panorama back must return the same function, turned about the zenith.
test('the baked sky keeps directions, exposure and the bearing of the sun',()=>{
  const size=64,camera=new PerspectiveCamera(90,1),ray=new Vector3(),glow=d=>1+.4*d.x+.25*d.y-.3*d.z
  camera.rotation.order='YXZ'
  const images=faces.map(([yaw,pitch])=>{
    camera.rotation.set(pitch,yaw,0)
    camera.updateMatrixWorld()
    return Float32Array.from({length:4*size*size},(_,i)=>{
      const k=i>>2
      ray.set((k%size+.5)/size*2-1,(Math.floor(k/size)+.5)/size*2-1,.5).unproject(camera).normalize()
      return glow(ray)
    })
  })
  for(const turn of [0,1.1]){
    const {data,width,height,haze}=panorama(images,size,{width:128,turn})
    assert.ok(Math.abs(.2126*haze[0]+.7152*haze[1]+.0722*haze[2]-1.227)<.01)
    let gain
    for(let j=height/2+8;j<height;j+=3)for(let i=0;i<width;i+=5){
      const lat=Math.PI*((j+.5)/height-.5),lon=2*Math.PI*((i+.5)/width-.5)+turn
      const value=data[4*(j*width+i)]/glow(ray.set(Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)))
      gain??=value
      assert.ok(Math.abs(value/gain-1)<.02,'direction at '+i+','+j)
    }
  }
})

test('the installed ground and weather carry the late afternoon setting',async t=>{
  let ground,weather
  try{
    ground=await import('groundsjs')
    weather=await import('allweatherjs/weather')
  }catch(error){
    if(error.code!=='ERR_MODULE_NOT_FOUND')throw error
    t.skip('dev dependencies missing')
    return
  }
  const low=afternoon(weather,25)
  assert.ok(low.hour>15&&low.hour<18.5&&Math.abs(Math.asin(low.sun.y)*180/Math.PI-25)<.2)
  const {aim,trees,dispose}=createStudy({shadowMap:{}},false,undefined,{ground})
  try{
    aim(1,3.8,azimuth.side,25)
    const {site,field,tree}=trees[1],at=new T.Matrix4(),p=new Vector3()
    for(const {at:[x,,z],rise} of tree.ground.mound)assert.ok(Math.abs(site.at(x,z)-rise)<.06,'soil leaves the root')
    const cups=field.children.at(-1),grass=field.children.filter(m=>m.isInstancedMesh)[1]
    for(const mesh of [cups,grass])for(let i=0;i<mesh.count;i+=7){
      p.setFromMatrixPosition(at.fromArray(mesh.instanceMatrix.array,16*i))
      if(Math.hypot(p.x,p.z)<9)assert.ok(Math.abs(p.y-site.at(p.x,p.z))<.012,'plant or cup off the soil')
    }
  }finally{dispose()}
})

function checkMeadow({field,tree}){
  const [ground,dry,grass]=field.children
  const p=new Vector3(),transform=new T.Matrix4()
  const ray=new T.Raycaster(new Vector3(),new Vector3(0,-1,0)),hits=[]
  for(const mesh of [dry,grass]){
    let count=0
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,transform)
      p.setFromMatrixPosition(transform)
      if(p.y<.065)continue
      ray.ray.origin.set(p.x,1,p.z)
      hits.length=0
      const contact=ray.intersectObject(ground,false,hits)[0]
      assert.ok(contact&&p.distanceTo(contact.point)<1e-5,'floating litter or grass')
      if(tree.ground.mound.some(({at})=>Math.hypot(at[0]-p.x,at[2]-p.z)<.22))count++
    }
    assert.ok(count>35,'bare strip along the roots')
  }
}

test('fixed oak views keep open sky through both crowns and a real blade at macro distance',()=>{
  const {aim,camera,trees,scene,sun,dispose}=createStudy({shadowMap:{}},false)
  const side=320,masses=[]
  try{
    for(const v of [1,2]){
      const mass=[]
      for(const d of [25,60]){
        // Hold one lens at 60 m and move only the distance observer.
        const grove=aim(v,d,azimuth.side,25)
        camera.position.z=60
        camera.rotation.x=Math.atan2(7.55,60)
        camera.fov=22
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        const mesh=grove.group.children.find(m=>m.visible)
        const frame=raster({scene,camera,sun,mesh},18,side,false,true)
        const holes=skyWindows(frame)
        assert.ok(holes[1]>45&&holes[0]<1000,'sky openings for seed '+trees[v].seed)
        let total=0
        for(let i=side*Math.ceil(side*.324);i<side*side;i++)total+=frame.image[5*i+4]
        mass.push(total)
      }
      assert.ok(Math.abs(1-mass[1]/mass[0])<.08)
      checkMeadow(trees[v])
      masses.push(mass[0])
    }
    assert.ok(masses[1]<.9*masses[0],'different crown habits')
    const p=new Vector3()
    for(const below of [false,true]){
      const grove=aim(1,.3,azimuth.front,25,'photo',below)
      const {geometry:g}=grove.group.children[0],{rind,position}=g.attributes
      const {target}=trees[1].focus
      let nearest=Infinity
      for(let j=0;j<g.drawRange.count;j++){
        const i=g.index.getX(j)
        if(rind.getX(i)===-2)nearest=Math.min(nearest,p.fromBufferAttribute(position,i).distanceToSquared(target))
      }
      assert.ok(nearest<1e-8)
      assert.ok(Math.abs(camera.position.distanceTo(target)-.3)<1e-6)
    }
  }finally{dispose()}
})
