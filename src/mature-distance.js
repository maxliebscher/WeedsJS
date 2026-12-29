import {Vector3, Color, Euler, Matrix4, Float32BufferAttribute} from 'three'
import {build, limbs, stream} from './branching.js'
import {frames} from './mature.js'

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
  const r=stream(91),white=new Color(),brown=new Color(woodForm.bark)
  spot(1000,998,1,18,white)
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
  // Several sprays share a volume at middle distance.
  for(let i=0;i<2;i++)for(let j=0;j<740;j++){
    const a=r()*6.28,d=Math.sqrt(r())*r.range(60,106)
    if(tree.leafCount)spot(888+d*Math.sin(a),624+i*244+d*Math.cos(a),r(),r.range(2,5),white.setScalar(r.range(.48,1)))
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
  for(const [id,x,y,z,yaw,pitch,R,G,B] of tree.instances){
    const t=tree.twigs[id]
    mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
    col.setRGB(R,G,B).multiplyScalar(.84)
    for(const k of t.blades)both(p.fromArray(t.position,3*k).applyMatrix4(mat),Math.max(.68,woodForm.leaf[1]*.39*s),col)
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
      const keep=level?Math.floor(4100/6):nodes.length
      // Parents precede children. Keep load-bearing branches first.
      const threshold=nodes.map(n=>n.radius).sort((a,b)=>b-a)[keep]??0
      const wood=limbs(nodes,{...woodForm,sides:a=>a.radius<=threshold?0:level?3:a.radius>.2?44:a.radius>.065?7:3})
      const {position,normal,color}=wood.attributes
      for(let i=0;i<position.count;i++){
        index.push(vertex(p.fromBufferAttribute(position,i),n.fromBufferAttribute(normal,i),c.fromBufferAttribute(color,i),1000,998,0))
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
    }else if(!level||tree.leafCount){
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
