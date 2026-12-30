import {Vector3, Color, Euler, Matrix4, Float32BufferAttribute} from 'three'
import {build,stream} from './branching.js'
import {grain,treeSkin,barkFibre} from './tree-skin.js'
import {projector} from './tree-projection.js'
import {crownLight} from './crown-light.js'
import {frames,panicle,seedBall} from './mature.js'

// One square per prototype. Top rows hold bark colour,
// bottom rows hold eight twig projections and two denser cushions.
export const tile=1024
const V=Vector3
// Missing projected area varies with blade aspect ratio and overlap.
// Correct the three approximations here, leaving the source tree intact.
// Gains compensate for self-shadowing and lost area after filtering.
// They are specific to these projections, independent of leaf optics.
const projection={
  linden:{near:[2.43,2.35,2.94],fill:.90,coverage:.91,far:[.90,.82,.79],mid:[1.24,1.18,1.26],split:true},
  horseChestnut:{near:[1.33,1.4,1.67],fill:.76,coverage:.721,far:[.84,.77,.73],mid:[.92,.91,.89]},
  plane:{near:[1.55,1.59,1.96],fill:.96,coverage:.87,far:[.53,.51,.49]},
  oak:{summer:[1.06,1.26,.39],near:[1.88,1.88,2.27],fill:.98,coverage:.875,far:[.92,.81,.76]},
  birch:{summer:[1.12,1.32,.37],near:[1.96,1.94,1.98],fill:1.074,coverage:.98,far:[1.16,1.04,.85],mid:[1.14,1.1,.98]},
  beech:{near:[1.91,1.9,2.12],fill:.96,coverage:.89,far:[.9,.82,.69],mid:[1,1,.92]}
}
// The instance tint contains both lobes. Exclude the portion of the
// transmitted light lost inside a cluster at ordinary viewing angles.
const diffuseShare=new Color(.65,.535,.64)
// A projected elevation has no separate vertices for its shoots.
// Fold their visibility into the projected pigments before filtering.
function elevationLight(form,sky,c){
  const t=form.optics?.[1]??[.04,.08,.01]
  const k=1-sky
  c.r*=1-k*.14*(1-t[0]/t[1])
  c.b*=1-k*.54*(1-t[2]/t[1])
  return c.multiplyScalar(.18+.82*sky)
}

// A strand occupies the height of its tile regardless of internode
// length. Use the same metric scale for baking and drawing the quad.
function sprayScale(f,id){
  return f.strand?147/(.12+f.strand*(.32+.68*id/7)):130
}

function bake(tree,frame,pixels,stride,ox,oy,maps,light,{fill,coverage,far,split,summer}){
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
  const sample=new Color(),plate=new Color(),jitter=stream(87),heights=new Float32Array(1024*512)
  const circumference=woodForm.girth*tree.height*2*Math.PI
  for(let y=0;y<512;y++)for(let x=0;x<1024;x++){
    const u=((x-8)/1008-.5)*circumference,v=(y-8)/160
    let h=grain(woodForm,u,v,sample.set(0xffffff))
    const j=4*((oy+y)*stride+ox+x)
    const furrow=woodForm.skin==='furrows'
    let value=183*(.17+.83*sample.g)
    if(furrow){
      // A second, finer growth field divides the crests. Compress
      // broad valleys, retaining the deepest part of each fissure.
      const small=grain(woodForm,u*2.7+.71,v*3.2,plate.set(0xffffff))
      const cut=Math.max(0,1-sample.g)
      h=h*.39+.21*small-.003*cut**4
      value=176*(.94-.43*cut**3+.24*(plate.g-.82))
    }
    heights[y*1024+x]=h
    const light=Math.max(35,Math.min(240,value+44*(jitter()-.5)))
    const weather=Math.max(0,-Math.cos(2*Math.PI*u/circumference))*(woodForm.moss??1)
    const patch=furrow?barkFibre(u*.14,v*.35)+.3*barkFibre(u,v):0
    const lichen=weather*Math.min(1,Math.max(0,(patch-.84)*11))
    pixels[j]=Math.min(255,light+47*lichen)
    pixels[j+1]=Math.min(255,light*(furrow?1.04:1)+70*lichen)
    pixels[j+2]=Math.min(255,light*(furrow?1.16:1)+55*lichen)
    if(woodForm.skin==='plates'){
      pixels[j]=Math.min(255,255*sample.r)
      pixels[j+1]=Math.min(255,255*sample.g)
      pixels[j+2]=Math.min(255,255*sample.b)
    }
    pixels[j+3]=255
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
    relief[j+3]=Math.round(250*Math.exp(-.073*obstruction))
  }
  // A small mirrored swatch supplies millimetre detail as the large
  // plates approach their texel limit. It shares the main colour atlas.
  // One millimetre per texel. The same signed height drives both
  // slopes and the cavity term. Keep a border for central differences.
  const fibre=new Float32Array(768*124)
  for(let y=0;y<124;y++)for(let x=0;x<768;x++){
    const u=x*.001,v=y*.001
    const grain=barkFibre(u,v)
    const split=barkFibre(v*1.72,u*.54)
    const check=Math.max(0,1-26*Math.abs(split-.44))*Math.max(0,.8-grain)
    fibre[y*768+x]=.0046*(grain-.5)+.0019*(barkFibre(3*u,2*v)-.5)+.00082*(jitter()-.5)-.003*check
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
  for(const i of tree.twigs.keys()){
    const paired=tree.leafCount&&woodForm.arms
    const t=tree.twigs[paired?i-i%2:i]
    const unit=sprayScale(woodForm,i)
    const X=i%4*192+96,Y=512+Math.floor(i/4)*192+20
    const a=new V(),b=new V(),c=new V(),tint=new Color()
    const {outline,leaf}=woodForm,mid=Math.floor(outline.length/2)
    if(!tree.leafCount||woodForm.candles||woodForm.mantle){
      // Integrate tapered strokes into a coverage mask. Keep white
      // pigment outside the strokes to avoid black bilinear fringes.
      if(!tree.leafCount)for(let y=Y-16;y<Y+168;y++)for(let x=X-92;x<X+92;x++){
        const o=4*((oy+y)*stride+ox+x)
        pixels[o]=pixels[o+1]=pixels[o+2]=255
      }
      for(let j=0;j<t.woodIndices/18;j++){
        // Rods are indexed together, but blades separate their vertices.
        const start=3*t.index[18*j]
        a.fromArray(t.position,start)
        b.fromArray(t.position,start+3)
        const vertical=tree.leafCount?123:unit
        const x=X+a.x*unit,y=Y+a.y*vertical,dx=(b.x-a.x)*unit,dy=(b.y-a.y)*vertical
        const norm=dx*dx+dy*dy||1,r=woodForm.strand?(j<32?.92-.013*j:.43):j<6?1-.075*j:.54
        for(let v=Math.floor(y+Math.min(0,dy)-2);v<=y+Math.max(0,dy)+2;v++){
          for(let u=Math.floor(x+Math.min(0,dx)-2);u<=x+Math.max(0,dx)+2;u++){
            const along=Math.max(0,Math.min(1,((u-x)*dx+(v-y)*dy)/norm))
            const distance=Math.hypot(u-x-along*dx,v-y-along*dy)
            const alpha=Math.min(1,.5+r*(1-.18*along)-distance)
            const o=4*((oy+v)*stride+ox+u)+3
            if(alpha<=0||Math.abs(u-X)>87||v<Y-13||v>Y+164)continue
            pixels[o]=Math.max(pixels[o],Math.round(255*alpha))
            if(tree.leafCount){
              pixels[o-3]=126;pixels[o-2]=81;pixels[o-1]=48
            }
          }
        }
      }
    }
    // Divide large sprays between two azimuths. Keep whole blades
    // separate instead of flattening all six arms onto one plane.
    for(const [bud,k] of t.blades.entries()){
      if(paired&&Math.floor(bud*.61803398875*2)%2!==i%2)continue
      a.fromArray(t.position,3*(k-mid*3))
      b.fromArray(t.position,3*(k+3*(outline.length-1-mid)))
      c.fromArray(t.position,3*k)
      const l=b.distanceTo(a)*unit,w=l*leaf[2]*.405
      if(paired&&i%2)for(const p of [a,b,c])p.set(-p.z,p.y,p.x)
      const angle=Math.atan2(b.y-a.y,b.x-a.x)
      const dx=Math.cos(angle),dy=Math.sin(angle)
      tint.fromArray(t.color,3*k).multiplyScalar(.47+1.94*dy*dy)
      // Evaluate the outline at the texel centre. A circular brush
      // dilates the pointed tip and merges adjacent blades.
      const extent=Math.ceil(Math.hypot(w,l*.5))
      // Keep the basal insertion and round the tips of broad sprays.
      // Shorten the axis progressively, fanning distal leaves sideways.
      const fan=split?c.y*c.y:0
      const cx=c.x*unit+fan*24*Math.sin(i+3*c.y),cy=c.y*(woodForm.strand?unit:123)-fan*20
      for(let v=Math.floor(cy)-extent;v<=cy+extent;v++)for(let u=Math.floor(cx)-extent;u<=cx+extent;u++){
        if(Math.abs(u)>=82||v<=-10||v>=159)continue
        const t=((u-cx)*dx+(v-cy)*dy)/l+.5
        if(t<=0||t>=1)continue
        const q=t*(outline.length-1),m=Math.floor(q)
        const width=w*(outline[m]+(outline[m+1]-outline[m])*(q-m))
        const across=(v-cy)*dx-(u-cx)*dy,lateral=Math.abs(across)
        const alpha=Math.min(1,width+.77-lateral)
        if(alpha<=0)continue
        const rib=Math.max(0,1-lateral*1.75)*(1-t*.58)
        plate.copy(tint).multiplyScalar(.91+.72*rib)
        if(depth[(Y+v)*tile+X+u]>c.z)continue
        spot(X+u,Y+v,c.z,0,plate,alpha)
        // Store a signed distance so the interpolated midrib can be
        // thinner than a texel. Keep blade data in unused relief rows.
        const o=4*((oy+Y+v)*stride+ox+X+u)
        relief[o]=Math.min(255,Math.max(0,128+across*16))
        relief[o+1]=Math.round(255*t)
        relief[o+2]=Math.min(255,Math.round(96+64*(width-lateral)))
        relief[o+3]=255
      }
    }
  }
  const mat=new Matrix4(),p=new V(),col=new Color(),s=508/size
  const {project,finish}=projector(size,maps.far,maps.depth,stride,ox,oy)
  const pivot=new V(),from=new V(),to=new V()
  for(const node of nodes){
    if(node.parent<0)continue
    const a=nodes[node.parent],n=Math.ceil(a.p.distanceTo(node.p)*s)
    const bark=node.radius<.055?new Color(0x5b4632):brown
    for(let i=0;i<=n;i++){
      const radius=node.radius+(Math.min(a.radius,node.radius*1.35)-node.radius)*(1-i/n)
      project(p.lerpVectors(a.p,node.p,i/n),Math.max(.45,radius*248/size),bark)
    }
  }
  for(const {p:bud,length} of frame.flowers){
    col.set(0xfff8de)
    for(let i=0;i<4;i++)project(p.copy(bud).setY(bud.y+length*i/4),.84-i*.1,col)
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
    col.setRGB(R,G,B).multiply(diffuseShare).multiply(farTint).multiplyScalar(.78)
    if(tree.season==='summer'&&summer){
      const [r,g,b]=summer
      col.setRGB(col.r*r,col.g*g,col.b*b)
    }
    elevationLight(woodForm,light[shoot],col)
    // Keep a representative sample even when extra laterals divide
    // the same leaf mass among a larger number of tips.
    const cushion=shoot++%Math.min(frame.tips.length,211)
    if(!tree.leafCount){
      // Cover the line between buds even when two projected endpoints
      // fall on opposite sides of a texel boundary.
      for(let j=0;j<t.woodIndices/18;j++){
        from.fromArray(t.position,j*18).applyMatrix4(mat)
        to.fromArray(t.position,j*18+3).applyMatrix4(mat)
        const steps=Math.max(1,Math.ceil(from.distanceTo(to)*s))
        for(let l=0;l<=steps;l++)project(p.lerpVectors(from,to,l/steps),.64,brown,.29)
      }
    }
    for(const k of t.blades){
      p.fromArray(t.position,3*k).applyMatrix4(mat)
      project(p,Math.max(.39,woodForm.leaf[1]*.28*s),col,(woodForm.coverage??1)*coverage,pivot.set(x,y,z))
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
  const {nodes,woodForm,tips}=frame,visibility=crownLight(tree,woodForm)
  const light=tree.instances.map(([,x,y,z,yaw,pitch])=>{
    const d=.48*Math.sin(pitch)
    return Math.min(1,2.4*visibility(x+d*Math.sin(yaw),y+.48*Math.cos(pitch),z+d*Math.cos(yaw)))
  })
  const profile=projection[woodForm.profile]??projection.linden
  const gain=new Color(...profile.near)
  const size=bake(tree,frame,pixels,stride,ox,oy,maps,light,profile)
  return [0,1,2].map(level=>{
    const pos=[],nor=[],uv=[],col=[],index=[],loose=[],horizon=[]
    let sky=1
    const vertex=(p,n,c,u,v,w)=>{
      pos.push(p.x,p.y,p.z);nor.push(n.x,n.y,n.z);col.push(c.r,c.g,c.b)
      uv.push((ox+u)/stride,(oy+v)/stride);loose.push(w);horizon.push(sky)
      return loose.length-1
    }
    const p=new V(),n=new V(),c=new Color(),mat=new Matrix4(),turn=new Matrix4()
    const cutEnds=[]
    let barkCount=0,coords
    if(level<2){
      const skin=treeSkin(nodes,woodForm,level)
      coords=skin.coords
      const half=Math.PI*woodForm.girth*tree.height
      function bark(j,u){
        const point=skin.points[j],v=coords[j][1]
        sky=Math.min(1,2.25*visibility(point.x,point.y,point.z))
        return vertex(point,skin.normals[j],skin.colors[j],512+504*u/half,
          8+496-Math.abs(Math.abs(v*160)%992-496),0)
      }
      for(let j=0;j<skin.points.length;j++){
        skin.colors[j].multiplyScalar(1.01)
        bark(j,coords[j][0])
      }
      // Unwrap across the angular cut before interpolation. Only the
      // texture lookup wraps back into the tile, never its derivatives.
      const copies=new Map()
      for(let i=0;i<skin.faces.length;i+=3){
        const tri=skin.faces.slice(i,i+3),arc=tri.map(j=>coords[j][0])
        const split=Math.max(...arc)-Math.min(...arc)>half
        for(const j of tri){
          const [u,v,h]=coords[j]
          if(!split||u>=0){index.push(j);continue}
          if(!copies.has(j)){
            copies.set(j,bark(j,u+2*half))
            coords.push([u+2*half,v,h])
          }
          index.push(copies.get(j))
        }
      }
      sky=1
      barkCount=coords.length
      // Continue every live axis beyond the last detailed collar.
      // Crossed tapers cost four triangles per omitted internode.
      if(level&&woodForm.mantle){
        // At middle distance the cluster itself replaces the distal
        // branches. Seat one at each end of the simplified skeleton.
        for(const i of skin.grown){
          const b=nodes[i]
          if(!b.spent&&b.kids.length&&!b.kids.some(k=>skin.grown.has(k)))cutEnds.push(b.p)
        }
      }else if(!level&&skin.grown){
        c.set(woodForm.bark)
        for(const [i,b] of nodes.entries()){
          if(skin.grown.has(i)||b.reach===undefined||b.spent)continue
          const a=nodes[b.parent]
          const u=new V(-b.dir.z,0,b.dir.x)
          if(u.lengthSq()<1e-8)u.set(1,0,0)
          u.normalize()
          const v=u.clone().cross(b.dir)
          const wide=Math.min(a.radius,b.radius*1.23),thin=b.kids.length?b.radius:.006
          sky=visibility(b.p.x,b.p.y,b.p.z)
          for(const axis of [u,v]){
            const j=loose.length
            for(const sign of [-1,1]){
              n.copy(axis).multiplyScalar(sign)
              vertex(p.copy(a.p).addScaledVector(n,wide),n,c,1000,998,0)
              vertex(p.copy(b.p).addScaledVector(n,thin),n,c,1000,998,0)
            }
            index.push(j,j+1,j+2,j+2,j+1,j+3)
          }
        }
      }
    }

    if(level<2&&frame.flowers.length){
      const whorls=level?1:3
      const available=(level?4400:45000)-index.length/3
      const count=Math.min(frame.flowers.length,Math.floor(available/(5*whorls)))
      for(let i=0;i<count;i++){
        const flower=frame.flowers[Math.floor(i*frame.flowers.length/count)]
        panicle(flower,whorls,(p,n,c)=>index.push(vertex(p,n,c,1000,998,0)))
      }
    }
    if(!level)for(const head of frame.fruit){
      if(index.length/3+14>45000)break
      sky=visibility(head.p.x,head.p.y,head.p.z)
      seedBall(head,5,(p,n,c)=>index.push(vertex(p,n,c,1000,998,0)))
    }
    const leafStart=loose.length
    if(!tree.leafCount&&level<2){
      c.set(0x51331f)
      const count=Math.min(woodForm.strand?Math.ceil(tree.instances.length*.38):tree.instances.length,Math.floor(((level?6000:60000)-index.length/3)/2))
      for(let i=0;i<count;i++){
        const [id,x,y,z,yaw,pitch]=tree.instances[Math.floor(i*tree.instances.length/count)]
        mat.makeRotationFromEuler(new Euler(pitch,yaw,0,'YXZ')).setPosition(x,y,z)
        const span=woodForm.strand?180/sprayScale(woodForm,id):1.38
        sheet(x,y,z,span,span,id%4*192+6,518+Math.floor(id/4)*192,180,180,false)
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
        c.setRGB(R,G,B).multiply(diffuseShare)
        sky=light[i]
        const rows=woodForm.outline.length,mid=Math.floor(rows/2)
        for(const key of t.blades.slice(0,4)){
          const a=emit(key-mid*3,0),b=emit(key+1,1),d=emit(key+2,1)
          const e=emit(key+(rows-1-mid)*3,1),m=emit(key,.5)
          for(let channel=0;channel<3;channel++)col[3*m+channel]*=1.42
          index.push(a,b,m,b,e,m,e,d,m,d,a,m)
        }
      }
    }
    function sheet(x,y,z,w,h,u,v,du,dv,fold,bend=fold?.105:0){
      const steps=fold?2:1,base=loose.length
      for(let i=0;i<=steps;i++)for(let j=0;j<=1;j++){
        const t=i/steps
        p.set((t-.5)*w,(j-(level===2?0:level&&tree.leafCount?.5:woodForm.strand||woodForm.candles?14/180:.104))*h,fold?(i===1?bend:0):bend*(t-.5)*j).applyMatrix4(mat)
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
      const variation=stream(261)
      const middleTint=new Color(...(woodForm.middleTint??[1,1,1]))
      if(profile.mid)middleTint.multiply(new Color(...profile.mid))
      const span=woodForm.cluster??2.15
      const available=Math.floor(((level?6000:60000)-index.length/3)/2)
      const single=woodForm.mantle&&!woodForm.arms&&!level
      const limit=level||single?available:Math.floor(available/2)
      const count=Math.min(limit,level?Math.floor(tips.length*(woodForm.layers??4)):tree.instances.length)
      for(let i=0;i<count;i++){
        const [id,bx,by,bz,yaw,pitch,R,G,B]=tree.instances[i%tree.instances.length]
        const end=cutEnds[i]
        const x=end?.x??bx,y=end?.y??by,z=end?.z??bz
        c.setRGB(R,G,B).multiply(diffuseShare).multiplyScalar(level?1.06:1.04)
        sky=end?visibility(x,y,z):light[i%light.length]
        if(level)c.multiply(middleTint)
        else c.multiply(gain)
        mat.makeRotationFromEuler(new Euler(level?1.08*Math.sin(i*2.39):pitch,level?yaw+i*2.4:yaw,0,'YXZ')).setPosition(x,y,z)
        if(level)sheet(x,y,z,span,span,778,514+((i+Math.floor(i/tips.length))%2)*244,220,220,false)
        else if(woodForm.arms){
          for(let side=0;side<2;side++){
            const variant=id-id%2+side
            mat.makeRotationFromEuler(new Euler(pitch,yaw,variation.range(-.44,.44),'YXZ'))
            mat.multiply(turn.makeRotationY(side*Math.PI/2)).setPosition(x,y,z)
            sheet(x,y,z,1.39,1.46,variant%4*192+6,518+Math.floor(variant/4)*192,180,180,false,variation.range(-.24,.24))
          }
        }else if(single){
          sheet(x,y,z,1.46,1.5,id%4*192+6,518+Math.floor(id/4)*192,180,180,false,variation.range(-.28,.28))
        }else if(woodForm.strand){
          const span=woodForm.strand?180/sprayScale(woodForm,id):1.38
          sheet(x,y,z,span,span,id%4*192+6,518+Math.floor(id/4)*192,180,180,true,.025)
        }else if(profile.split||woodForm.candles||woodForm.tiers){
          // Divide a broad spray between two smaller bud planes. Keep
          // their common insertion point and vary the secondary azimuth.
          if(woodForm.candles){
            // Preserve the main axis supporting the vertical panicle.
            sheet(x,y,z,180/130,180/123,id%4*192+6,518+Math.floor(id/4)*192,180,180,false)
          }
          for(let side=woodForm.candles?1:0;side<2;side++){
            const variant=(id+side*3)%8
            const scale=variation.range(.7,1.23)
            const tilt=woodForm.tiers?Math.PI*.49+variation.range(-.17,.17):
              woodForm.candles?variation.range(.12,1.24):pitch+variation.range(-.88,.88)
            const roll=variation.range(-1.25,1.25)
            mat.makeRotationFromEuler(new Euler(tilt,yaw+side*1.72,roll,'YXZ')).setPosition(x,y,z)
            const width=woodForm.tiers?1.5:woodForm.candles?1.65:1.26
            sheet(x,y,z,width*scale,scale,variant%4*192+6,518+Math.floor(variant/4)*192,180,180,false,variation.range(-.58,.58))
          }
        }else sheet(x,y,z,1.34,1.39,id%4*192+6,518+Math.floor(id/4)*192,180,180,true)
      }
    }
    const rind=new Float32Array(4*loose.length)
    const style={furrows:woodForm.relief>.02?2:1,plates:3,scales:4,diamonds:5,smooth:6}
    for(let i=0;i<barkCount;i++)rind[4*i]=style[woodForm.skin]??1
    // Negative style identifies leaves with stronger blue absorption.
    if(level<2&&tree.season==='summer'&&profile.summer)
      for(let i=leafStart;i<loose.length;i++){
        rind[4*i]=-1
        for(let j=0;j<3;j++)col[i*3+j]*=profile.summer[j]
      }
    // Signed visibility shares the last bark component so that the
    // renderer needs only eight vertex buffers, including on WebGPU.
    for(let i=0;i<loose.length;i++)rind[4*i+3]=!tree.leafCount&&i>=barkCount?-1:horizon[i]
    const detail=new Float32Array(loose.length*4)
    for(let j=0;j<barkCount;j++){
      detail[4*j]=coords[j][2]
      detail[4*j+1]=coords[j][0]
      detail[4*j+2]=coords[j][1]
      detail[4*j+3]=ox/tile+oy/tile*(stride/tile)
    }
    const g=build(pos,nor,uv,col)
    g.setAttribute('detail',new Float32BufferAttribute(detail,4))
    g.setAttribute('rind',new Float32BufferAttribute(rind,4))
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
