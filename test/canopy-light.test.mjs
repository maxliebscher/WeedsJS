import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {foliage} from '../src/canopy/habits.js'
import {leafSlots,slots,shootVariants,variantCount} from '../src/canopy/shoots.js'
import {bladePoint,leafFinish,margin,veinChart} from '../src/canopy/lamina.js'
import {sinus} from '../src/canopy/blades.js'
import {columns,shootPictures,views,tile} from '../src/canopy/pictures.js'
import {farTile,farSize,treePictures} from '../src/canopy/impostor.js'
import {shade,bladeFinish} from '../scripts/canopy-close.mjs'

const fract=x=>x-Math.floor(x)
const around=(angle,y)=>new Vector3(Math.cos(angle),y,Math.sin(angle)).normalize()
// Rotate the shoot plane to horizontal. Hold the crown exposure and seed
// fixed: only compare light on the leaves, not gaps, wood or cast shadows.
const poses=Array.from({length:variantCount},(_,v)=>new Quaternion().setFromAxisAngle(new Vector3(0,1,0),v*2.399963)
  .multiply(new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.PI/2)))
const distances=[.3,2,5,12,100]
function sample(kind,number,distance){
  const h=fract(number+.31)
  return {kind,f:foliage[kind],number,h,sky:.78,direct:.9,tint:.8+.4*h,distance,
    grain:distance*.0005,near:+(distance<4),chart:veinChart(kind)}
}

function meshes(kind,{data}){
  const points=[]
  for(let v=0;v<variantCount;v++)for(let i=0;i<leafSlots;i++){
    const j=(v*slots+i)*12,L=data[j+8],W=data[j+9],curl=data[j+10]
    if(!L)continue
    const q=poses[v].clone().multiply(new Quaternion().fromArray(data,j+4))
    const at=(x,y)=>new Vector3(x,y,1).normalize().applyQuaternion(q)
    const materials=distances.slice(0,3).map(d=>sample(kind,data[j+11],d))
    for(const m of materials)m.across=new Vector3(1,0,0).applyQuaternion(q)
    const {f,h}=materials[0]
    for(let k=0;k<10;k++){
      const x=2*fract(k*.618+i*.387)-1,y=fract(k*.37+i*.832+v*.184)
      if(margin(f,kind,x,y,h)<0)continue
      const t=y-(f.cordate?sinus:0),p=bladePoint(x,t,L,W,curl,h)
      const flat=at(-leafFinish.slope*x,.64*t*curl),normals=[at(p.dx,p.dy),flat,flat]
      points.push({x,y,area:L*W,materials,normals})
    }
  }
  return points
}

// Decode actual coverage-weighted normals and leaf numbers. No RGB is
// stored in the atlas. The whole-tree pass reuses the same leaf optics.
function cards(kind,sheet,V){
  const points=[]
  for(let v=0;v<variantCount;v++){
    const pose=poses[v],fit=views.map(w=>new Vector3(...w).applyQuaternion(pose).dot(V))
    const view=fit.indexOf(Math.max(...fit))
    const frame=v*views.length+view,x0=frame%columns*tile,y0=Math.floor(frame/columns)*tile
    for(let y=0;y<tile;y+=4)for(let x=0;x<tile;x+=4){
      const j=((y+y0)*sheet.width+x+x0)*4,a=sheet.normal,c=sheet.cover[j+3]
      if(!c||sheet.cover[j])continue
      const N=new Vector3(a[j]-128,a[j+1]-128,a[j+2]-128).normalize().applyQuaternion(pose)
      const materials=[sample(kind,a[j+3]/c,12)]
      const area=c*sheet.frames[4*frame+2]*sheet.frames[4*frame+3]
      points.push({x:0,y:0,area,materials,normals:[N]})
    }
  }
  return points
}

// Bake the same eight sprays through the whole-tree atlas. Rotate the
// fixture into its central view and undo that rotation on the normal;
// this isolates filtering from changes in the visible population.
function distant(kind,sheet,V){
  const packets=new Float32Array(12*variantCount),up=new Vector3(0,1,0)
  const rotation=new Quaternion().setFromUnitVectors(V,up),points=[]
  poses.forEach((pose,v)=>{
    packets.set([(v%3-1)*1.5,2.5,(Math.floor(v/3)-1)*1.5,1,...rotation.clone().multiply(pose).toArray(),v],12*v)
  })
  const tree={packets,count:variantCount,height:5,volume:{low:[0,0,0],size:0},wood:[null,null,{index:[]}]}
  const {cover,normal}=treePictures(tree,sheet,{rows:[3,4]})
  rotation.invert()
  for(let y=0;y<farTile;y++)for(let x=3*farTile;x<4*farTile;x++){
    const j=4*(y*farSize+x),a=cover[j+3]
    if(!a||cover[j])continue
    const N=new Vector3(normal[j]-128,normal[j+1]-128,normal[j+2]-128).normalize().applyQuaternion(rotation)
    points.push({x:0,y:0,area:a,materials:[sample(kind,normal[j+3]/a,100)],normals:[N]})
  }
  return points
}

function means(points,V,L,mesh){
  const sums=points[0].materials.map(()=>[0,0,0,0])
  for(const {x,y,materials,normals,area} of points)for(let i=0;i<sums.length;i++){
    const N=normals[i],cos=N.dot(V),weight=mesh?area*Math.abs(cos):area
    const rgb=shade(materials[i],null,N.clone(),V,x,y,1,cos>0,L)
    for(let j=0;j<3;j++)sums[i][j]+=rgb[j]*weight
    sums[i][3]+=weight
  }
  return sums.map(s=>s.slice(0,3).map(v=>v/s[3]))
}
for(const [kind,f] of Object.entries(foliage))test(kind+' leaf light: each linear RGB channel within 5% of close',t=>{
  const shoots=shootVariants(f),sheet=shootPictures(shoots,f),points=meshes(kind,shoots)
  const worst=distances.map(()=>0)
  for(let i=0;i<8;i++)for(const side of [-1,1]){
    const angle=i*Math.PI/4,V=around(angle,side*1.2),pixels=cards(kind,sheet,V),far=distant(kind,sheet,V)
    for(const turn of [0,Math.PI/2,Math.PI]){
      const L=around(angle+turn,1.1)
      const rgb=[...means(points,V,L,true),...means(pixels,V,L,false),...means(far,V,L,false)]
      rgb.forEach((c,k)=>c.forEach((v,j)=>{worst[k]=Math.max(worst[k],Math.abs(v/rgb[0][j]-1))}))
    }
  }
  const report=worst.map((v,i)=>distances[i]+' m: '+(100*v).toFixed(2)+'%').join(', ')
  t.diagnostic(report)
  assert.ok(Math.max(...worst)<=.05,report)
})

test('only isolated blades can flash even when all normals face the half-vector',()=>{
  for(const f of Object.values(foliage)){
    const {data}=shootVariants(f)
    for(const d of distances)for(let v=0;v<variantCount;v++){
      let bright=0,live=0
      for(let i=0;i<leafSlots;i++){
        const j=12*(v*slots+i)
        if(!data[j+8])continue
        const {rough,strength}=bladeFinish(d,true,1,f.gloss,.5,data[j+11],d*.0005)
        // At normal incidence, compare the GGX peak to green Lambert.
        if(.04*strength/(4*rough**4)>f.face[1])bright++
        live++
      }
      assert.ok(bright<live*.1)
    }
  }
})

test('lime has two unequal basal ears, a sinus at the stalk and a short point',()=>{
  const f=foliage.lime
  assert.deepEqual(f.length,[.06,.09]);assert.equal(f.width,1)
  for(const h of [.1,.3,.7])for(const refine of [0,1]){
    const inside=(x,y)=>margin(f,'lime',x,y,h,refine)>=0
    assert.ok(!inside(0,.12)&&inside(0,sinus))
    assert.ok(inside(-.42,.03)&&!inside(.42,.03)&&inside(.42,.1))
    for(const side of [-1,1])assert.ok(inside(.38*side,.87)&&!inside(.16*side,.94))
  }
})
