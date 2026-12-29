import {Vector3, Color, Euler, Matrix4, Float32BufferAttribute} from 'three'
import {build,stream} from './branching.js'
import {grain,treeSkin} from './tree-skin.js'
import {frames} from './mature.js'

// One square per prototype. Top row holds the two orthographic views,
// bottom rows hold eight twig projections and two denser cushions.
export const tile=1024
const V=Vector3
// Shared radial occlusion for twig meshes, projected groups and elevations.
function exposure(x,y,z,height,spread){
  const r=Math.hypot(x/spread,z/spread,(y-height*.56)*2.3)/height
  return .34+.74*Math.min(1,r)
}

function bake(tree,frame,pixels,stride,ox,oy){
  const {nodes,woodForm}=frame, size=tree.height*1.24
  const depth=new Float32Array(tile*tile).fill(-Infinity)
  function spot(x,y,z,r,c,opacity=1){
    for(let j=Math.round(y-r);j<=y+r;j++)for(let i=Math.round(x-r);i<=x+r;i++){
      if(i<0||j<0||i>=tile||j>=tile||(i-x)**2+(j-y)**2>r*r)continue
      const k=j*tile+i
      if(depth[k]>z)continue
      depth[k]=z
      const o=((oy+j)*stride+ox+i)*4
      pixels[o]=Math.min(255,c.r*255);pixels[o+1]=Math.min(255,c.g*255)
      pixels[o+2]=Math.min(255,c.b*255);pixels[o+3]=Math.round(opacity*255)
    }
  }
  const white=new Color(),brown=new Color(woodForm.bark)
  spot(1000,998,1,18,white)
  // Reserve a strip for fine bark grain between the geometric ridges.
  const sample=new Color(),jitter=stream(87)
  for(let y=900;y<1024;y++)for(let x=0;x<768;x++){
    const u=((x-8)/750-.5)*woodForm.girth*tree.height*2*Math.PI,v=(y-907)/48
    const relief=grain(woodForm,u,v,sample.set(0xffffff))
    const noise=jitter()-.5
    const value=Math.max(42,Math.min(255,177+noise*26+sample.g*37+relief*7100))
    const j=4*((oy+y)*stride+ox+x)
    pixels[j]=pixels[j+1]=pixels[j+2]=value;pixels[j+3]=255
  }
  // Paint individual blade outlines at projected shoot positions. A
  // minimum projected width keeps an edge-on blade from becoming a line.
  for(const [i,t] of tree.twigs.entries()){
    const X=i%4*192+96,Y=512+Math.floor(i/4)*192+20
    const a=new V(),b=new V(),c=new V(),tint=new Color()
    const {outline,leaf}=woodForm,mid=Math.floor(outline.length/2)
    for(const k of t.blades){
      a.fromArray(t.position,3*(k-mid*3))
      b.fromArray(t.position,3*(k+3*(outline.length-1-mid)))
      c.fromArray(t.position,3*k)
      const l=b.distanceTo(a)*135,w=l*leaf[2]*.49
      const angle=Math.atan2(b.y-a.y,b.x-a.x)
      const dx=Math.cos(angle),dy=Math.sin(angle)
      tint.fromArray(t.color,3*k)
      for(let j=0;j<=l;j+=.65){
        const q=j/l*(outline.length-1),m=Math.floor(q)
        const width=w*(outline[m]+((outline[m+1]??0)-outline[m])*(q-m))
        for(let h=-width;h<=width;h+=.72){
          const u=c.x*130+dx*(j-l*.5)-dy*h
          const v=c.y*123+dy*(j-l*.5)+dx*h
          if(Math.abs(u)<82&&v>-10&&v<159)spot(X+u,Y+v,c.z,.78,tint)
        }
      }
    }
  }
  const mat=new Matrix4(),p=new V(),col=new Color(),s=508/size
  function both(p,r,c,opacity){
    if(p.y<0||p.y>size*.98||Math.abs(p.x)>size*.49||Math.abs(p.z)>size*.49)return
    spot(256+p.x*s,2+p.y*s,p.z,r,c,opacity)
    spot(768+p.z*s,2+p.y*s,-p.x,r,c,opacity)
  }
  for(const node of nodes){
    if(node.parent<0)continue
    const a=nodes[node.parent],n=Math.ceil(a.p.distanceTo(node.p)*s)
    const bark=node.radius<.055?new Color(0x5b4632):brown
    for(let i=0;i<=n;i++){
      const radius=node.radius+(Math.min(a.radius,node.radius*1.35)-node.radius)*(1-i/n)
      both(p.lerpVectors(a.p,node.p,i/n),Math.max(.49,radius*s),bark)
    }
  }
  // Scattered groups within a projection have their own light and air
  // gaps. Positions are relative to the bud, in metres in the sheet.
  const groups=[],random=stream(627)
  for(let i=0;i<2;i++){
    const patch=[]
    for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++){
      const x=j*.323+random.range(-.09,.09),y=k*.323+random.range(-.09,.09)
      if(Math.hypot(x,y)<.97)patch.push([x,y,random.range(.136,.194),random.range(.52,1.3)])
    }
    groups.push(patch)
  }
  const farTint=new Color(...(woodForm.farTint??[1,1,1]))
  let shoot=0
  for(const [id,x,y,z,yaw,pitch,R,G,B] of tree.instances){
    const t=tree.twigs[id]
    mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
    col.setRGB(R,G,B).multiply(farTint).multiplyScalar(.74*exposure(x,y,z,tree.height,woodForm.spread))
    const cushion=shoot++%frame.tips.length
    for(const k of t.blades){
      p.fromArray(t.position,3*k).applyMatrix4(mat)
      both(p,Math.max(.68,woodForm.leaf[1]*.34*s),col,woodForm.coverage)
      // Project two actual clusters, preserving their gaps between shoots.
      if(cushion<2){
        const dx=p.x-x,dy=p.y-y,scale=220/(woodForm.cluster??2.15)
        if(Math.max(Math.abs(dx),Math.abs(dy))*scale>100)continue
        for(const [gx,gy,r,light] of groups[cushion]){
          if((dx-gx)**2+(dy-gy)**2>r*r)continue
          white.fromArray(t.color,3*k).multiplyScalar(light)
          spot(888+dx*scale,624+cushion*244+dy*scale,p.z-z,Math.min(5,woodForm.leaf[1]*41),white)
          break
        }
      }
    }
  }
  // Shade recessed parts of each projected crown. A symmetric depth
  // difference makes adjacent protrusions lighter by the same amount.
  const steps=[5,14,32,5*tile,14*tile,32*tile]
  for(let y=2;y<510;y++)for(let x=2;x<1022;x++){
    const k=y*tile+x,d=depth[k]
    if(!Number.isFinite(d))continue
    let relief=0
    for(const step of steps)for(const other of [k-step,k+step]){
      if(!Number.isFinite(depth[other])||Math.floor(other/tile)>=512||
        Math.floor((other%tile)/512)!==Math.floor(x/512))continue
      relief+=Math.max(-1,Math.min(1,(d-depth[other])*1.8))
    }
    const offset=((oy+y)*stride+ox+x)*4
    const light=Math.max(.35,1.02+.075*relief)
    for(let i=0;i<3;i++)pixels[offset+i]=Math.min(255,Math.round(pixels[offset+i]*light))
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
    let barkCount=0
    if(level<2){
      const skin=treeSkin(nodes,woodForm,level)
      for(let j=0;j<skin.points.length;j++){
        const point=skin.points[j],u=Math.atan2(point.z,point.x)/Math.PI*.5+.5
        vertex(point,skin.normals[j],skin.colors[j].multiplyScalar(1.14),
          8+750*u,907+108*(1-Math.abs(Math.abs(point.y/2.25)%2-1)),0)
      }
      barkCount=skin.points.length
      for(const k of skin.faces)index.push(k)
    }

    if(!tree.leafCount&&level<2){
      // A subpixel bare twig baked into a cutout swells to a broad stripe.
      // Keep its physical width and sample complete five-axis sprays.
      c.set(woodForm.bark)
      const segments=tree.twigs[0].woodIndices/18
      const count=Math.min(tree.instances.length,Math.floor(((level?6000:60000)-index.length/3)/(2*segments)))
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch]=tree.instances[Math.floor(i*tree.instances.length/count)]
        mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        const twig=tree.twigs[id]
        for(let j=0;j<segments;j++){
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
      // Keep several fully modelled blades in the nearest cushions.
      for(let i=0;i<tips.length&&index.length<103000;i++){
        const [id,x,y,z,yaw,pitch,R,G,B]=tree.instances[i],t=tree.twigs[id]
        mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        const emit=(key,w)=>{
          p.fromArray(t.position,3*key).applyMatrix4(mat)
          n.set(p.x-x,.4+p.y-y,p.z-z).normalize()
          return vertex(p,n,c,1000,998,w)
        }
        c.setRGB(R,G,B).multiplyScalar(exposure(x,y,z,tree.height,woodForm.spread))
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
        n.set(x*.13+(p.x-x)*.59,.48+(y-tree.height*.51)*.095+(p.y-y)*.34,z*.13+(p.z-z)*.59).normalize()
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
      const middleTint=new Color(...(woodForm.middleTint??[1,1,1]))
      const span=woodForm.cluster??2.15
      const limit=Math.floor(((level?6000:60000)-index.length/3)/(level?2:6))
      const count=Math.min(limit,level?Math.floor(tips.length*(woodForm.layers??4)):tree.instances.length)
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch,R,G,B]=tree.instances[i%tree.instances.length]
        c.setRGB(R,G,B).multiplyScalar((level?1.06:1.04)*exposure(x,y,z,tree.height,woodForm.spread))
        if(level)c.multiply(middleTint)
        mat.makeRotationFromEuler(new Euler(level?1.08*Math.sin(i*2.39):pitch,level?yaw+i*2.4:yaw,0,'YXZ')).setPosition(x,y,z)
        for(let j=0;j<(level?1:2);j++){
          if(level)sheet(x,y,z,span,span,778,514+((i+Math.floor(i/tips.length))%2)*244,220,220,false)
          else sheet(x,y,z,1.34,1.39,id%4*192+6,518+Math.floor(id/4)*192,180,180,!j)
          mat.multiply(new Matrix4().makeRotationY(Math.PI/2))
          if(!level)mat.multiply(new Matrix4().makeRotationX(.48))
        }
      }
    }
    const g=build(pos,nor,uv,col)
    const rind=new Float32Array(loose.length)
    const style={furrows:woodForm.relief>.02?2:1,plates:3,scales:4,diamonds:5,smooth:6}
    rind.fill(style[woodForm.skin]??1,0,barkCount)
    g.setAttribute('rind',new Float32BufferAttribute(rind,1))
    g.setIndex(index);g.setAttribute('loose',new Float32BufferAttribute(loose,1))
    return g
  })
}

// Average opacity gives the probability of coverage under stochastic
// alpha testing. Average pigment only over the occupied subpixels.
export function coverageMips(data,width){
  const chain=[]
  while(true){
    chain.push({data,width,height:width})
    if(width===1)return chain
    const size=Math.floor(width/2),next=new Uint8Array(size*size*4)
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=(y*size+x)*4,j=(y*width+x)*8
      let r=0,g=0,b=0,a=0
      for(let k=0;k<4;k++){
        const s=j+4*((k&1)+(k>>1)*width),v=data[s+3]
        a+=v;r+=data[s]*v;g+=data[s+1]*v;b+=data[s+2]*v
      }
      if(a){
        next[i]=Math.round(r/a);next[i+1]=Math.round(g/a);next[i+2]=Math.round(b/a)
        next[i+3]=Math.round(a*.25)
      }
    }
    data=next;width=size
  }
}
