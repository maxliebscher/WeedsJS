// Count the lab's actual index ranges and instance counts, without a renderer.
// node --max-old-space-size=2500 scripts/canopy-budget.mjs [--check] [--fill] [wood|avenue|grove|one|edge]
// node --max-old-space-size=2500 scripts/canopy-budget.mjs --levels [oak|beech|lime|hornbeam]
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {unpack} from '../lab/packed.js'
import {ridgeProfiles} from '../lab/ridge.js'
import {pathToFileURL} from 'node:url'
import {Frustum,Matrix4,PerspectiveCamera,Scene,Vector3} from 'three/webgpu'
import {canopySteps} from '../src/canopy/forest.js'
import {treeLight} from '../src/canopy/light.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {foliage} from '../src/canopy/habits.js'
import {shootPictures,tile,columns,viewCount,cardEdge} from '../src/canopy/pictures.js'
import {emptyCharts} from '../src/canopy/early.js'
import {pictureBounds} from '../src/canopy/impostor.js'
import {growCanopy,heightAt,packetCount} from '../src/canopy/tree.js'
import {places,views,shade,lane,ridge,deeper,detail,woodLitter} from '../lab/stands.js'
import {land,terrainOf,meadow,createParkland,trackSun,forestBed,bedCounts} from '../lab/parkland.js'

// The chart pixels never enter the choice of a level. Use their real bounds.
export function countCanopy(trees,rows,options,inspect){
  const models=trees.map(t=>({...t,far:{...pictureBounds(t),normal:new Uint8Array(64),cover:new Uint8Array(64)}}))
  const steps=canopySteps(models,rows,{...options,bark:emptyCharts(trees),farSheet:4})
  for(;;){
    const {value,done}=steps.next()
    if(done)return value
    if(value?.isDataTexture)inspect?.(value.image.data)
  }
}

// Estimate alpha work in screen equivalents before the depth test. Integrate
// the actual cropped frame and alpha channel for each shoot variant over its
// 20 views. Weight by projected size, count in-frame centres only. This is
// independent of overdraw removed by the driver or the arrangement of holes.
const areaPerKind=new Map()
function cardAreas(t){
  if(areaPerKind.has(t.kind))return areaPerKind.get(t.kind)
  const {frames,skew,cover,width}=shootPictures(t.shoots,foliage[t.kind],{fine:1}),area=[]
  for(let i=0;i<frames.length/4;i++){
    const x=i%columns*tile,y=Math.floor(i/columns)*tile,variant=Math.floor(i/viewCount)
    const j=4*i,det=skew[j]*skew[j+3]-skew[j+1]*skew[j+2]
    const amount=4*frames[j+2]*frames[j+3]*det/viewCount
    let alpha=0
    for(let b=y;b<y+tile;b++)for(let a=x;a<x+tile;a++)alpha+=cover[4*(b*width+a)+3]
    const pair=area[variant]??={frame:0,ink:0}
    pair.frame+=amount*cardEdge(tile)**2;pair.ink+=amount*alpha/(255*tile*tile)
  }
  areaPerKind.set(t.kind,area)
  return area
}

// Approximate the ridge at the centre depth of each cropped quad. Use
// actual summer coverage, ignoring early Z and the terrain in front.
function ridgeFill(camera,wood){
  const bytes=gunzipSync(readFileSync(new URL('../lab/ridge.bin',import.meta.url)))
  const {pixels,views,tile}=unpack(Uint8Array.from(bytes).buffer).get('ridge')
  const cover=views.map(({cut},i)=>{
    let a=0
    for(let j=0;j<tile*tile;j++)a+=pixels[(i*tile*tile+j)*4+3]
    return a/(255*tile*tile*cut[2]*cut[3])
  })
  let frames=0,ink=0
  const p=new Vector3(),m=camera.projectionMatrix.elements
  for(const {root,width,height,id} of ridgeProfiles(views,wood,land)){
    p.fromArray(root).applyMatrix4(camera.matrixWorldInverse)
    const depth=-p.z
    if(depth<=0)continue
    p.applyMatrix4(camera.projectionMatrix)
    if(Math.max(Math.abs(p.x),Math.abs(p.y))>1)continue
    const a=width*height*m[0]*m[5]/(depth*depth)
    frames+=a;ink+=a*cover[id]
  }
  return {frames:+frames.toFixed(2),ink:+ink.toFixed(2)}
}

function fillOf(stand,camera,data){
  const clip=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const p=camera.projectionMatrix.elements,focal=p[0]*p[5]*.25,point=new Vector3()
  let frames=0,ink=0
  for(const m of stand.group.children){
    const {first,per}=m.userData
    if(!per||!m.visible||!m.layers.test(camera.layers))continue
    for(let row=0;row<m.geometry.instanceCount/per;row++){
      const j=12*(row+first),t=stand.trees[data[j+7]],areas=cardAreas(t),q=t.packets
      const scale=data[j+3],c=data[j+4],s=data[j+5],tall=data[j+6],limit=data[j+11]*packetCount
      const fade=Math.max(1,limit*.04),near=.72*stand.near*Math.min(1,scale)
      for(let k=0;k<Math.min(t.count,per,limit+fade);k++){
        const i=12*k,x=q[i],y=q[i+1],z=q[i+2]
        point.set(data[j]+(x*c+z*s)*scale,data[j+1]+y*scale*tall,data[j+2]+(z*c-x*s)*scale)
        if(point.distanceToSquared(camera.position)<near*near)continue
        const w=clip.elements,d=w[3]*point.x+w[7]*point.y+w[11]*point.z+w[15]
        if(d<=.1)continue
        point.applyMatrix4(clip)
        if(Math.max(Math.abs(point.x),Math.abs(point.y))>1)continue
        const r=q[i+3]*data[j+10]*scale*Math.min(1,1+(limit-k)/fade)
        const a=areas[q[i+8]],f=focal*r*r*tall/(d*d)
        frames+=a.frame*f;ink+=a.ink*f
      }
    }
  }
  return {frames:+frames.toFixed(2),ink:+ink.toFixed(2)}
}

const triangles=g=>Math.min(g.index.count,g.drawRange.count)/3*g.instanceCount
// Same lens as the lab, through 4x zoom. Count a simultaneous redraw in
// both the shared and separate caster paths. Include the first frame and
// the season with the maximum number of leaves on the ground.
export function atHundred(tree){
  const camera=new PerspectiveCamera(46,16/9,.1,1000),light=treeLight('day',{reach:120})
  const sun=trackSun(light)(0,0,0,.3,tree)
  camera.position.set(0,1.7,100);camera.lookAt(0,9,0)
  let colour=0,total=0
  for(const shadowLayer of [0,1]){
    const stand=countCanopy([tree],[{at:[0,0,0],scale:1.08}],{far:false,shadowLayer})
    for(const season of [1,2,2.6,3])for(const zoom of [1,4]){
      camera.zoom=zoom;camera.updateProjectionMatrix();stand.season=season
      const info=stand.update(camera,0,undefined,1440,shadowLayer?sun:null)
      let n=0,s=0
      for(const mesh of stand.group.children)if(mesh.visible){
        const t=triangles(mesh.geometry)
        if(mesh.layers.test(camera.layers))n+=t
        if(mesh.castShadow)s+=t
      }
      if(n!==info.triangles||s!==info.shadowTriangles)throw new Error('Uncounted triangles at 100 m')
      colour=Math.max(colour,n);total=Math.max(total,n+s)
    }
    stand.dispose()
  }
  return {colour,total}
}

function treesIn(list,camera,options,cache,sun,fill){
  const trees=[],rows=[]
  for(const p of list){
    const {kind,seed,age=1,habit}=p,key=JSON.stringify([kind,seed,age,habit])
    if(!cache.has(key)){
      const {nodes,...tree}=growCanopy(kind,{seed,age,habit,height:heightAt(age)})
      cache.set(key,tree)
    }
    const model=cache.get(key)
    let tree=trees.indexOf(model)
    if(tree<0)tree=trees.push(model)-1
    rows.push({...p,tree})
  }
  let data
  const stand=countCanopy(trees,rows,options,d=>{data=d})
  stand.update(camera,0,undefined,1440,sun) // exclude first-use upload draws
  const info=stand.update(camera,0,undefined,1440,sun)
  const levels=[0,0,0,0],wood=[0,0,0,0]
  let leaves=0,shadow=0,submitted=0
  for(const mesh of stand.group.children)if(mesh.visible){
    const g=mesh.geometry,n=triangles(g)
    if(mesh.castShadow)shadow+=n
    if(!mesh.layers.test(camera.layers))continue
    submitted+=n
    if(g.attributes.link)leaves+=n
    if(g.attributes.bough){
      const level=trees.flatMap(t=>t.wood).findIndex(w=>w?.index===g.index.array)%4
      levels[level]+=g.instanceCount;wood[level]+=n
    }
  }
  if(submitted!==info.triangles||shadow!==info.shadowTriangles)throw new Error('Draw ranges disagree with the canopy counters')
  const screens=fill?fillOf(stand,camera,data):undefined
  stand.dispose()
  return {levels,wood,leaves,twigTriangles:info.twigTriangles,screens,covered:info.covered,cards:2*info.shoots,impostors:2*info.far,colour:info.triangles,shadow}
}

export function budget(scene,cache=new Map(),fill=false){
  const kind={wood:'beech',avenue:'lime',grove:'oak',one:'oak',edge:'beech'}[scene]
  if(!kind)throw new RangeError('Unknown scene '+scene)
  const list=places({scene,kind}),at=terrainOf(list),[x,y,z,a,b,c]=views[scene]
  for(const p of list)p.at[1]+=at(p.at[0],p.at[2])
  const more=scene==='wood'?deeper(list):[]
  for(const p of more)p.at[1]+=land(p.at[0],p.at[2])
  const camera=new PerspectiveCamera(46,16/9,.1,4000)
  camera.position.set(x,y+at(x,z),z);camera.lookAt(a,b+at(a,c),c);camera.updateMatrixWorld()
  const grass=meadow(list,at,shade[scene],scene==='avenue'?lane:null)
  grass.update(camera,0,.3)
  const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  const blades=[0,0,0]
  for(const mesh of grass.group.children)if(mesh.visible&&frustum.intersectsObject(mesh)){
    const g=mesh.geometry
    blades[g.drawRange.count/3===56?0:g.drawRange.count/3===28?1:2]+=triangles(g)
  }
  grass.dispose()
  const season=scene==='edge'?2:1
  const park=createParkland({renderer:{},scene:new Scene(),camera})
  const light=park.setLight(({wood:'haze',avenue:'evening',grove:'evening'})[scene]??'day',{north:scene==='avenue'?40:0})
  const aim=new Vector3(a,b+at(a,c),c)
  const ahead=camera.getWorldDirection(new Vector3()).setY(0).normalize().multiplyScalar(Math.min(40,camera.position.distanceTo(aim))).add(camera.position)
  const sun=light.track(ahead.x,at(ahead.x,ahead.z),ahead.z,.3,list)
  const near=treesIn(list,camera,{season,...detail(scene)},cache,sun,fill)
  const far=more.length?treesIn(more,camera,{season,...detail(scene,true)},cache,null,fill):
    {colour:0,shadow:0,impostors:0,screens:fill?{frames:0,ink:0}:undefined}
  far.ridge=2*ridge(scene==='wood').length
  far.colour+=far.ridge;far.impostors+=far.ridge
  if(fill){
    far.ridgeScreens=ridgeFill(camera,scene==='wood')
    for(const k of ['frames','ink'])far.screens[k]=+(far.screens[k]+far.ridgeScreens[k]).toFixed(2)
  }
  const colour=near.colour+far.colour+blades.reduce((a,b)=>a+b),shadow=near.shadow+far.shadow
  const result={scene,blades,near,far,colour,shadow}
  if(scene==='wood'&&fill){
    const bed=forestBed(woodLitter(kind),{},at)
    bed.update(camera,0)
    result.bed=bedCounts(bed,camera,sun)
    result.withBed={colour:colour+result.bed.triangles,shadow:shadow+result.bed.shadowTriangles}
    bed.dispose()
  }
  return result
}

// Regression ceilings in thousands of triangles, followed by the projected
// area of all shoot cards in screen equivalents. Keep the bed independent.
const ceilings={
  wood:  [290, 20,760,235,725,22],
  avenue:[250,340,320, 12,285,23],
  grove: [225,540,320,  4,255,13],
  one:   [ 22,325, 22, 20, 44,3.5],
  edge:  [370,425,505, 32,325,24]
}
function check({scene,near,far,blades,shadow,bed}){
  const sum=a=>a.reduce((s,n)=>s+n,0),limits=ceilings[scene]
  const parts={wood:sum(near.wood),blades:sum(blades),foliage:near.cards+near.leaves+near.impostors,background:far.colour,shadow}
  for(const [i,[name,n]] of Object.entries(parts).entries()){
    const cap=limits[i]*1000
    if(!(n>0&&n<=cap))throw new Error(scene+' '+name+' '+n+' outside 1–'+cap)
  }
  if(near.screens&&!(near.screens.frames+far.screens.frames<=limits[5]))throw new Error(scene+' excess card area')
  if(bed&&!(bed.triangles<=170000&&bed.shadowTriangles<=150000))throw new Error('Forest bed over budget')
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(process.argv[2]==='--levels'){
    for(const kind of process.argv.length>3?process.argv.slice(3):Object.keys(seedsOf))for(const seed of seedsOf[kind]){
      const tree=growCanopy(kind,{seed}),{colour,total}=atHundred(tree)
      console.log(kind,seed,'wood',tree.wood.map(w=>w.index.length/3).join(' '),'100 m colour',colour,'with redraw',total)
      if(total>12000)throw new Error(kind+' '+seed+' over budget')
    }
  }else{
    const cache=new Map(),args=process.argv.slice(2),scenes=args.filter(s=>s!=='--fill'&&s!=='--check')
    for(const scene of scenes.length?scenes:Object.keys(ceilings)){
      const result=budget(scene,cache,args.includes('--fill'))
      console.log(JSON.stringify(result))
      if(args.includes('--check'))check(result)
    }
  }
}
