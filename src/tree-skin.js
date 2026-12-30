import {Vector3, Color} from 'three'

const V=Vector3, tau=2*Math.PI
const clamp=x=>Math.max(0,Math.min(1,x))
function hash(x,y){
  let a=Math.imul(x,131071)^Math.imul(y,16777619)
  a=Math.imul(a^(a>>>16),0x45d9f3b)
  return ((a^(a>>>16))>>>0)/4294967296
}
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j
  const u=a*a*(3-2*a),v=b*b*(3-2*b)
  return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v
}

// A layer of stretched growth centres. Competing edges form junctions
// where three plates meet. Tilting each plate lifts one lip above its
// neighbour. Return the distance to the seam in units of cell width.
function plates(x,y,out){
  let first=Infinity,second=Infinity,lip=0
  for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++){
    for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++){
      const dx=x-i-.1-.8*hash(i,j),dy=y-j-.1-.8*hash(j+31,i)
      const d=dx*dx+dy*dy
      if(d<first){
        second=first;first=d
        lip=dy*.38+hash(i+79,j)*.4
      }else if(d<second)second=d
    }
  }
  out.lip=lip
  return Math.sqrt(second)-Math.sqrt(first)
}

// Tangent distance and height in metres. All three render paths use
// this field, including the derivatives and cavity in the bark atlas.
export function grain(f,x,y,c){
  const a=noise(5*x,2*y),b=noise(19*x,7*y),fine=noise(95*x,46*y)
  const u=x+.048*(a-.5)+.019*(b-.5)+.004*(fine-.5)
  const v=y+.055*b+.018*fine
  let d=0,k=.94+.2*a+.29*(fine-.5)
  switch(f.skin){
    case 'smooth': {
      const row=Math.floor(y/.82),dx=(x-.86*Math.floor(x/.86)-.43)*5
      const dy=(y/.82-row-.27-.45*hash(row,Math.floor(x/.86)))*12
      const eye=Math.hypot(dx,dy+.6*Math.abs(dx))
      const fold=Math.exp(-((eye-1)**2)*14)
      d=.005*a+.007*fold-.006*clamp(1-eye)
      k*=1-.38*fold-.29*clamp(1-eye)
      break
    }
    case 'diamonds': {
      const crack=clamp((1.6-y)*.9)*clamp(1-4*plates(u*13,v*3,c)+.27*b)
      const band=noise(9*x,45*y+1.3*a)
      const mark=clamp((band-.68)*8)
      k*=1-.97*Math.max(mark,crack)
      d=.005*band-.013*crack-.003*mark
      break
    }
    case 'plates': {
      // Exfoliation follows irregular islands. Resolve the peeled edge
      // in texture space so interpolation cannot blend adjacent ages.
      const plate=noise(4*u+.38*b,4*v+.31*a)+.24*(noise(13*u,14*v)-.5)+.1*fine
      const rim=clamp(1-26*Math.min(Math.abs(plate-.43),Math.abs(plate-.68)))
      k*=1-.32*rim
      c.set(plate<.43?0x79745b:plate<.68?0xb7aa86:0xe1dabd)
      d=(plate<.43?.006:plate<.68?.003:0)+.0016*rim
      break
    }
    case 'scales': {
      const edge=plates(13*u,8*v,c)
      const seam=clamp(1-6*edge)
      d=.015*(c.lip+.34*b-.67*seam)
      k*=1+.34*c.lip-.66*seam
      break
    }
    default: {
      const old=clamp((f.age-32)/108),oak=f.relief>.02
      const edge=plates(u*(oak?9:12),v*(oak?3.9:1.75),c)
      const lip=c.lip
      const split=plates(24*u+v,5*v,c)
      const growth=clamp(1.7*a+.62*old-.54)
      const seam=clamp(1-edge*2.7)
      const fork=clamp(1-split*6)*growth
      const check=clamp(1-16*Math.abs(noise(21*u,72*v)-.47))*clamp(3*b-1.05)
      const groove=Math.max(seam*(.72+.28*seam),.54*fork)
      const depth=Math.min(.05,(f.relief??.016)*(1.05+old*.92)+(oak?0:.007))
      d=depth*(.18+.28*lip+.13*b-.91*groove-.045*check)
      k*=(1.22-1.05*groove)*(1-.42*check)*(.79+.33*b+.2*lip)
    }
  }
  c.multiplyScalar(k*(.88+.22*noise(38*u,y)))
  return d+.001*fine
}

// Millimetre-scale fibres and short checks below the mesh sampling
// interval. The corresponding Cycles material uses stretched noise.
export function barkFibre(x,y){
  const a=noise(91*x,22*y),b=noise(175*x,52*y),c=noise(374*x,262*y)
  const cut=noise(27*x,76*y+.44*b+.16*c)
  const check=clamp(1-10*Math.abs(cut-.47))*clamp(2*a-.22)
  return .49*a+.31*b+.2*c-.29*check
}

// Stitch loops of unequal resolution by walking both perimeters once.
function bridge(a,b,faces,skip){
  let i=0,j=0
  while(i<a.length||j<b.length){
    const l=a[i%a.length],r=b[j%b.length]
    if(i===j&&a.length===b.length&&skip?.has(i)){i++;j++;continue}
    if((i+1)*b.length<=(j+1)*a.length)faces.push(l,a[++i%a.length],r)
    else faces.push(l,b[++j%b.length],r)
  }
}

// A side shoot takes over a sector of the parent wall. Its first loop
// is the boundary of the opening, including the two saddle edges.
export function treeSkin(nodes,f,level=-1,detail=2,limit){
  const offline=level<0,mid=level===1
  const points=[],faces=[],radii=[],children=nodes.map(()=>[])
  const keep=limit??(mid?205:offline?Infinity:1150)
  const order=nodes.map((_,i)=>i).sort((a,b)=>nodes[b].radius-nodes[a].radius)
  const active=new Set(order.slice(0,keep))
  for(let i=1;i<nodes.length;i++){
    const n=nodes[i]
    if(active.has(i)||n.root||n.rootBranch||i<8)children[n.parent].push(i)
  }
  for(const list of children)list.sort((a,b)=>nodes[b].radius-nodes[a].radius)
  const add=(p,r)=>{radii.push(r);return points.push(p)-1}
  const terminals=new Map(),grown=!offline&&(f.mantle||f.seedBalls)?new Set():null
  function cap(ring,p,r,reverse){
    const k=add(p,r)
    if(!reverse)terminals.set(k,p.clone())
    if(reverse)ring=ring.slice().reverse()
    ring.forEach((v,i)=>faces.push(v,ring[(i+1)%ring.length],k))
  }
  function grow(i,prev,axis){
    grown?.add(i)
    const node=nodes[i],kids=children[i],main=kids[0],others=kids.slice(1)
    const dir=main===undefined?node.dir:node.dir.clone().add(nodes[main].dir).normalize()
    const x=axis.clone().addScaledVector(dir,-axis.dot(dir))
    if(x.lengthSq()<.001)x.set(0,0,1).cross(dir)
    x.normalize()
    const z=dir.clone().cross(x)
    const count=Math.max(others.length*6,mid?(node.radius>.15?7:3):node.radius>.15?16:node.radius>.055?8:offline?6:3)
    const r=node.radius
    function ring(p,radius){
      return Array.from({length:count},(_,j)=>{
        const a=tau*j/count
        return add(p.clone().addScaledVector(x,radius*Math.cos(a)).addScaledVector(z,radius*Math.sin(a)),radius)
      })
    }
    if(!prev){
      prev=ring(node.p,r*1.52)
      cap(prev,node.p.clone().addScaledVector(dir,-.08),r,true)
      return grow(main,prev,x)
    }
    const a=nodes[node.parent]?.p??node.p,span=node.p.distanceTo(a)
    const apertures=[],skip=new Set()
    const reach=others.length?Math.min(span*.42,i===1?r:Math.max(.018,nodes[others[0]].radius*1.26)):0
    if(others.length){
      const base=ring(node.p.clone().addScaledVector(node.dir,-reach),r*(i===1?1.34:1.01))
      bridge(prev,base,faces)
      prev=base
    }
    const nextRadius=main===undefined?r*.47:nodes[main].radius
    const end=ring(node.p.clone().addScaledVector(dir,Math.min(reach*.62,nextRadius)),others.length?nextRadius*1.015:main===undefined?r*.47:r)
    for(const k of others){
      const branch=nodes[k],d=branch.dir
      const w=Math.min(Math.max(1,Math.floor(count/(others.length*2))-1),Math.max(1,Math.round(count*branch.radius/(r*Math.PI))))
      const target=Math.atan2(d.dot(z),d.dot(x))*count/tau
      let start=0,best=Infinity,length=w
      for(let width=w;width>=1&&best===Infinity;width--)for(let j=0;j<count;j++){
        let free=true
        for(let l=-1;l<=width;l++)if(skip.has((j+l+count)%count))free=false
        const score=1-Math.cos((j+width*.5-target)*tau/count)
        if(free&&score<best){best=score;start=j;length=width}
      }
      const hole=[]
      for(let l=0;l<=length;l++){
        hole.push(prev[(start+l)%count])
        if(l<length)skip.add((start+l)%count)
      }
      for(let l=length;l>=0;l--)hole.push(end[(start+l)%count])
      apertures.push([k,hole])
    }
    bridge(prev,end,faces,skip)
    if(main===undefined)cap(end,node.p.clone().addScaledVector(dir,r*.38),r,false)
    else grow(main,end,x)
    for(const [k,hole] of apertures){
      const b=nodes[k],push=Math.min(node.p.distanceTo(b.p)*.54,r*.88+b.radius*.52)
      const centre=node.p.clone().addScaledVector(b.dir,push)
      const u=points[hole[0]].clone().sub(centre)
      u.addScaledVector(b.dir,-u.dot(b.dir)).normalize()
      // The first root ring can be closer than the flared wall.
      // Continue directly from the opening to avoid a folded collar.
      if(i===1&&b.root){
        grow(k,hole,u)
        continue
      }
      const v=b.dir.clone().cross(u)
      const collar=hole.map((_,j)=>{
        const t=tau*j/hole.length,s=b.radius*(1.025+.035*Math.sin(t))
        return add(centre.clone().addScaledVector(u,s*Math.cos(t)).addScaledVector(v,s*Math.sin(t)),s)
      })
      bridge(hole,collar,faces)
      grow(k,collar,u)
    }
  }
  grow(0,null,new V(1,0,0))
  // Thick, old limbs need more ring vertices. Reserve space for
  // foliage by reducing whole terminal subtrees before subdivision.
  const budget=mid?3900:36000
  if(!offline&&faces.length>3*budget&&keep>8){
    const smaller=Math.max(8,Math.floor(keep*budget*3/faces.length*.94))
    return treeSkin(nodes,f,level,detail,smaller)
  }
  // Relax the cage before displacing it. Refine both sides of each
  // selected edge, including the transition to unrefined outer limbs.
  function relax(weight){
    const sum=points.map(()=>new V()),degree=new Uint32Array(points.length)
    for(let i=0;i<faces.length;i+=3)for(let j=0;j<3;j++){
      const a=faces[i+j],b=faces[i+(j+1)%3]
      sum[a].add(points[b]);degree[a]++
    }
    points.forEach((p,i)=>p.lerp(sum[i].multiplyScalar(1/degree[i]),weight*clamp(radii[i]*24)))
  }
  relax(.42);relax(.23);relax(-.27)
  const passes=offline?6:mid?0:detail+2
  for(let pass=0;pass<passes;pass++){
    const cache=new Map(),old=faces.splice(0),N=points.length
    function split(a,b){
      const key=Math.min(a,b)*N+Math.max(a,b)
      if(cache.has(key))return cache.get(key)
      const thick=Math.min(radii[a],radii[b])
      const y=Math.max(points[a].y,points[b].y),low=y<f.height*.31
      let limit=low ? .16 : .36
      if(!mid&&y<3.6&&thick>.15)limit=.049
      if(offline){
        limit=thick>.075 ? .165 : .46
        if(low&&thick>.15)limit=.033
        if(low&&y<2.05)limit=.012
      }
      if((!offline&&pass>=detail&&y>3.6)||(!low&&pass>0)||thick<(offline?.05:.13)||points[a].distanceToSquared(points[b])<limit*limit)return -1
      const m=add(points[a].clone().lerp(points[b],.5),(radii[a]+radii[b])*.5)
      cache.set(key,m)
      return m
    }
    for(let i=0;i<old.length;i+=3){
      const a=old[i],b=old[i+1],c=old[i+2],x=split(a,b),y=split(b,c),z=split(c,a)
      if(x>=0&&y>=0&&z>=0)faces.push(a,x,z,x,b,y,z,y,c,x,y,z)
      else if(x<0&&y<0&&z<0)faces.push(a,b,c)
      else {
        const one=(a,b,c,x)=>faces.push(a,x,c,x,b,c)
        const two=(a,b,c,x,y)=>faces.push(a,x,c,x,b,y,x,y,c)
        if(x>=0&&y>=0)two(a,b,c,x,y)
        else if(y>=0&&z>=0)two(b,c,a,y,z)
        else if(z>=0&&x>=0)two(c,a,b,z,x)
        else if(x>=0)one(a,b,c,x)
        else if(y>=0)one(b,c,a,y)
        else one(c,a,b,z)
      }
    }
    // A flat export has 27 numbers per face. Preserve room for the
    // sprays under the single-string limit of common JS engines. Roll
    // back a complete refinement pass so both sides of each edge agree.
    if(faces.length>3*(offline?875000:36000)){
      points.length=radii.length=N
      faces.length=0
      for(const index of old)faces.push(index)
      break
    }
    relax(.36);relax(-.18)
  }
  // Relaxation can otherwise pull the terminal cap away from the
  // instance pivot. Keep a little overlap with the woody axis.
  for(const [i,p] of terminals)points[i].copy(p)
  const foot=nodes[1].p,R=f.height*f.girth
  for(const p of points){
    if(p.y>1.2)continue
    const dx=p.x-foot.x,dz=p.z-foot.z,r=Math.hypot(dx,dz)
    if(r<.5*R||r>2.2*R)continue
    let rib=0
    for(const {a,shoulder} of f.buttresses){
      const align=(dx*Math.cos(a)+dz*Math.sin(a))/r
      rib+=clamp(1-p.y/shoulder)**1.4*clamp(1-(1-align)*9)**2
    }
    const swell=.44*R*clamp(2.2-r/R)*rib/r
    p.x+=swell*dx;p.z+=swell*dz
  }
  const normals=points.map(()=>new V()),ab=new V(),ac=new V()
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    ab.subVectors(points[b],points[a]).cross(ac.subVectors(points[c],points[a])).normalize()
    normals[a].add(ab);normals[b].add(ab);normals[c].add(ab)
  }
  const colors=[],scratch=new Color(),coords=[],direction=[],displacement=new Float32Array(points.length)
  for(let i=0;i<points.length;i++){
    const p=points[i],n=normals[i].normalize(),y=p.y
    const dx=p.x-foot.x,dz=p.z-foot.z
    const radial=Math.hypot(dx,dz)
    const u=Math.atan2(dz,dx)*R
    const v=y-Math.max(0,radial-R)*clamp(1.3-y)
    const c=new Color(f.bark),d=grain(f,u,v,c),strength=clamp(radii[i]*6)
    if(!offline){
      coords.push([u,v])
      if(f.skin==='plates')c.setScalar(.78)
    }
    displacement[i]=d*strength
    if(offline)direction.push(n.clone())
    const shade=clamp(-n.x*.75+.55*noise(u*6,y*6)-Math.max(0,y)*.22)
    c.lerp(new Color(0x455524),shade*f.moss*clamp(1.48-1.1*noise(12*u,v*8)))
    c.lerp(new Color(0xa6a477),shade*f.moss*clamp(7*(noise(24*u,27*v)-.73)))
    colors.push(c)
    const du=(grain(f,u+.008,v,scratch)-grain(f,u-.008,v,scratch))*32*strength
    const dv=(grain(f,u,v+.008,scratch)-grain(f,u,v-.008,scratch))*32*strength
    n.addScaledVector(ab.set(-n.z,0,n.x),-du);n.y-=dv;n.normalize()
  }
  // Filter the height signal before moving the vertices. A single
  // undersampled fissure must not pull a point through its neighbours.
  const sum=new Float32Array(points.length),weight=new Float32Array(points.length)
  for(let i=0;i<faces.length;i++){
    const a=faces[i],b=faces[i%3===2?i-2:i+1]
    const w=1/(.00008+points[a].distanceToSquared(points[b]))
    sum[a]+=w*displacement[b];weight[a]+=w
  }
  for(let i=0;i<points.length;i++){
    const filtered=.45*displacement[i]+.55*sum[i]/weight[i]
    if(offline)points[i].addScaledVector(direction[i],filtered)
    else coords[i].push(filtered)
  }
  return {points,normals,colors,faces,coords,grown}
}
