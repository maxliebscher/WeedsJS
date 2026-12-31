import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {groveFloor,lightGrove} from '../lab/mature-light.js'
import {frames,growMatureTree,leafyFrame} from '../src/mature.js'
import {matureLevels,tile} from '../src/mature-distance.js'
import {grain,treeSkin,barkRate} from '../src/tree-skin.js'
import {section,connected} from './wood-sections.mjs'
import {bankHeight} from '../src/trunk-flare.js'

// Preserve the resting oak shared by the seasons. The summer grove
// has additional tests for its loaded stem and contact surface.
function fingerprint(values){
  const packed=Int32Array.from(values,x=>Math.round(x*10000))
  return createHash('sha256').update(packed).digest('hex').slice(0,24)
}

test('English oak retains its bark, root flare, lower collars and crown layout',()=>{
  const tree=growMatureTree('oak',{height:18,age:70,seed:42})
  const {nodes,woodForm:f}=frames.get(tree)
  const {points,normals,coords,colors,faces}=treeSkin(nodes,f,0)
  const skin=[],c=new T.Color(),foot=[],fork=[]
  for(let j=0;j<93;j++)for(let i=0;i<128;i++){
    const d=grain(f,(i/128-.5)*Math.PI*2*f.stem.R,j*.031-.36,c.setScalar(1))
    skin.push(d,c.r,c.g,c.b)
  }
  for(const [i,p] of points.entries()){
    if(p.y>5)continue
    const n=normals[i],c=colors[i]
    const patch=p.y<1.6?foot:fork
    patch.push(p.x,p.y,p.z,n.x,n.y,n.z,c.r,c.g,c.b,...coords[i])
  }
  const crown=tree.instances.flatMap(row=>row.slice(0,6))
  assert.equal(fingerprint(skin),'840f97ec857808d16a203258','pigment and relief')
  assert.equal(fingerprint(foot),'eb336ce92bb9a96e57f0b054','root flare')
  assert.equal(fingerprint(fork),'fedda1f612421907f9d41d22','low forks')
  assert.equal(fingerprint(faces),'2746035117a58913096c2e3c','wood connectivity')
  assert.equal(fingerprint(crown),'e06117dbd62a2c23ec5bb33b','shoots')
})

// All distances in the contact survey are measured in stem radii.
const tau=2*Math.PI,N=1440
const mod=i=>(i+N)%N
const offset=.318
const angle=i=>(i+offset)*tau/N

// Collect short line segments in radial vertical cuts through the two
// meshes. Bin the triangles by azimuth before doing exact intersections.
function cuts(points,faces,R){
  const sections=Array.from({length:N},()=>[])
  const bearings=points.map(p=>Math.atan2(p.z,p.x)*N/tau-offset)
  for(let i=0;i<faces.length;i+=3){
    const a=points[faces[i]],b=points[faces[i+1]],c=points[faces[i+2]]
    if(Math.min(a.y,b.y,c.y)>.36*R||Math.max(a.y,b.y,c.y)<0)continue
    const tri=[a,b,c]
    let low=Infinity,high=-Infinity
    for(let j=0;j<3;j++){
      const p=tri[j]
      if(p.x===0&&p.z===0)continue
      let f=bearings[faces[i+j]]
      if(Number.isFinite(low))f-=N*Math.round((f-low)/N)
      low=Math.min(low,f);high=Math.max(high,f)
    }
    for(let k=Math.ceil(low);k<=high;k++){
      const X=Math.cos(angle(k)),Z=Math.sin(angle(k))
      let x,y
      for(let j=0;j<3;j++){
        const a=tri[j],b=tri[(j+1)%3]
        const d=a.x*Z-a.z*X,e=b.x*Z-b.z*X
        if((d>0)===(e>0))continue
        const t=d/(d-e)
        const r=((a.x+(b.x-a.x)*t)*X+(a.z+(b.z-a.z)*t)*Z)/R
        const h=(a.y+(b.y-a.y)*t)/R
        if(x===undefined){x=r;y=h}
        else sections[mod(k)].push({x,y,dx:r-x,dy:h-y})
      }
    }
  }
  return sections
}

// Measure entry angles against the triangulated lab surface.
function contact(tree,{points,faces},R){
  const wood=cuts(points,faces,R)
  const g=groveFloor(T,tree.ground)
  const floor=cuts(Array.from({length:g.attributes.position.count},(_,i)=>
    new T.Vector3().fromBufferAttribute(g.attributes.position,i)),g.index.array,R)
  g.dispose()
  const loop=[],slope=[]
  for(let i=0;i<N;i++){
    let r=Infinity,s,hits=0
    for(const m of wood[i])for(const n of floor[i]){
      const dx=n.x-m.x,dy=n.y-m.y,d=m.dx*n.dy-n.dx*m.dy
      const t=(dx*n.dy-n.dx*dy)/d,u=(dx*m.dy-m.dx*dy)/d
      if(!Number.isFinite(t)||t<0||t>1||u<0||u>1)continue
      hits++
      const x=m.x+t*m.dx
      if(x<r){r=x;s=Math.atan(-m.dy/m.dx)*180/Math.PI}
    }
    assert.ok(hits%2===1,'unpaired ground crossing on ray '+i)
    slope.push(s)
    loop.push({x:r*Math.cos(angle(i)),z:r*Math.sin(angle(i))})
  }
  return {loop,slope}
}

// A closed walk can still cross itself where two shoulders overlap.
function simple(loop,label){
  const side=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z)
  const n=loop.length
  for(let i=0;i<n;i++){
    const a=loop[i],b=loop[(i+1)%n]
    for(let j=i+2;j<n;j++){
      const c=loop[j],d=loop[(j+1)%n]
      if(side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)
        assert.fail(label+' crossed ground contour')
    }
  }
}

const slope20=Math.tan(Math.PI/9)
function terrain(mesh,{stem,profile},label){
  const {R}=stem,{points}=mesh
  const bank=points.map(p=>bankHeight(stem,p))
  const heights=new Float64Array(points.length)
  function check(name,ground){
    for(let i=0;i<points.length;i++){
      const {x,y,z}=points[i]
      heights[i]=y-ground(x,z,i)
    }
    const loops=section(mesh,R,heights,0)
    if(loops.length>1)connected(mesh,heights,label+' '+name)
    return loops
  }
  const flat=check('flat',()=>0)
  assert.equal(flat.length,1,label+' level ground perimeter')
  simple(flat[0],label)
  const contact=section(mesh,R,points.map((p,i)=>p.y-bank[i]),0)
  assert.equal(contact.length,1,label+' contact perimeter')
  simple(contact[0],label+' contact')

  // The continuous oak skirt needs the host's contact envelope over
  // short waves. The three diving collars must also work on raw relief.
  const relief=(i,h)=>profile==='oak'?Math.max(bank[i],h):h
  const waves=(x,z)=>.1*Math.sin(5.3*x)*Math.cos(6*z)
  check('bumps',(x,z,i)=>relief(i,waves(x,z)))
  for(let k=0;k<8;k++){
    const X=Math.cos(k*tau/8),Z=Math.sin(k*tau/8)
    const run=(x,z)=>X*x+Z*z
    check('slope '+k,(x,z)=>slope20*run(x,z))
    check('rolling '+k,(x,z,i)=>relief(i,.1*Math.sin(5.3*run(x,z))))
    check('rough slope '+k,(x,z,i)=>slope20*run(x,z)+relief(i,waves(x,z)))
  }
  return flat[0]
}

// Walk by physical arc length, independent of the triangulation.
function around(loop,i,step){
  const n=loop.length,d=Math.sign(step)
  step=Math.abs(step)
  for(let k=0;k<n;k++){
    const a=loop[i],b=loop[i=(i+n+d)%n]
    const len=Math.hypot(a.x-b.x,a.z-b.z)
    if(len>=step&&len)return {x:a.x+(b.x-a.x)*step/len,z:a.z+(b.z-a.z)*step/len}
    step-=len
  }
  return loop[i]
}
function radius(a,b,c){
  const x=b.x-a.x,y=b.z-a.z,u=c.x-b.x,v=c.z-b.z
  const area=Math.abs(x*v-y*u)
  return area<1e-12?Infinity:Math.hypot(x,y)*Math.hypot(u,v)*Math.hypot(x+u,y+v)/(2*area)
}
function tongue(loop,root,label){
  const X=Math.cos(root.a),Z=Math.sin(root.a)
  const x=p=>X*p.x+Z*p.z,z=p=>X*p.z-Z*p.x
  const n=loop.length
  // Use the axis only to identify the root. Take both the end point
  // and the two ends of the chord from the measured section.
  const start=root.start
  let peak=-Infinity,i=-1
  for(let j=0;j<n;j++){
    const p=loop[j],d=x(p)-start
    if(Math.abs(z(p)-root.bend*d)>.85*root.width)continue
    if(x(p)>peak){peak=x(p);i=j}
  }
  assert.ok(peak>start,label+' missing root')
  const mid=(start+peak)/2
  function side(dir){
    let a=loop[i]
    for(let k=1;k<n;k++){
      const b=loop[(i+n+dir*k)%n]
      if(x(b)<mid)return z(a)+(z(b)-z(a))*(x(a)-mid)/(x(a)-x(b))
      a=b
    }
    assert.fail(label+' no half-length section')
  }
  const width=Math.abs(side(1)-side(-1))
  assert.ok(width>0,label+' zero width')
  // At a polygon vertex differential curvature is undefined. Use five
  // overlapping three-point circles across the nose, with equal steps
  // of 22.5% of the measured width to resolve shape above bark relief.
  const at=t=>around(loop,i,t*width)
  let tightest=Infinity
  for(const t of [-.12,-.06,0,.06,.12])
    tightest=Math.min(tightest,radius(at(t-.225),at(t),at(t+.225)))
  assert.ok(Number.isFinite(tightest)&&tightest>=.2*width,label+' radius / width '+tightest/width)
  return {i,bearing:Math.atan2(loop[i].z,loop[i].x)}
}

// Follow the bark along lines of constant U on the exposed turns.
// Weight by surface area, so adding tiny triangles cannot mask a smear.
function rootGrain({points,faces,coords},roots,R,label){
  const p=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),v=new T.Vector3()
  const wrap=u=>u-tau*R*Math.round(u/(tau*R))
  const axes=roots.map(r=>new T.Vector3(Math.cos(r.a),0,Math.sin(r.a)))
  let area=0,aligned=0,scaleSum=0,hillArea=0,hillSum=0
  for(let i=0;i<faces.length;i+=3){
    const j=faces[i],k=faces[i+1],m=faces[i+2]
    p.copy(points[j]).add(points[k]).add(points[m]).multiplyScalar(1/(3*R))
    // A downward-facing slope can expose the turn below level grade.
    const downhill=p.y<-.15&&p.y>=-.1/R-Math.tan(Math.PI/9)*Math.hypot(p.x,p.z)
    if(!downhill&&(p.y<.115||p.y>.45))continue
    let a=0
    for(let n=1;n<axes.length;n++)if(p.dot(axes[n])>p.dot(axes[a]))a=n
    if(p.dot(axes[a])<roots[a].start+(downhill ? .67:.23))continue
    b.subVectors(points[k],points[j]);c.subVectors(points[m],points[j])
    const A=v.crossVectors(b,c).length()
    const u=wrap(coords[k][0]-coords[j][0]),w=wrap(coords[m][0]-coords[j][0])
    const length=v.copy(b).multiplyScalar(w).addScaledVector(c,-u).length()
    const scale=Math.abs((coords[k][1]-coords[j][1])*w-(coords[m][1]-coords[j][1])*u)/length
    if(downhill){
      hillArea+=A
      hillSum+=scale*A
      continue
    }
    area+=A
    if(Math.abs(v.dot(axes[a]))>.68*length)aligned+=A
    scaleSum+=scale*A
  }
  assert.ok(aligned>.9*area,label+' grain direction')
  const mean=scaleSum/area,hill=hillSum/hillArea
  assert.ok(mean>.84&&mean<1.17,label+' grain scale '+mean)
  assert.ok(hill>.75&&hill<1.25,label+' downhill grain scale '+hill)
}

function footMesh({nodes,woodForm},level){
  const mesh=treeSkin(nodes,woodForm,level)
  const {points,coords,normals}=mesh
  if(!level)for(const [i,p] of points.entries())p.addScaledVector(normals[i],coords[i][2])
  return mesh
}

function auditFoot(tree,level,label){
  const frame=frames.get(tree),f=frame.woodForm
  const {R,roots}=f.stem,mesh=footMesh(frame,level)
  const {points,faces}=mesh
  const flat=terrain(mesh,f,label)
  if(f.profile==='oak')return
  rootGrain(mesh,roots,R,label)
  // A cut alone cannot detect an open end between two test planes.
  const edges=new Set(),n=points.length
  for(let i=0;i<faces.length;i++){
    const a=faces[i],b=faces[i%3===2?i-2:i+1]
    if(Math.max(points[a].y,points[b].y)<-.2)continue
    assert.ok(!edges.has(a*n+b))
    if(!edges.delete(b*n+a))edges.add(a*n+b)
  }
  assert.equal(edges.size,0,label+' boundary above -0.2 m')
  const heights=points.map(p=>p.y)
  for(let j=-3;j<=6;j++)if(j)section(mesh,R,heights,j*.05)
  const {loop,slope}=contact(tree,mesh,R)
  const bearings=[]
  for(const root of roots){
    const {bearing}=tongue(flat,root,label+' flat')
    const {i}=tongue(loop,root,label+' mound')
    assert.ok(slope[i]>0&&slope[i]<30,label+' entry angle '+slope[i])
    bearings.push(bearing)
  }
  bearings.sort((a,b)=>a-b)
  const gaps=bearings.map((a,i)=>(bearings[i+1]??bearings[0]+tau)-a)
  assert.ok(gaps.length>=4&&gaps.length<=7)
  assert.ok(Math.min(...gaps)>.28&&Math.max(...gaps)>1.08*Math.min(...gaps),label+' root spacing')

  // The downward cone is the lowest allowed ground in every direction.
  // Allow another 10 cm of unevenness, then measure 25 cm below that.
  const deep=points.map(p=>p.y+slope20*Math.hypot(p.x,p.z))
  const buried=section(mesh,R,deep,-.35)
  assert.equal(buried.length,roots.length+1,label+' buried trunk and roots')
}

// Exercise consecutive seeds and include the lab specimen.
for(const kind of ['beech','birch','linden','oak'])test(kind+' has one connected foot on both wood levels',()=>{
  for(const seed of [...Array(41).keys(),42]){
    const tree=growMatureTree(kind,{seed})
    for(const level of [0,1]){
      const label=kind+' seed '+seed+' level '+level
      auditFoot(tree,level,label)
      if(kind==='oak'){
        const loaded=leafyFrame(tree)
        terrain(footMesh(loaded,level),loaded.woodForm,label+' loaded')
      }
    }
  }
})

test('short waves leave one connected foot across different stem sizes',()=>{
  // The same wavelength cuts through different parts of the shoulder as the stem grows.
  const cases=[['beech',-81830,55],['birch',3108837,95],['linden',-1227184,35],['birch',3599703,160]]
  for(const [kind,seed,age] of cases){
    const frame=frames.get(growMatureTree(kind,{seed,age}))
    for(const level of [0,1])terrain(footMesh(frame,level),frame.woodForm,kind+' age '+age+' level '+level)
  }
})

test('explicit grades keep their terrain guides and a closed root collar',()=>{
  for(const kind of ['beech','birch','linden'])for(const count of [3,8]){
    const rootOffsets=Array.from({length:count},(_,i)=>.12*Math.cos(tau*i/count))
    const tree=growMatureTree(kind,{seed:7,rootOffsets})
    const {nodes,woodForm:f}=frames.get(tree)
    assert.deepEqual(f.buttresses.map(r=>r.offset),rootOffsets)
    assert.equal(tree.ground.pockets.length,count)
    assert.ok(f.stem.roots.length>=4&&f.stem.roots.length<=7)
    for(const level of [0,1]){
      const mesh=treeSkin(nodes,f,level)
      const heights=mesh.points.map(p=>p.y)
      assert.ok(heights.every(Number.isFinite))
      section(mesh,f.stem.R,heights,0)
    }
  }
})

function bake(tree){
  const map=()=>new Uint8Array(tile*tile*4)
  const pixels=map(),maps={far:map(),depth:map(),relief:map(),middle:map()}
  const [near,mid,far]=matureLevels(tree,pixels,tile,0,0,maps)
  return {pixels,sprays:maps.middle,near,mid,elevations:maps.far,dispose(){for(const g of [near,mid,far])g.dispose()}}
}

// Bake one intact blade per shoot without the woody strokes.
// Measure the connected opaque silhouettes on the actual quads in
// metres. This catches a bad UV scale as well as an oversized stamp.
function bladeLengths(geometry,pixels,vertices,grouped=false){
  const {uv,position:p,loose}=geometry.attributes
  const seen=new Set(),lengths=[]
  for(let i=0;i<p.count-1;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    const x=tile*uv.getX(i),y=tile*uv.getY(i),h=tile*uv.getY(i+1)-y
    const a=new T.Vector3().fromBufferAttribute(p,i)
    const up=new T.Vector3().fromBufferAttribute(p,i+1).sub(a).divideScalar(h)
    const right=new T.Vector3().fromBufferAttribute(p,i+vertices-2).sub(a).divideScalar(h)
    const delta=new T.Vector3()
    i+=vertices-1
    if((grouped&&x<768)||seen.has(y*tile+x))continue
    seen.add(y*tile+x)
    const occupied=new Set()
    for(let v=y;v<y+h;v++)for(let u=x;u<x+h;u++){
      if(pixels[(tile*v+u)*4+3]>127)occupied.add(v*tile+u)
    }
    for(const start of occupied){
      const region=[start]
      occupied.delete(start)
      let span=0
      for(const k of region){
        for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
          const next=k+v*tile+u
          if(occupied.delete(next))region.push(next)
        }
        for(const j of region){
          delta.copy(right).multiplyScalar(k%tile-j%tile)
          delta.addScaledVector(up,Math.floor(k/tile)-Math.floor(j/tile))
          span=Math.max(span,delta.length())
        }
      }
      lengths.push(span+.5*(up.length()+right.length()))
    }
  }
  return lengths
}

function checkBirch(near,mid){
  const {position:p,rind}=near.attributes
  for(let i=0;i<p.count;i++)if(p.getY(i)<2)
    assert.ok(rind.getX(i)>0,'detached paper on the lower stem')
  const {loose,position}=mid.attributes
  let shoots=0,hanging=0
  for(let i=0;i<position.count-1;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    shoots++
    if(position.getY(i+1)<position.getY(i))hanging++
    i+=3
  }
  assert.ok(shoots>=500&&hanging>.85*shoots)
}

for(const kind of ['beech','linden','birch'])test(kind+' projections keep the scale of the near blades',()=>{
  const birch=kind==='birch',mean=a=>a.reduce((s,n)=>s+n,0)/a.length
  const samples=birch?[[42,'summer'],[7,'summer'],[23,'summer'],[42,'spring']]:
    [[42,'summer'],[15,'summer'],[42,'spring']]
  for(const [seed,season] of samples){
    const tree=growMatureTree(kind,{seed,season})
    const rows=frames.get(tree).woodForm.outline.length,centre=Math.floor(rows/2)
    // Keep silhouettes separate in the two grouped projections.
    if(!birch)tree.instances.length=Math.min(1200,tree.instances.length)
    const chords=[]
    for(const t of tree.twigs){
      t.woodIndices=0
      t.blades=birch?t.blades.slice(-1):t.blades.slice(4,5)
      const [k]=t.blades
      const a=new T.Vector3().fromArray(t.position,3*(k-3*centre))
      const b=new T.Vector3().fromArray(t.position,3*(k+3*(rows-1-centre)))
      chords.push(a.distanceTo(b))
    }
    const {pixels,sprays,near,mid,dispose}=bake(tree)
    if(birch)checkBirch(near,mid)
    const close=bladeLengths(near,pixels,birch?6:4),middle=bladeLengths(mid,sprays,4,true)
    assert.equal(close.length,8)
    assert.ok(middle.length>=(birch?6:3))
    const measures=birch?[mean,a=>Math.min(...a),a=>Math.max(...a)]:[mean]
    for(const f of measures)
      assert.ok(Math.abs(f(middle)/f(close)-1)<=.25,'apparent leaf size in metres '+f(middle)+' vs '+f(close))
    assert.ok(Math.abs(mean(middle)/mean(chords)-1)<=.25)
    dispose()
  }
})

test('the lab ground darkens to neutral at the contact bank',()=>{
  const {ground:contact}=growMatureTree('linden',{seed:42})
  const {ground}=lightGrove(T,{shadowMap:{}},new T.Scene(),'root',contact)
  const {color}=ground.geometry.attributes
  for(let i=0;i<=contact.mound.length;i++){
    const c=new T.Color().fromBufferAttribute(color,i).multiply(ground.material.color)
    assert.ok(c.r<.06&&Math.max(c.r,c.g,c.b)-Math.min(c.r,c.g,c.b)<1e-6)
  }
  assert.ok(color.getX(color.count-1)===1)
  ground.geometry.dispose()
  ground.material.dispose()
})

test('birch paper and cork overlap for 60 cm, with short and long lenticels higher up',()=>{
  const c=new T.Color()
  for(const seed of [7,23,42]){
    const {woodForm:f}=frames.get(growMatureTree('birch',{seed}))
    const step=tau*f.stem.R/256
    let streak=0,mixed=0,short=0,long=0
    for(let j=0;j<2.5*barkRate;j++){
      const y=j/barkRate
      let pale=0,dark=0,run=0
      for(let i=0;i<256;i++){
        grain(f,(i-128)*step,y,c.setScalar(1))
        if(c.g>.78)pale++
        if(c.g<.35)dark++
        if(y<1.7)continue
        if(c.g<.43)run+=step
        else{
          if(run>=.019&&run<.047)short++
          if(run>=.062&&run<.14)long++
          run=0
        }
      }
      streak=dark>=20&&pale>=20?streak+1:0
      mixed=Math.max(mixed,streak)
    }
    assert.ok(mixed/barkRate>=.6,'paper islands in metres '+mixed/barkRate)
    assert.ok(short>30&&long>2&&short>2*long)
  }
})

test('beech has fine horizontal folds and scattered pale colonies',()=>{
  const c=new T.Color(),b=new T.Color()
  const {woodForm:f}=frames.get(growMatureTree('beech',{seed:42}))
  const bare={...f,moss:0}
  let along=0,across=0,patch=0,count=0
  for(let i=0;i<256;i++)for(let j=0;j<128;j++){
    const x=(i/256-.5)*tau*f.stem.R,y=.83+j/barkRate
    const d=grain(f,x,y,c.setScalar(1))
    grain(bare,x,y,b.setScalar(1))
    if(c.g-b.g>.136&&c.b-b.b>.08)patch++
    across+=Math.abs(d-grain(f,x+.0038,y,b.setScalar(1)))
    along+=Math.abs(d-grain(f,x,y+.0038,b.setScalar(1)))
    count++
  }
  assert.ok(patch>.035*count&&patch<.3*count)
  assert.ok(along>1.55*across,'fine relief should change faster up the stem')
})

test('rounded groups of buds span both sides of the old lateral opening',()=>{
  // Project a spray of radius 82 cm around each terminal bud. Check
  // both edges at 120 degree intervals through the body of the crown.
  for(const kind of ['beech','linden'])for(const seed of [42,15,14]){
    const tree=growMatureTree(kind,{seed})
    const {tips}=frames.get(tree)
    let deepest=0
    for(let i=0;i<6;i++){
      const yaw=i*Math.PI/3
      const outline=Array.from({length:61},(_,j)=>{
        let reach=0
        for(const {p} of tips){
          const d=.82**2-(p.y-(4+j*.2))**2
          if(d>=0)reach=Math.max(reach,p.x*Math.cos(yaw)+p.z*Math.sin(yaw)+Math.sqrt(d))
        }
        return reach
      })
      for(let j=16;j<=48;j++){
        const above=Math.max(...outline.slice(j+1,j+13))
        const below=Math.max(...outline.slice(j-12,j))
        deepest=Math.max(deepest,Math.min(above,below)-outline[j])
      }
    }
    assert.ok(deepest>.3&&deepest<(kind==='beech'?1.65:1.16),kind+' inset in metres '+deepest)
  }
})

// The base row of a very oblique middle card must not pull the opaque
// bark strip into a straight line. The first pixel centre clear of
// bark at mip 5 lies 16 atlas texels inside the foliage half.
test('middle foliage has leaves and a filter guard against solid wood',()=>{
  for(const kind of ['oak','beech','linden','birch']){
    const tree=growMatureTree(kind,{seed:42})
    const {sprays:pixels,mid,dispose}=bake(tree)
    const {loose,uv}=mid.attributes,patches=new Set()
    for(let i=0;i<loose.count-3;i++){
      if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
      const x=tile*uv.getX(i),y=tile*uv.getY(i)
      const right=tile*uv.getX(i+2),top=tile*uv.getY(i+1)
      i+=3
      if(x<768||patches.has(y))continue // small basal shoots
      assert.ok(y>=528&&x>=784&&right<=1008&&top<=976)
      let count=0
      for(let v=y;v<top;v++)for(let u=x;u<right;u++)
        if(pixels[4*(v*tile+u)+3]>127)count++
      assert.ok(count>600,kind+' empty projection')
      patches.add(y)
    }
    assert.equal(patches.size,2)
    dispose()
  }
})

test('hanging birch sprays overlap at varied scales and break into lighter tips',()=>{
  const {sprays:pixels,mid,dispose}=bake(growMatureTree('birch',{seed:42}))
  const {position,loose,uv}=mid.attributes
  const p=i=>new T.Vector3().fromBufferAttribute(position,i)
  const widths=[],lengths=[],groups=new Set()
  for(let i=0;i<position.count-3;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    widths.push(p(i+2).distanceTo(p(i)))
    lengths.push(p(i+1).distanceTo(p(i)))
    const x=tile*uv.getX(i),y=tile*uv.getY(i),span=tile*uv.getY(i+1)-y
    i+=3
    if(groups.has(y))continue
    groups.add(y)
    // Count coverage in small neighbourhoods. A pixel selected by
    // opacity should have fewer than 22 covered pixels in its 8x8 cell.
    const n=Math.ceil(span/8),cells=new Float32Array(n*n)
    let total=0,partial=0,tail=0
    for(let v=0;v<span;v++)for(let u=0;u<span;u++){
      const a=pixels[4*((y+v)*tile+x+u)+3]/255
      cells[(v>>3)*n+(u>>3)]+=a
      total+=a
      if(a<1)partial+=a
      if(v>=span/2)tail+=a
    }
    const density=cells.reduce((sum,c)=>sum+c*c,0)/total
    assert.ok(density<22,'clumped leaves '+density)
    assert.ok(partial>.35*total,'hard edges')
    assert.ok(tail>.035*total&&tail<.26*total,'tip coverage '+tail/total)
  }
  assert.equal(groups.size,2)
  assert.ok(Math.max(...widths)>1.12*Math.min(...widths))
  assert.ok(Math.max(...lengths)>1.15*Math.min(...lengths))
  dispose()
})

test('plate bark tint reaches the wood atlas, the export grain and distant wood',()=>{
  const tree=growMatureTree('plane',{form:{bark:0x202020},season:'winter',moss:0})
  const {pixels,elevations,near,mid,dispose}=bake(tree)
  try{
    const {woodForm}=frames.get(tree)
    const c=new T.Color()
    let brightest=0,wood=0
    for(let i=0;i<512*tile*4;i+=4)brightest=Math.max(brightest,pixels[i],pixels[i+1],pixels[i+2])
    for(const g of [near,mid])assert.equal(g.attributes.rind.getX(0),3)
    assert.ok(brightest<32,'plate colour in the shared atlas: '+brightest)
    for(let i=0;i<32;i++){
      grain(woodForm,i*.05,2,c.setScalar(1))
      assert.ok(Math.max(c.r,c.g,c.b)<.12,'offline plate colour')
    }
    for(let y=16;y<48;y++)for(let x=112;x<144;x++){
      const i=(y*tile+x)*4
      if(elevations[i+3]!==255)continue
      if(Math.max(elevations[i],elevations[i+1],elevations[i+2])<32)wood++
    }
    assert.ok(wood>20,'tinted trunk in the far atlas')
  }finally{dispose()}
})

test('tall linden samples all cohorts and keeps crown area and both basal shoots',()=>{
  const tree=growMatureTree('linden',{height:36,seed:1})
  const {tips,basal}=frames.get(tree)
  const {near,mid,dispose}=bake(tree)
  try{
    const {start,count,step,ids}=near.userData.sprays
    const n=tree.instances.length
    assert.ok(near.index.count<=180000&&mid.index.count<=18000)
    assert.ok(count<n/2&&basal===2)
    assert.equal(ids?.length,count,'a truncated crown needs a source index for each card group')
    const selected=new Set(ids)
    assert.equal(selected.size,count)
    for(let i=0;i<basal;i++)assert.ok(selected.has(tips.length+i),'lost basal shoot')
    // Compare the cumulative count at every cohort boundary, excluding the fixed shoots.
    for(let end=tips.length;end<n;end+=tips.length){
      const samples=ids.filter(i=>i<end).length
      const fixed=end>tips.length?basal:0
      assert.ok(Math.abs(samples-fixed-(end-fixed)*(count-basal)/(n-basal))<=1)
    }
    const p=near.attributes.position,a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
    for(let i=0;i<basal;i++){
      const j=start+ids.indexOf(tips.length+i)*step
      a.fromBufferAttribute(p,near.index.getX(j))
      b.fromBufferAttribute(p,near.index.getX(j+2))
      assert.ok(a.distanceTo(b)<1.3,'basal card grew with the canopy')
    }
    let area=0
    for(let j=start;j<near.index.count;j+=3){
      a.fromBufferAttribute(p,near.index.getX(j))
      b.fromBufferAttribute(p,near.index.getX(j+1)).sub(a)
      c.fromBufferAttribute(p,near.index.getX(j+2)).sub(a)
      area+=b.cross(c).length()/2
    }
    // Two 1.26 m wide cards per shoot, each with a random scale in [.7,1.23].
    assert.ok(area/n>2&&area/n<2.9,'area per generated shoot: '+area/n)
  }finally{dispose()}
})

// Compare the front of each real mesh with the matching 256 px elevation.
// Take maximum coverage per pixel so overlapping cards only count once.
function projectedArea(g,pixels,height){
  const {position:p,uv,loose}=g.attributes,idx=g.index.array
  const screen=new Float32Array(256*256),scale=248/(1.24*height)
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i],b=idx[i+1],c=idx[i+2]
    const x=p.getX(a)*scale+127.5,y=p.getY(a)*scale+3.5
    const bx=(p.getX(b)-p.getX(a))*scale,by=(p.getY(b)-p.getY(a))*scale
    const cx=(p.getX(c)-p.getX(a))*scale,cy=(p.getY(c)-p.getY(a))*scale
    const det=bx*cy-cx*by
    if(!det)continue
    const leaf=loose.getX(a)||loose.getX(b)||loose.getX(c)
    const x0=Math.max(0,Math.ceil(x+Math.min(0,bx,cx))),x1=Math.min(255,x+Math.max(0,bx,cx))
    const y0=Math.max(0,Math.ceil(y+Math.min(0,by,cy))),y1=Math.min(255,y+Math.max(0,by,cy))
    for(let j=y0;j<=y1;j++)for(let k=x0;k<=x1;k++){
      const v=((k-x)*cy-(j-y)*cx)/det,w=(bx*(j-y)-by*(k-x))/det,u=1-v-w
      if(u<0||v<0||w<0)continue
      const q=256*j+k
      if(!leaf){screen[q]=1;continue}
      const s=Math.floor(tile*(u*uv.getX(a)+v*uv.getX(b)+w*uv.getX(c)))
      const t=Math.floor(tile*(u*uv.getY(a)+v*uv.getY(b)+w*uv.getY(c)))
      const alpha=pixels[4*(tile*t+s)+3]/255
      screen[q]=Math.max(screen[q],Math.min(1,(alpha-.025)/.56))
    }
  }
  return screen.reduce((a,b)=>a+b,0)
}

// Test both ends of the tall range. At 32 m the middle card count
// for this seed used to lock a regular stride onto the same few tips.
const densityCases=[
  ['birch',19,1],['beech',19,1],['horseChestnut',19,1],['linden',32,42],
  ['linden',40,1],['birch',40,1],['horseChestnut',40,1],
  ['plane',19,1],['plane',40,42],['oak',18,1],['oak',40,42]
]
for(const [kind,height,seed] of densityCases)test(kind+' crown density at '+height+' m height',()=>{
  const tree=growMatureTree(kind,{height,seed})
  const {pixels,sprays,elevations,near,mid,dispose}=bake(tree)
  try{
    let far=0
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      const alpha=elevations[(tile*y+x)*4+3]/255
      far+=Math.max(0,Math.min(1,(alpha-.12)/.76))
    }
    for(const g of [near,mid]){
      if(kind==='oak'){
        // A tall oak can exhaust its ring allowance. Even the remaining
        // narrow strips must sample the bark chart, never the white swatch.
        const {rind,uv}=g.attributes
        let wood=0
        for(let j=0;j<rind.count;j++){
          if(rind.getZ(j)>0)continue
          assert.ok(rind.getX(j)>.5&&rind.getZ(j)<0)
          assert.ok(Number.isFinite(uv.getY(j)))
          wood++
        }
        assert.ok(wood>500)
      }
      const ratio=projectedArea(g,g===mid?sprays:pixels,tree.height)/far
      assert.ok(Math.abs(1-ratio)<.15,'projected area relative to the far crown: '+ratio)
    }
  }finally{dispose()}
})
