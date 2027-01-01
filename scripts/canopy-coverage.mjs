// Measures what a crown covers from four sides, how open it is, and how much
// larger the leaves must be when a distance band draws fewer of them.
//   node --max-old-space-size=2500 scripts/canopy-coverage.mjs crown oak 5
//   node --max-old-space-size=2500 scripts/canopy-coverage.mjs profile oak
//   node --max-old-space-size=2500 scripts/canopy-coverage.mjs sides beech lime
//   node --max-old-space-size=2500 scripts/canopy-coverage.mjs oak [seeds] [picture.pgm]
import {writeFileSync} from 'node:fs'
import {PerspectiveCamera,Vector3} from 'three/webgpu'
import {growCanopy,heightAt} from '../src/canopy/tree.js'
import {foliage} from '../src/canopy/habits.js'
import {bladeShape} from '../src/canopy/blades.js'
import {shootCentre,slots,leafSlots} from '../src/canopy/shoots.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {farTile,farSize,grid,farView,farBasis,treePictures} from '../src/canopy/impostor.js'

// Count only limbs still connected to the trunk after shedding. The old
// growth array also contains suppressed axes that the mesh never uses.
export function crownProfile({nodes,count,packets:p,height}){
  const bands=new Array(Math.ceil(height/2)).fill(0),roots=[],forks=[]
  let bare=0
  function load(i){
    const n=nodes[i]
    if(!n.kids.length&&!n.leafy&&!n.dead)bare++
    let total=n.leafy?1:0
    for(const j of n.kids){
      const kid=nodes[j],weight=load(j)
      if(!n.order&&kid.frame&&kid.order===1&&kid.radius>=.04)forks.push({height:n.y,weight})
      total+=weight
    }
    return total
  }
  load(0)
  forks.sort((a,b)=>a.height-b.height)
  let inside=0,slope=0,total=0
  for(let i=0;i<12*count;i+=12){
    const y=p[i+1],w=p[i+3]**2
    bands[Math.min(bands.length-1,Math.max(0,Math.floor(y/2)))]++
    roots.push(y)
    if(Math.hypot(p[i],p[i+2])<height*.22)inside+=w
    slope+=Math.abs(1-2*(p[i+4]**2+p[i+6]**2))*w;total+=w
  }
  roots.sort((a,b)=>a-b)
  return {bands,limbs:forks.map(f=>f.height),loads:forks.map(f=>f.weight),bare,base:roots[Math.floor(.01*count)],top:roots[Math.floor(.99*count)],inside:inside/total,slope:slope/total}
}

// Check each side of the stem independently. A large hole on the left
// can hide in an average over the whole crown. Sample the live far masks
// in the central 7.5 m, between 4 and 13 m on an 18 m tree.
export function crownSides(tree,sheet){
  const pic=treePictures(tree,sheet,{rows:[0,1]}),cell=2*pic.radius/farTile
  const p=tree.packets,lower=[],upper=[],falls=[],cover=[]
  for(let i=0;i<tree.count;i++){
    const j=i*12,y=p[j+1]/tree.height,d=Math.hypot(p[j],p[j+2])
    if(y>=4/18&&y<8/18)lower.push(d)
    if(y>=14/18&&y<16/18)upper.push(d)
  }
  for(const n of tree.nodes)if(!n.order)for(const id of n.kids){
    let b=tree.nodes[id]
    if(!b.frame||b.order!==1||b.radius<.04)continue
    let peak=n.y,fall=0
    while(b){
      peak=Math.max(peak,b.y);fall=Math.max(fall,peak-b.y)
      b=tree.nodes[b.kids.find(k=>tree.nodes[k].order===1&&tree.nodes[k].frame)]
    }
    falls.push(fall)
  }
  let gap=0
  for(const c of [0,2,4,6]){
    const [right]=farBasis(farView(c,0)),offset=pic.centre[0]*right[0]+pic.centre[2]*right[2]
    const light=new Float32Array(farTile*farTile),sum=[0,0],n=[0,0]
    for(let y=1;y<farTile-1;y++)for(let x=1;x<farTile-1;x++){
      const u=(x+.5-farTile/2)*cell+offset,v=(y+.5-farTile/2)*cell+pic.centre[1]
      if(Math.abs(u)>tree.height*3.75/18||v<tree.height*4/18||v>tree.height*13/18)continue
      const k=4*(y*farSize+c*farTile+x)+3,side=u<0?0:1
      sum[side]+=pic.cover[k]/255;n[side]++
      // Count connected openings wider than the normal gaps between leaves.
      let occupied=0
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)occupied+=pic.cover[k+4*(j*farSize+i)]
      light[y*farTile+x]=1-occupied/(255*9)
    }
    gap=Math.max(gap,openings({w:farTile,h:farTile,light,cell})[0]??0)
    cover.push(sum[0]/n[0],sum[1]/n[1])
  }
  const radius=list=>list.sort((a,b)=>a-b)[Math.floor(.93*list.length)]
  return {cover,gap,baseRadius:radius(lower),topRadius:radius(upper),falls}
}

// Project the same two shoot samples as the light volume onto a horizontal
// plane. This estimates cover, not rendered pixel brightness. lx,lz are the
// horizontal offsets of the light per metre above that plane.
export function roof(list,models,[lx,lz],{x0=-50,z0=-50,width=100,depth=100,cell=.25,share=1,scale=1,at=()=>0}={}){
  const w=Math.round(width/cell),h=Math.round(depth/cell),amount=new Float32Array(w*h),cos=1/Math.hypot(lx,lz,1)
  for(const o of list){
    const [x,,z]=o.at,t=models.get(o.seed),leaf=foliage[t.kind],q=t.packets,c=Math.cos(o.turn),s=Math.sin(o.turn),A=o.scale
    const base=t.shoots.area*leaf.clumping*(leaf.beside+(leaf.above-leaf.beside)*cos*cos)*A*A/(cos*cell*cell),elev=at(x,z)
    for(let i=0;i<Math.round(share*t.count)*12;i+=12){
      const a=q[i+4],b=q[i+5],d=q[i+6],e=q[i+7],r=q[i+3]*scale,part=base*r*r*.5
      for(let j=0;j<2;j++){
        const k=(j?.45:.15)*r,u=q[i]+k*2*(a*b-d*e),v=q[i+2]+k*2*(b*d+a*e),y=elev+(q[i+1]+k*(1-2*(a*a+d*d)))*A*o.tall
        const X=(x+A*(c*u+s*v)-y*lx-x0)/cell-.5,Z=(z+A*(c*v-s*u)-y*lz-z0)/cell-.5,I=Math.floor(X),J=Math.floor(Z)
        if(I<0||I>=w-1||J<0||J>=h-1)continue
        const m=X-I,n=Z-J,f=I+w*J
        amount[f]+=part*(1-m)*(1-n);amount[f+1]+=part*m*(1-n);amount[f+w]+=part*(1-m)*n;amount[f+w+1]+=part*m*n
      }
    }
  }
  const light=amount.map(d=>Math.exp(-d))
  return {w,h,cell,cover:1-light.reduce((a,b)=>a+b)/light.length,light}
}

// Connected patches of direct light on the forest floor, largest first in m².
export function openings({w,h,cell,light},threshold=.6){
  const used=new Uint8Array(light.length),areas=[]
  for(let i=0;i<light.length;i++){
    if(used[i]||light[i]<threshold)continue
    let n=0
    const stack=[i];used[i]=1
    while(stack.length){
      const j=stack.pop(),u=j%w,v=Math.floor(j/w)
      n++
      for(const k of [u?j-1:-1,u<w-1?j+1:-1,v?j-w:-1,v<h-1?j+w:-1]){
        if(k>=0&&!used[k]&&light[k]>=threshold){used[k]=1;stack.push(k)}
      }
    }
    areas.push(n*cell*cell)
  }
  return areas.sort((a,b)=>b-a)
}

// The visible floor must not lose all its light on one side. Count samples
// in thirds of the camera view in addition to the size of connected gaps.
export function woodGaps(list,models,at,share,view){
  const [x,y,z,a,b,c]=view,camera=new PerspectiveCamera(46,16/9,.1,4000),p=new Vector3()
  camera.position.set(x,y+at(x,z),z);camera.lookAt(a,b+at(a,c),c);camera.updateMatrixWorld()
  const scale=foliage.beech.cover[Math.round(-Math.log2(share))]
  const x0=-11,z0=-4,threshold=.6
  const projected=roof(list,models,[-.8,.177],{x0,z0,width:24,depth:22,at,share,scale})
  const {w,cell,light}=projected,thirds=[0,0,0]
  for(let i=0;i<light.length;i++)if(light[i]>=threshold){
    const u=x0+(i%w+.5)*cell,v=z0+(Math.floor(i/w)+.5)*cell
    p.set(u,at(u,v)+.05,v).project(camera)
    if(p.z<=1&&p.z>=-1&&p.x>=-1&&p.x<1&&Math.abs(p.y)<=1)thirds[Math.floor((p.x+1)*1.5)]++
  }
  return {areas:openings(projected,threshold),thirds}
}

// Estimate visibility of the bottom 1.5 m of each front-row trunk from
// the edge camera. Only shoots in front of the stem contribute. Project a
// disc of the shoot's area onto the sight line, using its species and size.
export function edgeStems(list,model,eye,at){
  const eyeHeight=eye[1]+at(eye[0],eye[2])
  const first=list.filter(p=>p.age===1&&p.at[2]>-14.1&&Math.abs(p.at[0])<28)
  return first.map(target=>{
    const [x,,z]=target.at,y=at(x,z),d=Math.hypot(eye[0]-x,eye[2]-z)
    const dx=(eye[0]-x)/d,dz=(eye[2]-z)/d,depth=new Float32Array(16),spot=[]
    for(const o of list){
      const t=model(o),p=t.packets,c=Math.cos(o.turn),s=Math.sin(o.turn),leaf=foliage[t.kind]
      const a=o.at[0]-x,b=o.at[2]-z
      if(Math.abs(a*dz-b*dx)>t.height*o.scale||a*dx+b*dz<-t.height*o.scale)continue
      const base=at(o.at[0],o.at[2])+o.at[1]-y
      const amount=t.shoots.area*leaf.clumping*leaf.beside/(Math.PI*.265**2)
      for(let j=0;j<t.count*12;j+=12){
        shootCentre(p,j,spot,0)
        const X=a+(c*spot[0]+s*spot[2])*o.scale,Z=b+(c*spot[2]-s*spot[0])*o.scale
        const u=X*dz-Z*dx,r=.265*p[j+3]*o.scale
        if(Math.abs(u)>r)continue
        const q=(X*dx+Z*dz)/d
        if(q<.005||q>=1)continue
        const h=base+spot[1]*o.scale*o.tall-q*(eyeHeight-y),w=Math.sqrt(r*r-u*u)
        for(let i=0;i<depth.length;i++)if(Math.abs(h-(.3+.1*i)*(1-q))<w)depth[i]+=amount
      }
    }
    return {x,seen:depth.reduce((sum,k)=>sum+Math.exp(-k),0)/depth.length}
  })
}

export function edgeCover(list,models,remaining=.74){
  // Looking square on across the central 64 m. Count 25 cm slices with
  // several shoots above grass height, before accounting for blade tilt.
  const bins=new Uint16Array(256)
  let below=0,all=0
  for(const o of list){
    const t=models.get(o.seed),p=t.packets,c=Math.cos(o.turn),s=Math.sin(o.turn)
    for(let i=0;i<12*t.count;i+=12){
      const x=o.at[0]+o.scale*(p[i]*c+p[i+2]*s),y=o.at[1]+o.scale*o.tall*p[i+1]
      const k=Math.floor((x+32)*4)
      if(k<0||k>=bins.length)continue
      if(y>.08&&y<.8)bins[k]++
      if(y<0)below++
      all++
    }
  }
  let gap=0,run=0,n=0
  for(const hits of bins){
    if(hits*remaining>=3){n++;run=0}
    else gap=Math.max(gap,++run)
  }
  return {fraction:n/bins.length,longest:gap/4,below:below/all}
}

const pixel=.02
const rotate=(q,o,x,y,z)=>{
  const X=q[o],Y=q[o+1],Z=q[o+2],W=q[o+3],a=Y*z-Z*y+W*x,b=Z*x-X*z+W*y,c=X*y-Y*x+W*z
  return [x+2*(Y*c-Z*b),y+2*(Z*a-X*c),z+2*(X*b-Y*a)]
}

// Corner positions of every leaf, with the same steps as the vertex stage.
// Distant trees draw the first share of the shoots, each one larger.
export function leafCorners(tree,share,size){
  const leaf=foliage[tree.kind],shape=bladeShape(leaf.outline,leaf.area,0),s=tree.shoots.data,p=tree.packets
  const per=leafSlots,shown=Math.round(tree.count*share),step=shape.p.length,out=new Float32Array(shown*per*step)
  let tilt=0,area=0,n=0
  for(let k=0;k<shown;k++)for(let i=0;i<per;i++){
    const a=12*k,e=12*(p[a+8]*slots+i),g=p[a+3]*size,L=s[e+8]*g,W=s[e+9]*g,curl=s[e+10]
    const c=rotate(p,a+4,s[e]*g,s[e+1]*g,s[e+2]*g).map((v,j)=>v+p[a+j])
    const world=(x,y,z)=>rotate(p,a+4,...rotate(s,e+4,x,y,z)),axis=world(0,0,1)
    tilt+=Math.acos(Math.min(1,Math.abs(axis[1])))*180/Math.PI;area+=L*W*leaf.area;n++
    const o=(k*per+i)*step
    for(let j=0;j<step;j+=3){
      const x=shape.p[j],y=shape.p[j+1],z=shape.p[j+2],v=world(x*W/2,y*L,z*W*.18-y*y*L*.32*curl)
      for(let q=0;q<3;q++)out[o+j+q]=c[q]+v[q]
    }
  }
  return {corners:out,step,index:shape.index,tilt:tilt/n,area,count:n}
}

function raster(view,ax,ay,bx,by,cx,cy){
  const {mask,w,h}=view,x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5))
  const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5))
  const d=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax),s=d<0?-1:1
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const X=x+.5,Y=y+.5
    if(s*((bx-ax)*(Y-ay)-(by-ay)*(X-ax))>=0&&s*((cx-bx)*(Y-by)-(cy-by)*(X-bx))>=0&&s*((ax-cx)*(Y-cy)-(ay-cy)*(X-cx))>=0)mask[y*w+x]=1
  }
}

export function silhouette(tree,leaves,angle,wood=true){
  const w=Math.ceil(38/pixel),h=Math.ceil((tree.height+3)/pixel),view={mask:new Uint8Array(w*h),w,h},c=Math.cos(angle),s=Math.sin(angle)
  const X=(x,z)=>(x*c+z*s)/pixel+w/2,Y=y=>h-(y+.5)/pixel
  const draw=(p,index,o=0)=>{for(let i=0;i<index.length;i+=3){
    const a=o+3*index[i],b=o+3*index[i+1],d=o+3*index[i+2]
    raster(view,X(p[a],p[a+2]),Y(p[a+1]),X(p[b],p[b+2]),Y(p[b+1]),X(p[d],p[d+2]),Y(p[d+1]))
  }}
  if(leaves)for(let o=0;o<leaves.corners.length;o+=leaves.step)draw(leaves.corners,leaves.index,o)
  if(wood)draw(tree.wood[0].position,tree.wood[0].index)
  return view
}
export const covered=v=>v.mask.reduce((a,b)=>a+b,0)*pixel*pixel

// The last column at either end of the atlas looks along +Z and +X.
// Integrate the alpha that is actually stored, in square metres.
export function pictureArea({cover,radius},row=0){
  let sum=0
  for(let y=row*farTile;y<(row+1)*farTile;y++)for(let x=farSize-farTile;x<farSize;x++)
    sum+=cover[4*(y*farSize+x)+3]
  return sum/255*(2*radius/farTile)**2
}

// Distance in pixels to the nearest cell of a kind, with a 3-4 chamfer.
function reach({mask,w,h},kind){
  const d=new Float32Array(w*h)
  for(let i=0;i<w*h;i++)d[i]=mask[i]===kind?0:1e6
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x
    if(x)d[i]=Math.min(d[i],d[i-1]+1);if(y){d[i]=Math.min(d[i],d[i-w]+1);if(x)d[i]=Math.min(d[i],d[i-w-1]+1.4);if(x<w-1)d[i]=Math.min(d[i],d[i-w+1]+1.4)}}
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x
    if(x<w-1)d[i]=Math.min(d[i],d[i+1]+1);if(y<h-1){d[i]=Math.min(d[i],d[i+w]+1);if(x)d[i]=Math.min(d[i],d[i+w-1]+1.4);if(x<w-1)d[i]=Math.min(d[i],d[i+w+1]+1.4)}}
  return d
}

// Sky share inside the closed outline, for the inner half and the rest.
export function openness(view,close=.4/pixel){
  const {mask,w,h}=view,grown=reach(view,1),blob=new Uint8Array(w*h)
  for(let i=0;i<w*h;i++)blob[i]=grown[i]<=close?1:0
  // Outside is what a flood from the frame reaches.
  const out=new Uint8Array(w*h),stack=[0];out[0]=1
  while(stack.length){const i=stack.pop(),x=i%w;for(const j of [x?i-1:-1,x<w-1?i+1:-1,i-w,i+w])if(j>=0&&j<w*h&&!out[j]&&!blob[j]){out[j]=1;stack.push(j)}}
  const depth=reach({mask:out,w,h},1),inside=[]
  for(let i=0;i<w*h;i++)if(depth[i]>close)inside.push(i)
  const mid=Float32Array.from(inside,i=>depth[i]).sort()[inside.length>>1]
  let core=0,coreSky=0,edge=0,edgeSky=0
  for(const i of inside)if(depth[i]>mid){core++;coreSky+=!mask[i]}else{edge++;edgeSky+=!mask[i]}
  return {core:coreSky/core,edge:edgeSky/edge}
}

const main=process.argv[1]?.replaceAll('\\','/').endsWith('canopy-coverage.mjs')
if(main&&process.argv[2]==='edge'){
  const {places,fringe,views}=await import('../lab/stands.js')
  const {terrainOf}=await import('../lab/parkland.js')
  for(const kind of Object.keys(seedsOf)){
    const list=places({scene:'edge',kind}).filter(p=>p.habit===fringe),models=new Map()
    for(const {seed,age} of list)if(!models.has(seed))models.set(seed,growCanopy(kind,{seed,habit:fringe,age,height:heightAt(age),later(){}}))
    const {fraction,longest,below}=edgeCover(list,models)
    console.log(kind,'low slices %',(fraction*100).toFixed(1),'longest opening m',longest,'below ground %',(100*below).toFixed(2))
    if(kind==='beech'){
      const all=places({scene:'edge',kind})
      const grown=new Map(seedsOf[kind].map(seed=>[seed,growCanopy(kind,{seed,later(){}})]))
      const seen=edgeStems(all,p=>(p.age===1?grown:models).get(p.seed),views.edge,terrainOf(all))
      console.log('stem sight lines %',seen.map(t=>(t.seen*100).toFixed(1)).join(' '))
    }
  }
}else if(main&&process.argv[2]==='wood'){
  const {places,stand,views}=await import('../lab/stands.js'),{terrainOf}=await import('../lab/parkland.js')
  const all=places({scene:'wood',kind:'beech'}),list=all.filter(p=>stand.includes(p.habit)),at=terrainOf(all)
  const models=new Map(seedsOf.beech.map((seed,i)=>[seed,growCanopy('beech',{seed,habit:stand[i],later(){}})]))
  console.log(list.length,'upper stems, central hectare cover',roof(list,models,[0,0]).cover.toFixed(4))
  for(const share of [1,.25,.125]){
    const {areas,thirds}=woodGaps(list,models,at,share,views.wood)
    console.log(share,'of shoots, light patches',areas.length,'at least .125 m²',areas.filter(x=>x>=.125).length,'largest m²',areas[0],'lit samples left/centre/right',thirds.join('/'))
  }
}else if(main&&process.argv[2]==='sides'){
  const {jobs}=await import('../src/canopy/prepare.js')
  const fmt=x=>x.toFixed(2)
  for(const kind of process.argv.length>3?process.argv.slice(3):['beech','lime','hornbeam']){
    const sheet=jobs.pictures({kind}).sheet
    for(const seed of seedsOf[kind]){
      const tree=growCanopy(kind,{seed,later(){}})
      const {cover,gap,baseRadius,topRadius,falls}=crownSides(tree,sheet)
      console.log(kind,seed,'P01',fmt(crownProfile(tree).base),'side cover',cover.map(fmt).join('/'),'hole m²',fmt(gap),
        'radii',fmt(baseRadius),fmt(topRadius),'drops m',falls.sort((a,b)=>b-a).slice(0,5).map(fmt).join('/'))
    }
  }
}else if(main&&process.argv[2]==='crown'){
  const kind=process.argv[3]??'oak',seed=Number(process.argv[4]??seedsOf[kind][0])
  const tree=growCanopy(kind,{seed}),angles=[0,-Math.PI/2],fmt=n=>n.toFixed(2)
  for(const [i,share] of [1,.5,.25,.125].entries()){
    const leaves=leafCorners(tree,share,foliage[kind].cover[i])
    const views=angles.map(a=>silhouette(tree,leaves,a))
    console.log(kind,seed,'shoot share',share,'area m²',views.map(covered).map(fmt).join(' / '))
    if(i===0)console.log('sky in the core %',views.map(v=>fmt(openness(v).core*100)).join(' / '))
  }
  const {jobs}=await import('../src/canopy/prepare.js')
  const pic=jobs.far({tree,sheet:jobs.pictures({kind}).sheet})
  console.log('whole-tree chart m²',fmt(pictureArea(pic)),'/',fmt(pictureArea(pic,grid-1)))
}else if(main&&process.argv[2]==='profile'){
  const avenue=process.argv[3]==='avenue',kind=avenue?'lime':process.argv[3]??'oak'
  const {row}=await import('../lab/stands.js')
  for(const [i,seed] of seedsOf[kind].entries()){
    const tree=growCanopy(kind,{seed,habit:avenue?row[i]:undefined}),{bands,limbs,loads,bare,base,top,inside}=crownProfile(tree)
    console.log(kind,seed,'shoots per 2 m',bands.join(' '),'P01–99',base.toFixed(2),top.toFixed(2),'inside %',(inside*100).toFixed(1),'forks',limbs.map(x=>x.toFixed(2)).join(' '),'leafy nodes per limb',loads.join(' '),'bare live tips',bare,'wood triangles',tree.wood.map(w=>w.index.length/3).join(' '))
  }
}else if(main){
  const kind=process.argv[2]??'oak',seeds=Number(process.argv[3]??3),sides=[0,1,2,3].map(i=>i*Math.PI/4),sum=[1,0,0,0]
  for(let seed=1;seed<=seeds;seed++){
    const tree=growCanopy(kind,{seed}),full=leafCorners(tree,1,1),views=sides.map(a=>silhouette(tree,full,a)),target=views.reduce((s,v)=>s+covered(v),0)/4
    const gaps=views.map(v=>openness(v)),mean=k=>gaps.reduce((s,g)=>s+g[k],0)/4
    console.log(`seed ${seed}: ${full.count} leaves, ${full.area.toFixed(0)} m2, mean tilt ${full.tilt.toFixed(1)}, covers ${target.toFixed(1)} m2, sky in the core ${(100*mean('core')).toFixed(1)} %, at the edge ${(100*mean('edge')).toFixed(1)} %`)
    if(seed===1&&process.argv[4]){const v=views[0];writeFileSync(process.argv[4],Buffer.concat([Buffer.from(`P5 ${v.w} ${v.h} 255\n`),Buffer.from(v.mask.map(m=>m?20:235))]))}
    for(let b=1;b<4;b++){
      let low=1,high=2**(b*.5)*1.3
      for(let i=0;i<7;i++){
        const size=(low+high)/2,leaves=leafCorners(tree,2**-b,size)
        if(sides.reduce((s,a)=>s+covered(silhouette(tree,leaves,a)),0)/4<target)low=size;else high=size
      }
      sum[b]+=(low+high)/2/seeds
    }
  }
  console.log('cover:['+sum.map(v=>v.toFixed(2)).join(',')+']  square root rule: '+sum.map((_,b)=>(2**(b/2)).toFixed(2)).join(', '))
}
