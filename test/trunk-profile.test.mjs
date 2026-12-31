import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Vector3} from 'three'
import {growMatureTree,frames,leafyFrame} from '../src/mature.js'
import {createMatureGrove} from '../src/mature-grove.js'
import {views} from '../src/tree-projection.js'
import {section} from './wood-sections.mjs'
import {treeSkin} from '../src/tree-skin.js'

// Rotate the rays slightly so they do not follow the mesh seams.
const count=180,tau=Math.PI*2,offset=.307
const cos=Array.from({length:count},(_,i)=>Math.cos(tau*(i+offset)/count))
const sin=Array.from({length:count},(_,i)=>Math.sin(tau*(i+offset)/count))
const average=a=>a.reduce((s,n)=>s+n,0)/a.length

// Slice the rendered wood, including near displacement, in horizontal
// planes. Equal angular distances keep subdivision density from weighting
// the result. Take the first crossing seen from inside the stem.
function stemSections({nodes,woodForm},level=0){
  const skin=treeSkin(nodes,woodForm,level)
  const {faces,normals,coords}=skin
  const p=skin.points.map((v,i)=>level<0?v:v.clone().addScaledVector(normals[i],level===0?coords[i][2]:0))
  const mesh={points:p,faces},heights=p.map(v=>v.y)
  function slice(y,oneLoop=false){
    let j=1
    while(j+1<nodes.length&&nodes[j].p.y<y)j++
    const a=nodes[j-1].p,b=nodes[j].p
    const centre=a.clone().lerp(b,(y-a.y)/(b.y-a.y))
    const loops=section(mesh,1,heights,y),edges=[]
    if(oneLoop)assert.equal(loops.length,1,'basal wall must have a single perimeter')
    for(const loop of loops)for(let k=0;k<loop.length;k++){
      const a=loop[k],b=loop[(k+1)%loop.length]
      edges.push(a.x,a.z,b.x,b.z)
    }
    const r=new Float64Array(count)
    // Fit out the first harmonic so a leaning centreline cannot
    // masquerade as an irregular cross section.
    for(let pass=0;pass<4;pass++){
      r.fill(Infinity)
      for(let i=0;i<edges.length;i+=4){
        const x=edges[i]-centre.x,z=edges[i+1]-centre.z
        const dx=edges[i+2]-edges[i],dz=edges[i+3]-edges[i+1],cross=x*dz-z*dx
        for(let k=0;k<count;k++){
          const det=cos[k]*dz-sin[k]*dx,t=(x*sin[k]-z*cos[k])/det
          if(t<0||t>1)continue
          const d=cross/det
          if(d>0&&d<r[k])r[k]=d
        }
      }
      assert.ok(r.every(Number.isFinite),'open cross section at '+y)
      if(pass<3)for(let k=0;k<count;k++){
        centre.x+=1.75*r[k]*cos[k]/count
        centre.z+=1.75*r[k]*sin[k]/count
      }
    }
    return {r,centre,mean:average(r),max:Math.max(...r),min:Math.min(...r)}
  }
  return slice
}

// Ignore cracks and minor rolls on the same broad buttress. A crest
// must descend on both sides before reaching a taller neighbour.
function crests(r){
  const at=i=>r[(i+count)%count]
  const smoothed=Array.from(r,(_,i)=>(at(i-3)+2*at(i-2)+3*at(i-1)+4*at(i)+3*at(i+1)+2*at(i+2)+at(i+3))/16)
  const mean=average(smoothed)
  const h=i=>smoothed[(i+count)%count],peaks=[]
  for(let i=0;i<count;i++){
    if(h(i)<=h(i-1)||h(i)<h(i+1))continue
    let l=h(i),r=h(i)
    for(let j=1;j<=14;j++){
      if(h(i-j)>h(i))break
      l=Math.min(l,h(i-j))
    }
    for(let j=1;j<=14;j++){
      if(h(i+j)>h(i))break
      r=Math.min(r,h(i+j))
    }
    const relief=h(i)-Math.max(l,r)
    if(relief>mean*.045)peaks.push({i,h:h(i)})
  }
  return peaks
}
function harmonics(s){
  const {r,mean}=s
  let sum=0,power=0
  for(const a of r)sum+=(a-mean)**2
  for(let k=2;k<=5;k++){
    let u=0,v=0
    for(let i=0;i<count;i++){
      u+=cos[k*i%count]*(r[i]-mean);v+=sin[k*i%count]*(r[i]-mean)
    }
    power+=2*(u*u+v*v)/count
  }
  return power/sum
}

function clearance(point,{r,centre}){
  const x=point.x-centre.x,z=point.z-centre.z
  const t=(Math.atan2(z,x)/tau*count+count-offset)%count
  const j=Math.floor(t),radius=r[j]+(r[(j+1)%count]-r[j])*(t-j)
  return Math.hypot(x,z)-radius
}

// Generic proportion limits. The relative character assigned to each
// species in the generator is a modelling assumption.
const bands=[
  [.5,1.7,2.2,2.3,3.7],
  [1,1.2,1.7,1.7,2.5],
  [1.5,1.05,1.6,1.4,2.4],
  [2,1,1.5,1.3,2.2],
  [3,1,1.4,1.3,1.8]
]
const specimens=[
  [1,70,0],[4,40,0],[7,120,0],[13,40,0],[42,70,0],[92,165,0],[99,165,0],
  [5,165,1],[42,70,1],[159,70,1]
]
for(const kind of ['oak','beech','linden','birch'])test(kind+' has a fluted foot and a curved, non-circular stem',()=>{
  for(const [seed,age,level] of specimens){
    const label=kind+' seed '+seed+' age '+age+' level '+level
    const tree=growMatureTree(kind,{seed,age}),frame=frames.get(tree)
    const nominal=frame.woodForm.height*frame.woodForm.girth
    const slice=stemSections(frame,level)
    const reference=slice(4.25*nominal),r0=reference.mean
    assert.ok(Math.abs(r0/nominal-1)<.06,label+' unflared reference')
    const sections=bands.map(([height,low,high,small,large])=>{
      const s=slice(height*r0,height<=1),mean=s.mean/r0,max=s.max/r0
      const where=label+' at '+height+' radii'
      assert.ok(mean>=low&&mean<=high,where+' mean '+mean)
      assert.ok(max>=small&&max<=large,where+' largest '+max)
      return s
    })
    const top=sections.at(-1),ratio=top.max/top.mean
    assert.ok(ratio>=1.25&&ratio<=1.45,label+' upper ratio '+ratio)
    assert.ok(harmonics(top)>.8,label+' low harmonics')
    const lean=sections.map(({centre:p})=>Math.hypot(reference.centre.x-p.x,reference.centre.z-p.z))
    assert.ok(Math.max(...lean)>.055*r0,label+' lateral drift')
    const low=slice(.06*r0,true)
    assert.ok(low.mean>sections[0].mean+.34*r0,label+' shallow skirt')
    assert.ok(low.min<low.mean-.3*r0,label+' soil pockets')
    const ribs=crests(slice(.75*r0,true).r)
    assert.ok(ribs.length>=3&&ribs.length<=5,label+' buttress count '+ribs.length)
    assert.equal(ribs.length,frame.woodForm.buttresses.length,label+' visible ribs')
    assert.equal(crests(sections[0].r).length,ribs.length,label+' lower shoulders')
    assert.equal(crests(sections[1].r).length,ribs.length,label+' upper shoulders')
    const gaps=ribs.map(({i},k)=>(ribs[(k+1)%ribs.length].i-i+count)%count)
    const heights=ribs.map(v=>v.h)
    assert.ok(Math.max(...gaps)>1.08*Math.min(...gaps),label+' unequal spacing')
    assert.ok(Math.min(...gaps)>.42*count/ribs.length,label+' distinct ribs')
    assert.ok(Math.max(...heights)-Math.min(...heights)>.1*r0,label+' unequal ribs')
    const ground=slice(0,true)
    assert.ok(ground.mean-low.mean>.09*r0,label+' steep soil intersection')
    // Drop each shoulder vertically to grade. Every one must be
    // comfortably inside the footprint, even on a leaning stem.
    const shoulder=sections[0]
    for(const {i} of crests(shoulder.r)){
      const x=shoulder.centre.x+cos[i]*shoulder.r[i]
      const z=shoulder.centre.z+sin[i]*shoulder.r[i]
      assert.ok(clearance({x,z},ground)<-.18*r0,label+' undercut buttress')
    }
    for(const {at} of tree.ground.pockets){
      assert.ok(clearance(new Vector3(...at),ground)>0,label+' litter inside the stem')
    }
    if(kind==='linden'){
      // Check the placed twigs, including their rotations. Their base
      // must be in the burr and the terminal bud in the open.
      for(let i=frame.tips.length;i<frame.tips.length+2;i++){
        const [id,x,y,z,yaw,pitch]=tree.instances[i]
        const base=new Vector3(x,y,z),axis=new Euler(pitch,yaw,0,'YXZ')
        const bud=new Vector3().fromArray(tree.twigs[id].position,5*18+3).applyEuler(axis).add(base)
        assert.ok(y<2.3*r0&&clearance(base,slice(y))<0,label+' detached shoot')
        assert.ok(clearance(bud,slice(bud.y))>0,label+' buried shoot')
      }
    }
  }
})

test('a loaded summer oak has five to seven supports under a bent, fluted bole',()=>{
  const counts=new Set()
  for(const seed of [1,9,20,37,42,77]){
    const tree=growMatureTree('oak',{seed}),live=leafyFrame(tree)
    const {stem,buttresses}=live.woodForm
    assert.ok(stem.knots.filter(k=>k.socket).length>=2)
    assert.equal(tree.ground.pockets.length,buttresses.length)
    assert.equal(tree.ground.mound,stem.mound)
    for(const level of [0,1]){
      const slice=stemSections(live,level)
      const reference=slice(stem.R*4.25),r0=reference.mean
      const upper=slice(3*r0)
      assert.ok(upper.max/upper.mean>1.24&&harmonics(upper)>.78)
      const delta=slice(r0,true).centre.sub(reference.centre)
      assert.ok(Math.hypot(delta.x,delta.z)>.09*r0)
      const base=slice(0,true)
      for(const {at} of tree.ground.pockets)assert.ok(clearance(new Vector3(...at),base)>0)
      for(const [h,lo,hi,small,large] of bands){
        const {mean,max,r}=slice(h*r0,true)
        assert.ok(mean/r0>=lo&&mean/r0<=hi&&max/r0>=small&&max/r0<=large)
        if(h<=1)assert.equal(crests(r).length,buttresses.length)
      }
    }
    counts.add(buttresses.length)
  }
  assert.deepEqual([...counts].sort(),[5,6,7])
  const roots=[.06,-.1,.04,.05]
  const custom=leafyFrame(growMatureTree('oak',{rootOffsets:roots}))
  assert.deepEqual(custom.woodForm.buttresses.map(b=>b.offset),roots)
})

test('oak grain turns around both sides of the raised socket',()=>{
  const {nodes,woodForm}=frames.get(growMatureTree('oak',{seed:42}))
  const {R,knots:[bud],tiltX,tiltZ,bowX,bowZ,top}=woodForm.stem
  const {points,coords}=treeSkin(nodes,woodForm,0)
  let left=0,right=0
  for(const [i,p] of points.entries()){
    const t=p.y/R
    if(Math.abs(t-bud.h)>.05)continue
    // Compare the physical azimuth and the angular texture coordinate
    // on the same section. The grain should recover beyond the rim.
    const c=Math.sin(Math.PI*t/top)
    const a=Math.atan2(p.z-tiltZ*t-bowZ*c,p.x-tiltX*t-bowX*c)
    const side=Math.atan2(Math.sin(a-bud.a),Math.cos(a-bud.a))/bud.width
    const turn=Math.sin(coords[i][0]/R-a)
    if(Math.abs(side)>3.1)assert.ok(Math.abs(turn)<.005)
    if(Math.abs(side)>.32&&Math.abs(side)<.95){
      assert.ok(Math.sign(side)*turn<-.02)
      if(side<0)left++
      else right++
    }
  }
  assert.ok(left>=2&&right>=2)
})

test('the basal taper leaves the head of a pollard swollen',()=>{
  for(const kind of ['linden','plane','horseChestnut']){
    const frame=frames.get(growMatureTree(kind,{seed:42,shape:'pollard'}))
    const slice=stemSections(frame)
    const neck=slice(frame.nodes[14].p.y),head=slice(frame.nodes[17].p.y-.055)
    assert.ok(head.mean>1.3*neck.mean,kind)
  }
})

test('the eight horizontal far views preserve the projected flare',()=>{
  const tree=growMatureTree('oak',{seed:42,height:18}),frame=frames.get(tree)
  const grove=createMatureGrove([tree],[{at:[0,0,0]}])
  try{
    const {width,data}=grove.group.children[2].material.map.image
    const slice=stemSections(frame,1),texels=248/(1.24*tree.height)
    // Each directional cell has a four-texel guard band. Compare the
    // opaque spans with the middle mesh at exactly these pixel rows.
    for(const row of [3,9,19]){
      const {r}=slice(row/texels)
      for(let i=0;i<8;i++){
        const v=views[i],x=r.map((radius,k)=>radius*(v.z*cos[k]-v.x*sin[k]))
        const expected=(Math.max(...x)-Math.min(...x))*texels
        const start=((i>>2)*256+4+row)*width+i%4*256
        let first=256,last=0,solid=0
        for(let j=0;j<256;j++)if(data[4*(start+j)+3]===255){
          first=Math.min(j,first);last=j;solid++
        }
        assert.equal(solid,last-first+1,'gap in the projected stem')
        assert.ok(Math.abs(solid-expected)<3,'stem width in view '+i+' row '+row)
      }
    }
  }finally{grove.dispose()}
})
