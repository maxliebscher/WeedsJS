import {Vector3, Color, Euler, Matrix4, Float32BufferAttribute} from 'three'
import {build,stream} from './branching.js'
import {grain,treeSkin,barkFibre} from './tree-skin.js'
import {projector} from './tree-projection.js'
import {frames} from './mature.js'

// One square per prototype. Top rows hold bark colour,
// bottom rows hold eight twig projections and two denser cushions.
export const tile=1024
const V=Vector3
// Missing projected area varies with blade aspect ratio and overlap.
// Correct the three approximations here, leaving the source tree intact.
// Gains compensate for self-shadowing and lost area after filtering.
// They are specific to these projections, independent of leaf optics.
const projection={
  linden:{near:[2.43,2.35,2.94],fill:.92,coverage:.935,far:[1.09,1.04,1.07],mid:[1.24,1.18,1.26],split:true},
  horseChestnut:{near:[1.33,1.4,1.67],fill:.76,coverage:.75,far:[.92,.88,.84]},
  plane:{near:[1.55,1.59,1.96],fill:.96,coverage:.87,far:[.88,.84,.82]},
  oak:{near:[1.88,1.88,2.27],fill:.98,coverage:.91,far:[.98,.94,.92]},
  birch:{near:[1.96,1.94,1.98],fill:1.074,coverage:1,far:[1.12,1.08,1],mid:[1,1,.95]},
  beech:{near:[1.91,1.9,2.12],fill:.96,coverage:.92,far:[1,.96,.85],mid:[1,1,.92]}
}
// The instance tint contains both lobes. Exclude the portion of the
// transmitted light lost inside a cluster at ordinary viewing angles.
const diffuseShare=new Color(.65,.535,.64)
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

function bake(tree,frame,pixels,stride,ox,oy,maps,light,{fill,coverage,far}){
  const {nodes,woodForm}=frame, size=tree.height*1.24
  const depth=new Float32Array(tile*tile).fill(-Infinity)
  function spot(x,y,z,r,c,opacity=1,feather=0){
    // Integrate a one-texel edge for small middle-distance blades.
    // The fractional fringe contributes to the coarser mip levels.
    r+=feather*.5
    for(let j=Math.round(y-r);j<=y+r;j++)for(let i=Math.round(x-r);i<=x+r;i++){
      if(i<0||j<0||i>=tile||j>=tile||(i-x)**2+(j-y)**2>r*r)continue
      const k=j*tile+i
      if(depth[k]>z)continue
      depth[k]=z
      const o=((oy+j)*stride+ox+i)*4
      pixels[o]=Math.min(255,c.r*255);pixels[o+1]=Math.min(255,c.g*255)
      pixels[o+2]=Math.min(255,c.b*255);const area=feather?Math.min(1,(r-Math.hypot(i-x,j-y))/feather):1
      pixels[o+3]=Math.round(opacity*area*255)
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
    // Short and long horizons distinguish a narrow cut from a
    // uniformly low patch. Only higher neighbours obstruct the sky.
    let obstruction=0
    for(const step of [2,6]){
      if(x<step||y<step||x>=1024-step||y>=512-step)continue
      for(const dir of [-1,1]){
        obstruction+=Math.atan2(Math.max(0,heights[k+dir*step]-heights[k]),step*circumference/1008)
        obstruction+=Math.atan2(Math.max(0,heights[k+dir*step*1024]-heights[k]),step/160)
      }
    }
    relief[j+3]=Math.round(250*Math.exp(-.096*obstruction))
  }
  // A small mirrored swatch supplies millimetre detail as the large
  // plates approach their texel limit. It shares the main colour atlas.
  // One millimetre per texel. The same signed height drives both
  // slopes and the cavity term. Keep a border for central differences.
  const fibre=new Float32Array(768*124)
  for(let y=0;y<124;y++)for(let x=0;x<768;x++){
    const u=x*.001,v=y*.001
    fibre[y*768+x]=.0038*(barkFibre(u,v)-.5)+.0012*(barkFibre(3*u,2*v)-.5)+.00046*(jitter()-.5)
  }
  for(let y=1;y<123;y++)for(let x=1;x<767;x++){
    const k=y*768+x,j=4*((oy+y+900)*stride+ox+x)
    const dx=(fibre[k-1]-fibre[k+1])*500,dy=(fibre[k-768]-fibre[k+768])*500
    const inv=127/Math.hypot(dx,dy,1)
    const pit=Math.max(0,(fibre[k-1]+fibre[k+1]+fibre[k-768]+fibre[k+768])*.25-fibre[k])
    relief[j]=128+inv*dx;relief[j+1]=128+inv*dy
    relief[j+2]=Math.min(255,Math.max(0,128+fibre[k]*50000))
    relief[j+3]=Math.round(255*Math.exp(-860*pit))
  }
  // Paint individual blade outlines at projected shoot positions. A
  // minimum projected width keeps an edge-on blade from becoming a line.
  for(const [i,t] of tree.twigs.entries()){
    const X=i%4*192+96,Y=512+Math.floor(i/4)*192+20
    const a=new V(),b=new V(),c=new V(),tint=new Color()
    const {outline,leaf}=woodForm,mid=Math.floor(outline.length/2)
    if(!tree.leafCount){
      // Project each internode onto the spray. The stroke has a
      // one-texel footprint even when the real stem is thinner.
      for(let j=0;j<t.woodIndices/18;j++){
        a.fromArray(t.position,18*j)
        b.fromArray(t.position,18*j+3)
        const steps=Math.ceil(a.distanceTo(b)*270)
        for(let l=0;l<=steps;l++){
          c.lerpVectors(a,b,l/steps)
          spot(X+c.x*130,Y+c.y*130,c.z,j<4?1.04:.75,white,.76)
        }
      }
    }
    for(const k of t.blades){
      a.fromArray(t.position,3*(k-mid*3))
      b.fromArray(t.position,3*(k+3*(outline.length-1-mid)))
      c.fromArray(t.position,3*k)
      const l=b.distanceTo(a)*126,w=l*leaf[2]*.395
      const angle=Math.atan2(b.y-a.y,b.x-a.x)
      const dx=Math.cos(angle),dy=Math.sin(angle)
      tint.fromArray(t.color,3*k).multiplyScalar(.47+1.94*dy*dy)
      for(let j=0;j<=l;j+=.65){
        const q=j/l*(outline.length-1),m=Math.floor(q)
        const width=w*(outline[m]+((outline[m+1]??0)-outline[m])*(q-m))
        for(let h=-width;h<=width;h+=.72){
          const u=c.x*130+dx*(j-l*.5)-dy*h
          const v=c.y*123+dy*(j-l*.5)+dx*h
          if(Math.abs(u)<82&&v>-10&&v<159)spot(X+u,Y+v,c.z,.71,tint)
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
      if(Math.hypot(x,y)<.97)patch.push([x,y,random.range(.12,.176),random.range(.52,1.3)])
    }
    groups.push(patch)
  }
  const farTint=new Color(...(woodForm.farTint??[1,1,1])).multiply(new Color(...far))
  let shoot=0
  for(const [id,x,y,z,yaw,pitch,R,G,B] of tree.instances){
    const t=tree.twigs[id]
    mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
    col.setRGB(R,G,B).multiply(diffuseShare).multiply(farTint).multiplyScalar(.74*light[shoot])
    const cushion=shoot++%frame.tips.length
    if(!tree.leafCount){
      // At the elevation resolution one sample per bud is sufficient.
      for(let j=0;j<t.woodIndices/18;j++){
        p.fromArray(t.position,j*18+3).applyMatrix4(mat)
        project(p,.32,brown,.32)
      }
    }
    for(const k of t.blades){
      p.fromArray(t.position,3*k).applyMatrix4(mat)
      project(p,Math.max(.39,woodForm.leaf[1]*.28*s),col,woodForm.coverage*coverage,pivot.set(x,y,z))
      // Project two actual clusters, preserving their gaps between shoots.
      if(cushion<2){
        const dx=p.x-x,dy=p.y-y,scale=220/(woodForm.cluster??2.15)
        if(Math.max(Math.abs(dx),Math.abs(dy))*scale>100)continue
        for(const [gx,gy,r,light] of groups[cushion]){
          if((dx-gx)**2+(dy-gy)**2>r*r)continue
          white.fromArray(t.color,3*k).multiplyScalar(light)
          spot(888+dx*scale,624+cushion*244+dy*scale,p.z-z,Math.min(3.2,woodForm.leaf[1]*28)*fill,white,1,1)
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
  const profile=projection[tree.kind]??projection.linden
  const gain=new Color(...profile.near)
  const size=bake(tree,frame,pixels,stride,ox,oy,maps,light,profile)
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
        vertex(point,skin.normals[j],skin.colors[j].multiplyScalar(1.01),
          512+504*angle/Math.PI,8+496-Math.abs(Math.abs(v*160)%992-496),0)
      }
      barkCount=skin.points.length
      for(const k of skin.faces)index.push(k)
    }

    if(!tree.leafCount&&level<2){
      c.set(woodForm.bark).multiplyScalar(1.85)
      const count=Math.min(tree.instances.length,Math.floor(((level?6000:60000)-index.length/3)/2))
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch]=tree.instances[Math.floor(i*tree.instances.length/count)]
        mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        sheet(x,y,z,1.38,1.38,id%4*192+6,518+Math.floor(id/4)*192,180,180,false)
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
        p.set((t-.5)*w,(j-(level===2?0:level&&tree.leafCount?.5:.104))*h,fold&&i===1?.105:0).applyMatrix4(mat)
        // Preserve the shoot's pitch and azimuth under the radial bias.
        n.set(0,0,1).transformDirection(mat)
        n.set(n.x+x*.068,n.y+.29+(y-tree.height*.51)*.05,n.z+z*.068).normalize()
        if(level===2)n.set(0,.84,.54)
        vertex(p,n,c,u+du*t,v+dv*j,level===2||!tree.leafCount?0:j)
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
      if(profile.mid)middleTint.multiply(new Color(...profile.mid))
      const span=woodForm.cluster??2.15
      const limit=Math.floor(((level?6000:60000)-index.length/3)/(level?2:4))
      const count=Math.min(limit,level?Math.floor(tips.length*(woodForm.layers??4)):tree.instances.length)
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch,R,G,B]=tree.instances[i%tree.instances.length]
        c.setRGB(R,G,B).multiply(diffuseShare).multiplyScalar((level?1.06:1.04)*light[i%light.length])
        if(level)c.multiply(middleTint)
        else c.multiply(gain)
        mat.makeRotationFromEuler(new Euler(level?1.08*Math.sin(i*2.39):pitch,level?yaw+i*2.4:yaw,0,'YXZ')).setPosition(x,y,z)
        if(level)sheet(x,y,z,span,span,778,514+((i+Math.floor(i/tips.length))%2)*244,220,220,false)
        else if(profile.split){
          // Divide a broad spray between two smaller bud planes. Keep
          // their common insertion point and vary the secondary azimuth.
          for(let side=0;side<2;side++){
            const variant=(id+side*3)%8
            if(side)mat.makeRotationFromEuler(new Euler(pitch+.63*Math.cos(i),yaw+1.6,0,'YXZ')).setPosition(x,y,z)
            sheet(x,y,z,1.06,1.12,variant%4*192+6,518+Math.floor(variant/4)*192,180,180,false)
          }
        }else sheet(x,y,z,1.34,1.39,id%4*192+6,518+Math.floor(id/4)*192,180,180,true)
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
