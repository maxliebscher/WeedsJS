import {Vector3, Color, Euler, Matrix4, Float32BufferAttribute} from 'three'
import {build,stream} from './branching.js'
import {grain,treeSkin,barkFibre} from './tree-skin.js'
import {projector} from './tree-projection.js'
import {frames} from './mature.js'

// One square per prototype. Top rows hold bark colour,
// bottom rows hold eight twig projections and two denser cushions.
export const tile=1024
const V=Vector3
// The instance tint contains both lobes. Exclude the portion of the
// transmitted light lost inside a cluster at ordinary viewing angles.
const diffuseShare=new Color(.76,.7,.98)
// Shared radial occlusion for twig meshes, projected groups and elevations.
function canopyLight(tree,form){
  const width=tree.height*form.spread
  const shade=new Float32Array(tree.instances.length)
  // Integrate the projected leaf area above each bud. A soft 1.5 m
  // footprint lets isolated, low shoots still receive skylight.
  const columns=new Map()
  const order=tree.instances.map((_,i)=>i).sort((a,b)=>tree.instances[b][2]-tree.instances[a][2])
  const area=form.leaf[1]**2*form.leaf[2]*32*(form.fingers??1)
  for(const i of order){
    const [,x,y,z]=tree.instances[i]
    const key=Math.floor(x*1.35)*65536+Math.floor(z*1.35)
    let cover=0
    for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++){
      cover+=(columns.get(key+j*65536+k)??0)/(1+2*(j*j+k*k))
    }
    const r=Math.hypot(x/width,z/width,(y/tree.height-.56)*2.3)
    const sky=.59+.51*Math.exp(-cover*.24)
    shade[i]=(.27+1.01*Math.min(1,r*r))*sky
    columns.set(key,(columns.get(key)??0)+area)
  }
  return shade
}

function bake(tree,frame,pixels,stride,ox,oy,maps,light){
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
  // Tangent slope XY, normalized height and cavity. Bake signed
  // differences in metres before filtering the finished texture.
  const sample=new Color(),jitter=stream(87),heights=new Float32Array(1024*512)
  const circumference=woodForm.girth*tree.height*2*Math.PI
  for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
    const u=((x-8)/1008-.5)*circumference,v=(y-8)/160
    const h=grain(woodForm,u,v,sample.set(0xffffff))
    heights[y*1024+x]=h
    const j=4*((oy+y)*stride+ox+x)
    const value=Math.min(255,Math.max(30,183*(.17+.83*sample.g)+32*(jitter()-.5)))
    pixels[j]=pixels[j+1]=pixels[j+2]=value;pixels[j+3]=255
  }
  const relief=maps.relief
  for(let y=1;y<511;y++)for(let x=1;x<1023;x++){
    const k=y*1024+x,j=4*((oy+y)*stride+ox+x)
    const dx=(heights[k-1]-heights[k+1])*504/circumference
    const dy=(heights[k-1024]-heights[k+1024])*80
    const inv=125/Math.hypot(dx,dy,1)
    relief[j]=128+dx*inv;relief[j+1]=128+dy*inv
    relief[j+2]=Math.min(255,Math.max(0,128+heights[k]*2500))
    relief[j+3]=Math.min(255,Math.max(65,235+heights[k]*5300))
  }
  // A small mirrored swatch supplies millimetre detail as the large
  // plates approach their texel limit. It shares the main colour atlas.
  for(let y=900;y<1024;y++)for(let x=0;x<768;x++){
    const j=4*((oy+y)*stride+ox+x)
    const u=x*.001,v=y*.001
    const h=barkFibre(u,v)
    const value=Math.min(255,Math.max(14,206+25*(jitter()-.5)+192*(h-.5)))
    pixels[j]=pixels[j+1]=pixels[j+2]=value;pixels[j+3]=255
    relief[j]=128+120*(h-barkFibre(u+.001,v))
    relief[j+1]=128+120*(h-barkFibre(u,v+.001))
    relief[j+2]=value;relief[j+3]=255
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
  const {project,finish}=projector(size,maps.far,maps.depth,stride,ox,oy)
  const pivot=new V()
  for(const node of nodes){
    if(node.parent<0)continue
    const a=nodes[node.parent],n=Math.ceil(a.p.distanceTo(node.p)*s)
    const bark=node.radius<.055?new Color(0x5b4632):brown
    for(let i=0;i<=n;i++){
      const radius=node.radius+(Math.min(a.radius,node.radius*1.35)-node.radius)*(1-i/n)
      project(p.lerpVectors(a.p,node.p,i/n),Math.max(.45,radius*248/size),bark)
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
    col.setRGB(R,G,B).multiply(diffuseShare).multiply(farTint).multiplyScalar(.74*light[shoot])
    const cushion=shoot++%frame.tips.length
    for(const k of t.blades){
      p.fromArray(t.position,3*k).applyMatrix4(mat)
      project(p,Math.max(.39,woodForm.leaf[1]*.28*s),col,woodForm.coverage,pivot.set(x,y,z))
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
  finish()
  return size
}

export function matureLevels(tree,pixels,stride,ox,oy,maps){
  const frame=frames.get(tree)
  if(!frame)throw new TypeError('Use a live growMatureTree result')
  const {nodes,woodForm,tips}=frame,light=canopyLight(tree,woodForm)
  const size=bake(tree,frame,pixels,stride,ox,oy,maps,light)
  return [0,1,2].map(level=>{
    const pos=[],nor=[],uv=[],col=[],index=[],loose=[]
    const vertex=(p,n,c,u,v,w)=>{
      pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b)
      uv.push((ox+u)/stride,(oy+v)/stride);loose.push(w)
      return loose.length-1
    }
    const p=new V(),n=new V(),c=new Color(),mat=new Matrix4()
    let barkCount=0,coords
    if(level<2){
      const skin=treeSkin(nodes,woodForm,level)
      coords=skin.coords
      for(let j=0;j<skin.points.length;j++){
        const point=skin.points[j],[u,v]=coords[j]
        const angle=u/(woodForm.girth*tree.height)
        vertex(point,skin.normals[j],skin.colors[j].multiplyScalar(1.47),
          512+504*angle/Math.PI,8+496-Math.abs(Math.abs(v*160)%992-496),0)
      }
      barkCount=skin.points.length
      for(const k of skin.faces)index.push(k)
    }

    if(!tree.leafCount&&level<2){
      // A subpixel bare twig baked into a cutout swells to a broad stripe.
      // Keep its physical width and sample complete bud chains.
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
        c.setRGB(R,G,B).multiply(diffuseShare).multiplyScalar(light[i%light.length])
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
        c.setRGB(R,G,B).multiply(diffuseShare).multiplyScalar((level?1.06:1.04)*light[i%light.length])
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
    const rind=new Float32Array(3*loose.length)
    const style={furrows:woodForm.relief>.02?2:1,plates:3,scales:4,diamonds:5,smooth:6}
    for(let i=0;i<barkCount;i++)rind[3*i]=style[woodForm.skin]??1
    const detail=new Float32Array(loose.length*4)
    for(let j=0;j<barkCount;j++){
      detail[4*j]=coords[j][2]
      detail[4*j+1]=coords[j][0]
      detail[4*j+2]=coords[j][1]
      detail[4*j+3]=ox+oy*stride
    }
    g.setAttribute('detail',new Float32BufferAttribute(detail,4))
    g.setAttribute('rind',new Float32BufferAttribute(rind,3))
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
