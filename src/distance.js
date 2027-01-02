import {Box3,Color,Vector3,MathUtils} from 'three'
import {plantBuilder,plantShape,orientFaces} from './plants.js'

const V=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const up=V(0,1,0)
const {clamp}=MathUtils

// Large fern crowns carry many small leaflets. Start their stand while
// the last tier of leaflets is folding away, before it leaves gaps.
export function standDistance(profile,quality){
  if(profile.standAt)return profile.standAt*(quality===2?1.4:quality===0?.7:1)
  // A fruiting crown is already a useful silhouette from a few metres
  // away. Reserve the individual berries and leaflet teeth for close views.
  if(profile.harvest)return Math.max(1.86,profile.mid*(quality===2?.99:quality===0?.478:.674))
  if(profile.submerged)return quality===2?6.25:quality===0?3.5:4.7
  const woodland=profile.habitat==='primeval'
  const ratio=woodland?(quality===0?.73:.94):(quality===0?1.02:1.25)
  return Math.max(4.5,profile.mid*ratio)*(quality===2?1.23:1)
}

// Group by organ first. Farthest-point seeds preserve outlying heads and
// leave the gaps between spikes open. Nothing depends on the camera or time.
function lobes(points,limit,tolerance,vertical=false){
  const dist2=vertical?(p,q)=>(p.x-q.x)**2+(p.z-q.z)**2:(p,q)=>p.distanceToSquared(q)
  const centers=[points.reduce((a,b)=>a.p.y>b.p.y?a:b).p.clone()]
  while(centers.length<limit){
    let best,d2=tolerance*tolerance
    for(const {p} of points){
      let nearest=Infinity
      for(const q of centers)nearest=Math.min(nearest,dist2(p,q))
      if(nearest>d2){d2=nearest;best=p}
    }
    if(!best)break
    centers.push(best.clone())
  }
  let bins
  for(let pass=0;pass<3;pass++){
    bins=centers.map(()=>[])
    for(const sample of points){
      let k=0,dist=Infinity
      for(let j=0;j<centers.length;j++){
        const d=dist2(centers[j],sample.p)
        if(d<dist){dist=d;k=j}
      }
      bins[k].push(sample)
    }
    if(pass<2)bins.forEach((bin,j)=>{
      if(!bin.length)return
      const center=centers[j].setScalar(0)
      let total=0
      for(const {p,area} of bin){center.addScaledVector(p,area);total+=area}
      center.divideScalar(total)
    })
  }
  return bins.filter(bin=>bin.length)
}

// Weight pigment by triangle area. One inflorescence made from hundreds
// of small florets should not outweigh the whole leaf canopy.
function measure(points,kind){
  const a=new Color(0),b=new Color(0),box=new Box3(),center=V()
  let area=0,thin=0,birth=0
  for(const s of points){
    box.expandByPoint(s.p)
    for(const channel of ['r','g','b']){
      a[channel]+=s.fresh[channel]*s.area
      b[channel]+=s.ripe[channel]*s.area
    }
    thin+=s.thin*s.area
    birth+=s.birth*s.area
    center.addScaledVector(s.p,s.area)
    area+=s.area
  }
  a.multiplyScalar(1/area);b.multiplyScalar(1/area)
  const mat={a,b,kind,thin:thin/area}
  return {mat,box,area,birth:birth/area,center:center.divideScalar(area)}
}

// The connected pieces of the far mesh: one stem, leaf or flower each.
function pieces(source,end){
  const {organ,hinge,position,normal,tint,ripeTint}=source.attributes,refs=source.index.array,owner=new Map()
  const find=i=>{while(owner.get(i)!==i){owner.set(i,owner.get(owner.get(i)));i=owner.get(i)}return i}
  for(let i=0;i<end;i++)if(!owner.has(refs[i]))owner.set(refs[i],refs[i])
  for(let i=0;i<end;i+=3){const a=find(refs[i]);owner.set(find(refs[i+1]),a);owner.set(find(refs[i+2]),a)}
  const found=new Map(),at=i=>V().fromBufferAttribute(position,i),u=V(),v=V()
  for(let i=0;i<end;i+=3){
    const key=find(refs[i]),corners=[refs[i],refs[i+1],refs[i+2]]
    let piece=found.get(key)
    if(!piece)found.set(key,piece={kind:organ.getX(key),birth:organ.getW(key),base:V().fromBufferAttribute(hinge,key),
      area:0,center:V(),n:V(),ids:new Set(),fresh:new Color(0),ripe:new Color(0),thin:0})
    const [a,b,c]=corners.map(at),area=u.subVectors(b,a).cross(v.subVectors(c,a)).length()*.5
    piece.area+=area
    for(const j of corners){
      piece.ids.add(j)
      piece.center.addScaledVector(at(j),area/3)
      piece.n.addScaledVector(u.fromBufferAttribute(normal,j),area)
      for(const [sum,from] of [[piece.fresh,tint],[piece.ripe,ripeTint]]){
        sum.r+=from.getX(j)*area/3;sum.g+=from.getY(j)*area/3;sum.b+=from.getZ(j)*area/3
      }
      piece.thin+=tint.getW(j)*area/3
    }
  }
  return [...found.values()].filter(p=>p.area>1e-12).map(p=>{
    for(const k of ['fresh','ripe','center'])p[k].multiplyScalar(1/p.area)
    p.n.normalize()
    p.mat={a:p.fresh,b:p.ripe,kind:p.kind,thin:p.thin/p.area}
    return p
  })
}

// The centre line of a stem or a long leaf with its half width, reduced to
// the joints that shape it.
function centreLine(source,piece,most,tolerance){
  const {position,organ}=source.attributes,rings=new Map()
  for(const i of piece.ids){
    const t=organ.getY(i)
    if(!rings.has(t))rings.set(t,[])
    rings.get(t).push(V().fromBufferAttribute(position,i))
  }
  const path=[...rings].sort((a,b)=>a[0]-b[0]).map(([t,ring])=>{
    const p=ring.reduce((a,q)=>a.add(q),V()).divideScalar(ring.length)
    return {t,p,r:ring.reduce((a,q)=>Math.max(a,q.distanceTo(p)),0)}
  })
  let keep=path.length>1?[0,path.length-1]:[0]
  while(keep.length>1&&keep.length<most){
    let best,worst=tolerance
    for(let j=1;j<keep.length;j++)for(let i=keep[j-1]+1;i<keep[j];i++){
      const a=path[keep[j-1]].p,d=path[keep[j]].p.clone().sub(a),q=path[i].p.clone().sub(a)
      const off=q.addScaledVector(d,-clamp(q.dot(d)/Math.max(1e-12,d.lengthSq()),0,1)).length()
      if(off>worst){worst=off;best=i}
    }
    if(best===undefined)break
    keep=[...keep,best].sort((a,b)=>a-b)
  }
  return keep.map(i=>path[i])
}

// One folded quad stands for a leaf, at its place, with its area, turn and
// pigment. When leaves have to go, the others spread over their share.
function foldedLeaves(b,source,leaves,limit,{fill=1,fold=0,slender=3}={}){
  const {position}=source.attributes,total=leaves.reduce((sum,p)=>sum+p.area,0),n=Math.min(limit,leaves.length),share=total/n
  let sum=0,next=0
  for(const leaf of leaves){
    sum+=leaf.area
    if(n<leaves.length&&sum<(next+.5)*share)continue
    next++
    const points=[...leaf.ids].map(i=>V().fromBufferAttribute(position,i))
    const farthest=q=>points.reduce((a,p)=>p.distanceToSquared(q)>a.distanceToSquared(q)?p:a)
    const tip=farthest(leaf.base),foot=farthest(tip),length=foot.distanceTo(tip)
    if(length<1e-6)continue
    const axis=tip.clone().sub(foot).divideScalar(length),side=V().crossVectors(leaf.n,axis)
    if(side.lengthSq()<1e-6)side.set(-axis.z,0,axis.x)
    side.normalize()
    const grow=Math.sqrt(fill)*(n<leaves.length?Math.min(2.4,Math.sqrt(share/leaf.area)):1)
    // An arched blade keeps its bend and its length and only becomes wider.
    const line=length*length>leaf.area*(slender)&&centreLine(source,leaf,4,length*.05)
    if(line&&line.length>2){
      let area=0,k
      for(let j=1;j<line.length;j++)area+=line[j].p.distanceTo(line[j-1].p)*(line[j].r+line[j-1].r)
      const wide=area>0?Math.min(4,leaf.area*grow*grow/area):0
      if(wide){
        for(const [j,{p,r,t}] of line.entries()){
          const way=line[Math.min(j+1,line.length-1)].p.clone().sub(line[Math.max(0,j-1)].p).normalize()
          const across=V().crossVectors(leaf.n,way)
          if(across.lengthSq()<1e-4)across.copy(side)
          across.normalize()
          const face=V().crossVectors(way,across)
          for(const s of [-1,1]){
            const id=b.point(p.clone().addScaledVector(across,s*r*wide),face.clone().addScaledVector(across,s*.3).normalize(),
              leaf.mat,t,s,.94+.11*t,leaf.base,0,leaf.birth)
            if(s<0)k=id
          }
          if(j)b.strip(k,2,0)
        }
        continue
      }
    }
    // A round leaf becomes as broad as its area.
    const half=leaf.area/(foot.distanceTo(leaf.center)+leaf.center.distanceTo(tip))*grow
    const place=p=>p.clone().sub(leaf.center).multiplyScalar(grow).add(leaf.center)
    const k=b.point(place(foot),leaf.n,leaf.mat,0,0,.94,leaf.base,0,leaf.birth)
    for(const s of [-1,1]){
      const p=leaf.center.clone().addScaledVector(side,half*s).addScaledVector(leaf.n,half*fold)
      b.point(p,leaf.n.clone().addScaledVector(side,.3*s).normalize(),leaf.mat,.5,s,1,leaf.base,0,leaf.birth)
    }
    b.point(place(tip),leaf.n,leaf.mat,1,0,1.05,leaf.base,0,leaf.birth)
    b.triangle(k,k+1,k+3,0);b.triangle(k,k+3,k+2,0)
  }
}

// The real stems with fewer joints, as crossed or single ribbons. The largest
// come first, so a small budget still holds the whole scaffold.
function ribbons(b,source,stems,height,budget){
  const list=[]
  for(const stem of stems){
    const line=centreLine(source,stem,4,height*.016);let size=0
    if(line.length<2)continue
    for(let j=1;j<line.length;j++)size+=line[j].p.distanceTo(line[j-1].p)*(line[j].r+line[j-1].r)
    list.push({stem,line,size})
  }
  list.sort((a,b)=>b.size-a.size)
  for(const [i,{stem,line}] of list.entries()){
    const planes=i<(list.length>12?12:3)?2:1,cost=2*planes*(line.length-1)
    if(budget<cost)continue
    budget-=cost
    const way=line.at(-1).p.clone().sub(line[0].p).normalize()
    const side=V(-way.z,0,way.x);if(side.lengthSq()<.02)side.set(Math.cos(i*2.4),0,Math.sin(i*2.4));side.normalize()
    for(let k=0;k<planes;k++){
      const n=V().crossVectors(way,side);n.y+=.21;n.normalize()
      for(const [j,{p,r,t}] of line.entries()){
        let q
        // The joints lie on the centre line, so a hidden ribbon has no width.
        for(const s of [-1,1]){
          const id=b.point(p.clone().addScaledVector(side,s*r),n,stem.mat,t,s,1,p,0,stem.birth)
          if(s<0)q=id
        }
        if(j)b.strip(q,2,0)
      }
      side.cross(way).normalize()
    }
  }
}

// Opaque folded masses, in model space. Keeping the same organ IDs makes the
// reduced mesh respond to the same cut, growth, fruit and dormancy controls.
// Herbs with finely cut leaves are read from the far mesh like wild plants.
const herbs=new Set(['dill','parsley','lovage','chervil','caraway','coriander'])

// These species bring a distant model of their own and need no source mesh.
export const ownStand=(name,profile)=>!herbs.has(name)&&!!(profile.pads||profile.submerged||profile.habitat==='primeval'||profile.harvest)

export function standShape(name,profile,source,variant,seed=0,underground=false){
  if(ownStand(name,profile)){
    // Preserve the seams in a lily pad, the arches of each frond and the
    // positions of leaves that define the outer edge of a crown.
    const simple=plantShape(name,variant,seed,true,underground)
    const a=simple.attributes.hinge
    for(let i=0;i<a.count;i++)a.setW(i,-1)
    return simple
  }
  const b=plantBuilder(name)
  const {position,organ,ripeTint,tint}=source.attributes
  const refs=source.index.array,parts=new Map(),vertices=new Map()
  function vertex(i){
    if(vertices.has(i))return vertices.get(i)
    const kind=organ.getX(i)
    const v={i,p:V().fromBufferAttribute(position,i),area:0,
      fresh:new Color().fromBufferAttribute(tint,i),ripe:new Color().fromBufferAttribute(ripeTint,i),
      birth:organ.getW(i),thin:tint.getW(i)}
    if(!parts.has(kind))parts.set(kind,[])
    parts.get(kind).push(v)
    vertices.set(i,v)
    return v
  }
  const u=V(),v=V()
  for(let i=0;i<source.ranges[0];i+=3){
    const a=vertex(refs[i]),d=vertex(refs[i+1]),e=vertex(refs[i+2])
    const area=Math.max(1e-14,u.subVectors(a.p,d.p).cross(v.subVectors(e.p,d.p)).length()/6)
    a.area+=area;d.area+=area;e.area+=area
  }
  const h=profile.height,phase=variant*2.39996+.37
  const broad=profile.woody||profile.hanging||name==='woodFern'
  const hedge=profile.woody||profile.hanging||name==='uprightGeranium'
  const spikes={grapeHyacinth:1,purpleLoosestrife:[3,4,2][variant],lavender:10,mullein:1,cattail:2,teasel:3,greatBurnet:4}[name]
  // Cut herbs change so close by that their middle detail is still in view.
  const organs=pieces(source,source.ranges[herbs.has(name)?1:0]),leaves=organs.filter(p=>p.kind===1||p.kind===9)
  const scrub=profile.habitat==='scrub'
  foldedLeaves(b,source,leaves,scrub?260:herbs.has(name)?84:hedge?52:broad||name==='duckweed'||profile.habitat==='bedding'?24:12,
    // Shrubs hold most leaves level. A cupped fold stays visible from the side.
    // The leaves of the blackthorn also stand for the twigs left out.
    {fill:name==='blackthorn'?1.14:1,fold:scrub?.35:0,slender:scrub||name==='arrowhead'?9:name==='wildGarlic'?2.2:3})
  const stems=parts.get(0)
  const wood=stems&&measure(stems,0)
  const root=V(0,Math.min(0,wood?.box.min.y??0),0)
  function cane(start,tip,r,angle){
    const side=V(Math.cos(angle),0,Math.sin(angle))
    for(let i=0;i<2;i++){
      const n=V(-side.z,.38,side.x).normalize()
      const k=b.point(start.clone().addScaledVector(side,-r),n,wood.mat,0,-1,.78,start,0,-.2)
      b.point(start.clone().addScaledVector(side,r),n,wood.mat,0,1,.85,start,0,-.2)
      b.point(tip.clone().addScaledVector(side,-.63*r),n,wood.mat,1,-1,.97,start,0,-.2)
      b.point(tip.clone().addScaledVector(side,.63*r),n,wood.mat,1,1,1,start,0,-.2)
      b.strip(k+2,2,0)
      side.set(-side.z,0,side.x)
    }
  }
  function kite(low,top,middle,side,half,n,material,base,birth){
    const k=b.point(low,n,material,.08,0,.78,base,0,birth)
    for(const s of [-1,1]){
      const normal=n.clone().addScaledVector(side,s*.47).normalize()
      b.point(middle.clone().addScaledVector(side,s*half),normal,material,.58,s,s<0?.95:1.04,base,0,birth)
    }
    b.point(top,n,material,1,0,1.08,base,0,birth)
    b.triangle(k,k+1,k+3,0);b.triangle(k,k+3,k+2,0)
  }
  for(const [kind,points] of parts){
    if(!kind||kind===1||kind===9||kind===2&&profile.woody)continue
    const spike=spikes&&kind!==4
    const limit=spike?spikes:kind===4?4:name==='meadowsweet'||herbs.has(name)?8:name==='threadleafCoreopsis'?16:broad?6:4
    const tolerance=profile.floating?.044:spike?h*.043:herbs.has(name)||name==='threadleafCoreopsis'?h*.05:h*.095
    let clusters
    if(kind===4&&name==='redCurrant'){
      // Keep each fruit clock intact. A pick must remove the same raceme
      // on either side of the transition.
      const racemes=new Map()
      for(const sample of points){
        if(!racemes.has(sample.birth))racemes.set(sample.birth,[])
        racemes.get(sample.birth).push(sample)
      }
      clusters=[...racemes.values()]
    }else clusters=lobes(points,limit,tolerance,spike)
    for(const [j,lobe] of clusters.entries()){
      const {mat,box,area,birth,center}=measure(lobe,kind)
      const size=box.getSize(V()),mid=box.getCenter(V()).lerp(center,.28)
      const angle=Math.hypot(mid.x,mid.z)>.006?Math.atan2(mid.z,mid.x):phase+j*2.4
      const axis=V(Math.cos(angle),0,Math.sin(angle)),side=V(-axis.z,0,axis.x)
      const radius=.5*Math.max(size.x,size.z,.001)
      // Side-on spikes read as two intersecting folds. A flat corolla
      // keeps a tilted top face so its colour survives an overhead view.
      if(spike&&size.y>.002){
        // Fit an inclined axis to the flower positions. A long raceme
        // remains narrow even when its tip leans over another stem.
        let xx=0,zz=0,yy=0
        for(const {p,area:w} of lobe){
          const dy=p.y-center.y
          xx+=(p.x-center.x)*dy*w;zz+=(p.z-center.z)*dy*w;yy+=dy*dy*w
        }
        const slope=V(clamp(xx/yy,-.92,.92),1,clamp(zz/yy,-.92,.92))
        const foot=center.clone().addScaledVector(slope,box.min.y-center.y)
        const tip=center.clone().addScaledVector(slope,box.max.y-center.y)
        const r=name==='purpleLoosestrife'?.0126*h:name==='lavender'?Math.min(.014*h,radius):
          clamp(area/(size.y*5.4),radius*.43,radius*.98)
        for(const d of [side,axis]){
          const face=V(-d.z,.41,d.x).normalize()
          const rings=name==='lavender'?[[0,.44],[.51,1.16],[1,.32]]:[[0,.22],[.24,.93],[.67,1],[1,.14]]
          for(const [t,w] of rings){
            const p=foot.clone().lerp(tip,t)
            let k
            for(const s of [-1,1]){
              const id=b.point(p.clone().addScaledVector(d,r*w*s),face,mat,t,s,.8+.26*t,center,0,birth)
              if(s===-1)k=id
            }
            if(t)b.strip(k,2,0)
          }
        }
        continue
      }
      const tall=size.y>radius*1.08
      const weight=name==='meadowsweet'?.83:name==='bugloss'||name==='sage'?.62:
        name==='redCurrant'?.74:name==='shrubRose'&&kind===4?.36:name==='thistle'?.88:
        name==='redClover'||name==='woodAnemone'||name==='shrubRose'?1.15:1
      const half=clamp(Math.sqrt(area*.34),radius*.46,radius*1.06)*weight
      const rise=Math.max(size.y*.5,radius*.33)*Math.sqrt(weight)
      const bottom=V(mid.x,mid.y-rise,mid.z),top=V(mid.x,mid.y+rise,mid.z)
      const n=axis.clone().addScaledVector(up,.42).normalize()
      kite(bottom,top,mid,side,half,n,mat,center,birth)
      if(tall)kite(bottom,top,mid,axis,half,side.clone().addScaledVector(up,.42).normalize(),mat,center,birth)
      else{
        const start=mid.clone().addScaledVector(axis,-half)
        const end=mid.clone().addScaledVector(axis,half)
        start.y-=rise*.53;end.y+=rise*.53
        kite(start,end,mid,side,half,up,mat,center,birth)
      }
    }
  }
  if(name==='fiddlehead'){
    // Preserve the single rolled tip. Average each authored stalk ring,
    // then keep every third centre along the outside of the spiral.
    const rings=new Map()
    for(const {i,p} of stems){
      const t=organ.getY(i)
      if(!rings.has(t))rings.set(t,{p:V(),count:0})
      const ring=rings.get(t)
      ring.p.add(p);ring.count++
    }
    const path=[...rings.values()].map(q=>q.p.divideScalar(q.count))
    let previous=root
    for(let i=2;i<path.length;i++){
      if(i>3&&i%3&&i<path.length-1)continue
      cane(previous,path[i],.0067-.0027*i/path.length,phase)
      previous=path[i]
    }
  }else ribbons(b,source,organs.filter(p=>p.kind===0),h,herbs.has(name)?56:scrub?230:hedge?name==='lavender'?124:64:broad||name==='rush'?44:28)
  const shape=b.finish(),a=shape.attributes
  // A negative detail marker selects the complementary transition in the
  // shared material. It costs no extra vertex channel or shader variant.
  const xyz=[],normal=[]
  for(let i=0;i<a.position.count;i++){
    a.hinge.setW(i,-1)
    xyz.push(a.position.getX(i),a.position.getY(i),a.position.getZ(i))
    normal.push(a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i))
  }
  orientFaces(shape.index.array,xyz,normal)
  return shape
}
