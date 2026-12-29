import {Vector3, Color, Euler, Matrix4, Float32BufferAttribute} from 'three'
import {build, limbs} from './branching.js'
import {frames,subdivideStem} from './mature.js'

// One square per prototype. Top row holds the two orthographic views,
// bottom rows hold eight twig projections and two denser cushions.
export const tile=1024
const V=Vector3
function bake(tree,frame,pixels,stride,ox,oy){
  const {nodes,woodForm}=frame, size=tree.height*1.24
  const depth=new Float32Array(tile*tile).fill(-Infinity)
  function spot(x,y,z,r,c){
    for(let j=Math.round(y-r);j<=y+r;j++)for(let i=Math.round(x-r);i<=x+r;i++){
      if(i<0||j<0||i>=tile||j>=tile||(i-x)**2+(j-y)**2>r*r)continue
      const k=j*tile+i
      if(depth[k]>z)continue
      depth[k]=z
      const o=((oy+j)*stride+ox+i)*4
      pixels[o]=Math.min(255,c.r*255);pixels[o+1]=Math.min(255,c.g*255)
      pixels[o+2]=Math.min(255,c.b*255);pixels[o+3]=255
    }
  }
  const white=new Color(),brown=new Color(woodForm.bark)
  spot(1000,998,1,18,white)
  // Reserve a strip for fine bark grain between the geometric ridges.
  const furrow=woodForm.skin==='furrows'
  for(let y=900;y<1024;y++)for(let x=0;x<768;x++){
    const u=x+.9*Math.sin(x*.16+y*.14)+2*Math.sin(y*.07+x*.26)
    const noise=Math.sin(87*x+24*y)*342.15%1
    const seam=Math.sin(u*.39)+.63*Math.sin(u*1.52+y*.18)+noise*.38
    const value=Math.min(255,215+noise*31+(furrow?58:14)*seam)
    const j=4*((oy+y)*stride+ox+x)
    pixels[j]=pixels[j+1]=pixels[j+2]=value;pixels[j+3]=255
  }
  for(const [i,t] of tree.twigs.entries()){
    const X=i%4*192+96,Y=512+Math.floor(i/4)*192+20
    const a=new V(),b=new V(),c=new V(),tint=new Color()
    // Sample the projected blade triangles at subpixel spacing.
    for(let j=0;j<t.index.length;j+=3){
      a.fromArray(t.position,t.index[j]*3)
      b.fromArray(t.position,t.index[j+1]*3)
      c.fromArray(t.position,t.index[j+2]*3)
      const n=Math.ceil(Math.max(a.distanceTo(b),a.distanceTo(c))*160)
      tint.fromArray(t.color,t.index[j]*3)
      for(let u=0;u<=n;u++)for(let v=0;v<=n-u;v++){
        const s=u/n,q=v/n,w=1-s-q
        spot(X+134*(a.x*w+b.x*s+c.x*q),Y+134*(a.y*w+b.y*s+c.y*q),a.z*w+b.z*s+c.z*q,.92,tint)
      }
    }
  }
  const mat=new Matrix4(),p=new V(),col=new Color(),s=508/size
  function both(p,r,c){
    spot(256+p.x*s,2+p.y*s,p.z,r,c)
    spot(768+p.z*s,2+p.y*s,-p.x,r,c)
  }
  for(const node of nodes){
    if(node.parent<0)continue
    const a=nodes[node.parent],n=Math.ceil(a.p.distanceTo(node.p)*s)
    for(let i=0;i<=n;i++)both(p.lerpVectors(a.p,node.p,i/n),Math.max(.66,node.radius*s),brown)
  }
  let shoot=0
  for(const [id,x,y,z,yaw,pitch,R,G,B] of tree.instances){
    const t=tree.twigs[id]
    mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
    col.setRGB(R,G,B).multiplyScalar(.84)
    const cushion=shoot++%frame.tips.length
    for(const k of t.blades){
      p.fromArray(t.position,3*k).applyMatrix4(mat)
      both(p,Math.max(.68,woodForm.leaf[1]*.39*s),col)
      // Project two actual clusters, preserving their gaps between shoots.
      if(cushion<2){
        white.fromArray(t.color,3*k)
        spot(888+(p.x-x)*95,624+cushion*244+(p.y-y)*95,p.z-z,woodForm.leaf[1]*42,white)
      }
    }
  }
  return size
}

export function matureLevels(tree,pixels,stride,ox,oy){
  const frame=frames.get(tree)
  if(!frame)throw new TypeError('Use a live growMatureTree result')
  const {nodes,woodForm,tips}=frame, size=bake(tree,frame,pixels,stride,ox,oy)
  return [0,1,2].map(level=>{
    const pos=[],nor=[],uv=[],col=[],index=[],loose=[]
    const vertex=(p,n,c,u,v,w)=>{
      pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b)
      uv.push((ox+u)/stride,(oy+v)/stride);loose.push(w)
      return loose.length-1
    }
    const p=new V(),n=new V(),c=new Color(),mat=new Matrix4()
    if(level<2){
      const branches=level?nodes:subdivideStem(nodes,6)
      const keep=level?Math.floor(4100/6):branches.length
      // Parents precede children. Keep load-bearing branches first.
      const threshold=branches.map(n=>n.radius).sort((a,b)=>b-a)[keep]??0
      const wood=limbs(branches,{...woodForm,sides:a=>a.radius<=threshold?0:level?3:a.radius>.2&&a.p.y<tree.height*.2?86:a.radius>.065?7:3})
      const {position,normal,color,uv:coord}=wood.attributes
      for(let i=0;i<Math.min(position.count,level?12300:78000);i++){
        const j=i%3===0?i:i%3===1?i+1:i-1
        index.push(vertex(p.fromBufferAttribute(position,j),n.fromBufferAttribute(normal,j),c.fromBufferAttribute(color,j).multiplyScalar(1.19),8+750*coord.getX(j),907+108*Math.abs(coord.getY(j)%2-1),0))
      }
    }
    // Keep an explicit curved blade and the supporting axis on the first
    // spray of each cushion. The rest of the shoot uses the projected mesh.
    if(!tree.leafCount&&level<2){
      // A subpixel bare twig baked into a cutout swells to a broad stripe.
      // Keep its physical width and sample complete five-axis sprays.
      c.set(woodForm.bark)
      const count=Math.min(tree.instances.length,Math.floor(((level?8000:60000)-index.length/3)/10))
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch]=tree.instances[i]
        mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        const twig=tree.twigs[id]
        for(let j=0;j<5;j++){
          const base=loose.length
          for(const k of [0,1,2,3]){
            p.fromArray(twig.position,3*(6*j+k)).applyMatrix4(mat)
            n.set(p.x-x,.4+p.y-y,p.z-z).normalize()
            vertex(p,n,c,1000,998,0)
          }
          index.push(base,base+1,base+2,base+2,base+1,base+3)
        }
      }
    }else if(!level){
      for(let i=0;i<tips.length&&index.length<179900;i++){
        const [id,x,y,z,yaw,pitch,R,G,B]=tree.instances[i],t=tree.twigs[id]
        mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        const emit=(key,w)=>{
          p.fromArray(t.position,3*key).applyMatrix4(mat)
          n.set(p.x-x,.4+p.y-y,p.z-z).normalize()
          return vertex(p,n,c,1000,998,w)
        }
        c.set(woodForm.bark)
        for(let j=0;j<36;j++)index.push(emit(t.index[j],0))
        c.setRGB(R,G,B)
        const rows=woodForm.outline.length,mid=Math.floor(rows/2)
        for(const key of t.blades.slice(0,4)){
          const a=emit(key-mid*3,0),b=emit(key+1,1),d=emit(key+2,1)
          const e=emit(key+(rows-1-mid)*3,1),m=emit(key,.5)
          index.push(a,b,m,b,e,m,e,d,m,d,a,m)
        }
      }
    }
    function sheet(x,y,z,w,h,u,v,du,dv,fold){
      const steps=fold?2:1,base=loose.length
      for(let i=0;i<=steps;i++)for(let j=0;j<=1;j++){
        const t=i/steps
        p.set((t-.5)*w,(j-(level===2?0:level?.5:.104))*h,fold&&i===1?.105:0).applyMatrix4(mat)
        n.set(p.x-x,.46+p.y-y,p.z-z).normalize()
        if(level===2)n.set(0,.84,.54)
        vertex(p,n,c,u+du*t,v+dv*j,level===2?0:j)
      }
      for(let i=0;i<steps;i++){
        const k=base+i*2
        index.push(k,k+2,k+1,k+1,k+2,k+3)
      }
    }
    if(level===2){
      for(let i=0;i<2;i++){
        mat.makeRotationY(-i*Math.PI/2)
        sheet(0,0,0,size,size,2+i*512,2,508,508,false)
      }
    }else if(tree.leafCount){
      const limit=Math.floor(((level?8000:60000)-index.length/3)/(level?4:6))
      const count=Math.min(limit,level?tips.length:tree.instances.length)
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch,R,G,B]=tree.instances[i]
        c.setRGB(R,G,B).multiplyScalar(1.13)
        mat.makeRotationFromEuler(new Euler(level?0:pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        for(let j=0;j<2;j++){
          if(level)sheet(x,y,z,1.98,1.98,778,514+(i%2)*244,220,220,false)
          else sheet(x,y,z,1.43,1.43,id%4*192,512+Math.floor(id/4)*192,192,192,!j)
          mat.multiply(new Matrix4().makeRotationY(Math.PI/2))
        }
      }
    }
    const g=build(pos,nor,uv,col)
    g.setIndex(index);g.setAttribute('loose',new Float32BufferAttribute(loose,1))
    return g
  })
}
