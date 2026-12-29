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

// Tangent distance and height are in metres. The same field supplies
// displacement, pigment and a shorter wavelength shading normal.
export function grain(f,x,y,c){
  const a=noise(6*x,3*y),b=noise(19*x,8*y),fine=noise(83*x,45*y)
  const u=x+.068*a+.022*b+.004*fine
  const split=Math.abs(noise(24*u,2.7*y)-.5)
  const fissure=1-clamp(split*9)
  let d=0,k=.83+.24*a+.22*(fine-.5)
  switch(f.skin){
    case 'smooth': {
      const scar=noise(9*x,80*y+3*a)
      k*=1-.56*clamp((scar-.73)*7)
      d=.003*a+.002*scar
      break
    }
    case 'diamonds': {
      const crack=clamp((1.7-y)*.68)*clamp((.36-split)*6)
      const mark=clamp((noise(13*x,118*y+2*b)-.72)*8)
      k*=1-.97*Math.max(mark,crack)
      d=.003*b-.012*crack-.002*mark
      break
    }
    case 'plates': {
      const plate=noise(5*u,6*y+.44*b)+.14*fine
      c.set(plate<.43?0x7d7961:plate<.68?0xb7aa86:0xd9cfaf)
      d=plate<.43?.009:plate<.68?.005:0
      break
    }
    case 'scales': {
      const seam=clamp(1-10*Math.abs(noise(11*u,9*y+a)+.09*fine-.54))
      d=.012*(a+.5*b-seam)
      k*=1-.57*seam
      break
    }
    default: {
      const broken=f.relief>.02
      const joints=broken?clamp(.95-11*Math.abs(noise(9*u,6*y)-.5)):0
      const groove=Math.max(fissure,joints)
      d=(f.relief??.016)*(.84*b+.37*a-groove)
      k*=1-.78*groove
    }
  }
  c.multiplyScalar(k*(.88+.22*noise(38*u,y)))
  return d+.0016*fine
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
export function treeSkin(nodes,f,level=-1,detail=2){
  const offline=level<0,mid=level===1
  const points=[],faces=[],radii=[],children=nodes.map(()=>[])
  const keep=mid?205:offline?Infinity:1150
  const order=nodes.map((_,i)=>i).sort((a,b)=>nodes[b].radius-nodes[a].radius)
  const active=new Set(order.slice(0,keep))
  for(let i=1;i<nodes.length;i++){
    const n=nodes[i]
    if(active.has(i)||n.root||i<8)children[n.parent].push(i)
  }
  for(const list of children)list.sort((a,b)=>nodes[b].radius-nodes[a].radius)
  const add=(p,r)=>{radii.push(r);return points.push(p)-1}
  function cap(ring,p,r,reverse){
    const k=add(p,r)
    if(reverse)ring=ring.slice().reverse()
    ring.forEach((v,i)=>faces.push(v,ring[(i+1)%ring.length],k))
  }
  function grow(i,prev,axis){
    const node=nodes[i],kids=children[i],main=kids[0],others=kids.slice(1)
    const dir=main===undefined?node.dir:node.dir.clone().add(nodes[main].dir).normalize()
    const x=axis.clone().addScaledVector(dir,-axis.dot(dir))
    if(x.lengthSq()<.001)x.set(0,0,1).cross(dir)
    x.normalize()
    const z=dir.clone().cross(x)
    const count=Math.max(others.length*6,mid?3:node.radius>.15?16:node.radius>.055?8:offline?5:3)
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
    const reach=others.length?Math.min(span*.63,r*1.2):0
    if(others.length){
      const base=ring(node.p.clone().addScaledVector(node.dir,-reach),r*(i===1?1.52:1.09))
      bridge(prev,base,faces)
      prev=base
    }
    const nextRadius=main===undefined?r*.47:nodes[main].radius
    const end=ring(node.p.clone().addScaledVector(dir,Math.min(reach*.74,nextRadius)),others.length?nextRadius*1.09:main===undefined?r*.47:r)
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
      const b=nodes[k],push=Math.min(node.p.distanceTo(b.p)*.78,r+b.radius*.85)
      const centre=node.p.clone().addScaledVector(b.dir,push)
      const u=points[hole[0]].clone().sub(centre)
      u.addScaledVector(b.dir,-u.dot(b.dir)).normalize()
      const v=b.dir.clone().cross(u)
      const collar=hole.map((_,j)=>{
        const t=tau*j/hole.length,s=b.radius*(1.17+.08*Math.sin(t))
        return add(centre.clone().addScaledVector(u,s*Math.cos(t)).addScaledVector(v,s*Math.sin(t)),s)
      })
      bridge(hole,collar,faces)
      grow(k,collar,u)
    }
  }
  grow(0,null,new V(1,0,0))
  // Relax the cage before displacing it. Refine both sides of each
  // selected edge, including the transition to unrefined outer limbs.
  function relax(weight){
    const sum=points.map(()=>new V()),degree=new Uint32Array(points.length)
    for(let i=0;i<faces.length;i+=3)for(let j=0;j<3;j++){
      const a=faces[i+j],b=faces[i+(j+1)%3]
      sum[a].add(points[b]);degree[a]++
    }
    points.forEach((p,i)=>p.lerp(sum[i].multiplyScalar(1/degree[i]),weight))
  }
  relax(.29);relax(-.19)
  const passes=offline?5:mid?0:detail
  for(let pass=0;pass<passes;pass++){
    const cache=new Map(),old=faces.splice(0),N=points.length
    function split(a,b){
      const key=Math.min(a,b)*N+Math.max(a,b)
      if(cache.has(key))return cache.get(key)
      const thick=Math.min(radii[a],radii[b])
      const y=Math.max(points[a].y,points[b].y),low=y<f.height*.31
      let limit=low ? .16 : .36
      if(offline){
        limit=thick>.075 ? .165 : .46
        if(low&&thick>.15)limit=.033
        if(low&&y<2.05)limit=.018
      }
      if((!low&&pass>0)||thick<(offline?.05:.13)||points[a].distanceToSquared(points[b])<limit*limit)return -1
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
    relax(.36);relax(-.18)
  }
  // Reduce the whole cage for very old trees. Cutting a triangle buffer
  // at the budget boundary would leave a hole through the stem.
  if(level===0&&detail&&faces.length>3*36000)return treeSkin(nodes,f,level,detail-1)
  const normals=points.map(()=>new V()),ab=new V(),ac=new V()
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    ab.subVectors(points[b],points[a]).cross(ac.subVectors(points[c],points[a])).normalize()
    normals[a].add(ab);normals[b].add(ab);normals[c].add(ab)
  }
  const colors=[],scratch=new Color()
  for(let i=0;i<points.length;i++){
    const p=points[i],n=normals[i].normalize(),y=p.y
    const u=Math.atan2(p.z,p.x)*f.girth*f.height
    const c=new Color(f.bark),d=grain(f,u,y,c),strength=clamp(radii[i]*6)
    p.addScaledVector(n,d*strength)
    const shade=clamp(-n.x*.75+.55*noise(u*6,y*6)-Math.max(0,y)*.22)
    c.lerp(new Color(0x465924),shade*f.moss)
    colors.push(c)
    const du=(grain(f,u+.004,y,scratch)-d)*85*strength
    const dv=(grain(f,u,y+.004,scratch)-d)*85*strength
    n.addScaledVector(ab.set(-n.z,0,n.x),-du);n.y-=dv;n.normalize()
  }
  return {points,normals,colors,faces}
}
