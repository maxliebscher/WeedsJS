import {bar,drawn,piece,pictureHeight} from './bar.js'
import * as T from 'three/webgpu'
import {agxToneMapping} from 'three/tsl'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {plantTrees,oakSeeds} from '../src/canopy/index.js'
import {plantBatch} from '../src/canopy/plant.js'
import {treeName} from '../src/canopy/prepare.js'
import {unzip} from './packed.js'
import {showOpening} from './opening.js'
import {detailView,inspect} from './close-view.js'
import {measuring,passTimes,showPasses} from './pass-times.js'
import {createParkland,land,terrainOf} from './parkland.js'
import {createRidge} from './ridge.js'
import {places,deeper,shade,lane,views,detail,woodLitter} from './stands.js'

const began=performance.now()
// Measure from navigation, including imports and renderer startup. A long
// main-thread task and a gap in animation frames are different signals.
const marks=window.marks={start:performance.getEntriesByType('navigation')[0]?.startTime??began,module:began,gaps:[],longTasks:[]}
function recordTasks(entries){
  for(const entry of entries)if(entry.duration>50)marks.longTasks.push([Math.round(entry.startTime),Math.round(entry.duration)])
}
const tasks=window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')?
  new PerformanceObserver(list=>recordTasks(list.getEntries())):null
tasks?.observe({type:'longtask',buffered:true})
// Every field of the form is also a query parameter, so a view can be shared.
// Pictures may set the camera as well: ?x&y&z for the eye, lx&ly&lz for its aim, fov and size=2560x1440.
const form=document.querySelector('form'),status=document.querySelector('output'),query=new URLSearchParams(location.search),panel=document.querySelector('details')
// A direct wood link uses the packed beech preset. An explicit species wins.
if(query.get('scene')==='wood'&&!query.has('kind'))query.set('kind','beech')
for(const field of form.elements)if(field.name&&query.has(field.name))field.value=query.get(field.name)
let inspection=['twig','limb'].includes(query.get('view'))?query.get('view'):null
if(inspection&&!query.has('wind'))form.elements.wind.value='0'
const value=name=>form.elements[name].value,num=(k,d)=>query.has(k)?Number(query.get(k)):d
// Only fetch the fixed seed when it can be used. Keep it compressed in the
// demo and let a failed or unsupported decompression fall back to growth.
const packed=url=>fetch(url).then(r=>r.ok?unzip(r):new Map()).catch(()=>new Map())
let start,woodPack
const firstWood=()=>woodPack??=packed(new URL('./wood.bin',import.meta.url))
const firstOak=()=>start??=packed(new URL('./start.bin',import.meta.url))
const startKey=treeName('tree','oak',oakSeeds[0])
function packedView(){
  if(value('seed')!=='1'||Number(value('age'))!==1)return null
  if(value('scene')==='one'&&value('kind')==='oak')return firstOak()
  if(value('scene')==='wood'&&value('kind')==='beech')return firstWood()
  return null
}
// Start decoding in parallel with renderer initialisation.
let firstView=packedView()
const atlas=fetch(new URL('./ridge.bin',import.meta.url)).then(unzip).then(data=>data.get('ridge'))
atlas.catch(()=>{})
if(query.has('bare')){
  document.body.style.setProperty('--rail','0px')
  form.hidden=status.hidden=true
}

const {uncapped,gpu}=measuring(query)
const renderer=new T.WebGPURenderer({antialias:true,trackTimestamp:gpu,alpha:false,forceWebGL:query.get('backend')==='webgl2',powerPreference:'high-performance'})
await renderer.init()

document.body.prepend(renderer.domElement)
// Keeps the colours of leaves and sky as calm as a camera would, with a little
// more contrast than the plain curve.
renderer.library.addToneMapping((c,e)=>agxToneMapping(c,e).pow(1.28).mul(1.1),T.CustomToneMapping)
renderer.toneMapping=T.CustomToneMapping
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
const scene=new T.Scene(),camera=new T.PerspectiveCamera(num('fov',46),1,.1,4000),controls=new OrbitControls(camera,renderer.domElement)
Object.assign(controls,{maxPolarAngle:1.75,minDistance:1.5,maxDistance:200,enableDamping:true})
const park=createParkland({renderer,scene,camera})
let meter=null
if(gpu){
  const table=document.getElementById('gpu')
  table.hidden=false;document.getElementById('counts').open=true
  if(!query.has('bare'))panel.open=true
  meter=passTimes(renderer,scene,camera,(rows,message)=>showPasses(table,rows,message))
}

let visibleTurn=-1
let trees=null,preview=null,far=null,horizon=null,turn=0,soon=0,dirty=true,resting=false
controls.addEventListener('change',()=>{dirty=true})
// Warm-up draws share the capped animation loop with visible trees.
const pending=[]
const drawFrame=draw=>new Promise((resolve,reject)=>{
  pending.push(()=>{try{draw();resolve()}catch(error){reject(error)}})
})
// The skyline has no dependency on the growth workers or the fine meshes.
async function showRidge(mine,wood){
  if(horizon?.wood===wood)return
  const charts=await atlas
  if(mine!==turn)return
  const hills=createRidge(charts,wood,land)
  try{await renderer.compileAsync(hills.mesh,camera,scene)}
  catch(e){hills.dispose();throw e}
  if(mine!==turn)return hills.dispose()
  horizon?.dispose()
  horizon=hills;horizon.wood=wood
  horizon.light(park.light);horizon.season=Number(value('season'))
  scene.add(horizon.mesh);dirty=true
  marks.ridge=performance.now()
}
// The packed wood still needs texture uploads and several warm draws.
// Do those during the autumn shot. warm() only submits spare instances;
// detach the finished group until the actual cut.
let nextWood
function prepareWood(){
  if(nextWood||query.has('bare')||query.has('size'))return
  nextWood=firstWood().then(async data=>{
    if(!data.size)return
    const list=places({scene:'wood',kind:'beech',age:1,first:0,turn:num('turn',0)})
    const at=terrainOf(list)
    for(const p of list)p.at[1]+=at(p.at[0],p.at[2])
    const stand=await showOpening(list,data,detail('wood'),{renderer,scene,camera,drawFrame})
    stand?.group.removeFromParent()
    return stand
  }).catch(error=>console.warn('Wood preview unavailable',error))
}
async function openFirst(mine,list,cost,stage,opening){
  const data=await opening
  if(mine!==turn||!data?.size)return
  const prepared=opening===woodPack&&nextWood
  if(prepared)nextWood=null
  const stand=prepared?await prepared:await showOpening(list,data,cost,stage)
  if(!stand)return
  if(mine!==turn)return stand.dispose()
  if(prepared)scene.add(stand.group)
  // A return to either preset from the controls gets the same quick path.
  far?.dispose();far=null
  trees?.dispose();trees=null
  preview?.dispose()
  visibleTurn=mine
  preview=stand;stand.light(park.light);stand.season=Number(value('season'))
  // Show the real stand before launching a pool or compiling grass.
  await drawFrame(()=>renderer.render(scene,camera))
  await new Promise(requestAnimationFrame)
}
// The oak and wood have packed openings. For the avenue, prepare one
// detached stand with a small crew once the wood has finished growing.
let avenue
function prepareAvenue(){
  if(avenue||query.has('bare')||query.has('size'))return
  const list=places({scene:'avenue',kind:'lime',age:1,first:0,turn:num('turn',0)})
  avenue=plantBatch(list,{...detail('avenue'),threads:2,season:.8}).catch(error=>{
    console.warn('Avenue preview unavailable',error)
    return null
  })
}
async function plant(useAvenue=false){
  const mine=++turn,where=value('scene'),list=places({scene:where,kind:value('kind'),age:Number(value('age')),first:value('seed')-1,turn:num('turn',0)}),site={where,roof:{wood:1,edge:2}[where]??0,bare:shade[where],path:where==='avenue'?lane:null,season:Number(value('season')),litter:where==='wood'?woodLitter(value('kind')):null}
  document.body.dataset.ready='0'
  status.textContent='Growing trees…'
  park.place(list)
  const skyline=showRidge(mine,where==='wood').catch(e=>console.warn('Ridge unavailable',e))
  const cost=detail(where),stage={renderer,scene,camera,drawFrame}
  const opening=mine===1?firstView:packedView()
  firstView=null
  const early=opening?openFirst(mine,list,cost,stage,opening).catch(e=>console.warn('Growing from seed',e)):null
  const fields=park.lay(list,{...site,after:early})
  fields.catch(()=>{})
  if(early)await early
  if(mine!==turn)return
  park.startSky()
  const prepared=async name=>name===startKey?(await firstOak()).get(name):undefined
  const shared=where==='wood'?new Map():null
  const grow=()=>plantBatch(list,{...cost,budget:num('budget',cost.budget),season:site.season,prepared,stage},shared)
  const waiting=useAvenue&&avenue
  if(waiting)avenue=null
  const growing=waiting?waiting.then(stand=>stand??grow()):grow()
  growing.catch(()=>{})
  const ground=await fields
  const next=await growing
  if(mine!==turn)return next.dispose()
  marks.grown=performance.now()
  far?.dispose();far=null
  preview?.dispose();preview=null
  if(waiting&&!next.group.parent)scene.add(next.group)
  visibleTurn=mine
  trees?.dispose();trees=next;next.season=Number(value('season'));marks.trees=performance.now()
  status.textContent='Drag to look around, scroll to walk closer'
  await ground?.mown
  await next.complete
  if(mine!==turn)return
  marks.detail=performance.now()
  if(inspection&&where==='one'){
    const initial=inspection==='limb'?3:.3,d=num('distance',initial)
    const distance=Number.isFinite(d)?Math.min(8,Math.max(.15,d)):initial
    const shot=detailView(next.trees[0],inspection,list[0],distance)
    inspect(camera,controls,shot,num('fov',shot.fov));dirty=true
  }
  if(where==='wood'){
    const more=deeper(list);park.settle(more)
    const wood=await plantTrees(more,{...detail(where,true),prepared:key=>shared.get(key),season:Number(value('season')),stage:{renderer,scene,camera,drawFrame}})
    if(mine!==turn)return wood.dispose()
    far=wood;far.season=Number(value('season'));await far.complete
  }
  await skyline
  if(mine!==turn)return
  await park.finish(site)
  if(mine!==turn)return
  // Include first use of the final materials and the last uploads. This
  // goes through the normal draw slot and never adds a second scene render.
  await drawFrame(()=>renderer.render(scene,camera))
  await new Promise(requestAnimationFrame)
  if(mine!==turn)return
  marks.setting=performance.now()
  if(tasks){recordTasks(tasks.takeRecords());tasks.disconnect()}
  document.body.dataset.ready='1'
  if(where==='wood'&&value('kind')==='beech'&&!location.search)prepareAvenue()
}
// Under a closed roof of leaves the eye opens up.
function light(){
  const avenue=value('scene')==='avenue'
  park.setLight(value('light'),{bright:{wood:2.3,avenue:1.1}[value('scene')]??1,north:num('north',avenue?40:0),avenue:avenue&&value('kind')==='lime'})
  horizon?.light(park.light);preview?.light(park.light)
}
function look(){
  if(inspection){controls.minDistance=1.5;controls.maxPolarAngle=1.75;camera.near=.1;camera.fov=num('fov',46);camera.updateProjectionMatrix()}
  const v=value('scene')==='one'&&value('light')==='evening'?[29,1.7,17,0,7.4,0]:views[value('scene')]
  camera.position.set(num('x',v[0]),0,num('z',v[2]));controls.target.set(num('lx',v[3]),num('ly',v[4])+park.heightAt(num('lx',v[3]),num('lz',v[5])),num('lz',v[5]))
  camera.position.y=park.heightAt(camera.position.x,camera.position.z)+num('y',v[1]);controls.update()
}
function resize(){
  dirty=true
  const [w,h]=query.get('size')?.split('x').map(Number)??[innerWidth,pictureHeight()]
  renderer.setPixelRatio(query.has('size')?1:Math.min(devicePixelRatio,1.5));renderer.setSize(w,h)
  camera.aspect=w/h
  if(!inspection&&!query.has('fov'))camera.fov=Math.min(78,46/Math.min(1,camera.aspect*1.26))
  camera.updateProjectionMatrix()
}
form.addEventListener('submit',e=>e.preventDefault())
form.addEventListener('input',({target})=>{
  dirty=true
  query.set(target.name,target.value);history.replaceState(null,'','?'+query)
  describeTree()
  if(target.name==='light')light()
  else if(target.name==='season'){for(const t of [trees,preview,far,horizon])if(t)t.season=Number(target.value)}
  else if(target.name!=='wind'){clearTimeout(soon);soon=setTimeout(()=>{
    plant()
    if(target.name==='scene'||target.name==='kind'&&value('scene')==='avenue')light()
    if(target.name==='scene')look()
  },250)}
})
addEventListener('resize',resize)
resize();light()
const ahead=new T.Vector3(),wind=new T.Vector3()
function counts(near,background,shadow){
  const show=(prefix,d=0,t=0)=>{
    document.getElementById(prefix+'draws').textContent=d
    document.getElementById(prefix+'triangles').textContent=t.toLocaleString('en')
  }
  const grass=park.grassCounts(),bed=park.litterCounts(),redraw=shadow.autoUpdate||shadow.needsUpdate
  show('near-',near.draws,near.triangles)
  document.getElementById('twig-counts').hidden=!near.twigTriangles&&!inspection
  document.getElementById('twig-triangles').textContent=(near.twigTriangles??0).toLocaleString('en')
  const back=key=>(background?.[key]??0)+(horizon?.info[key]??0)
  show('far-',back('draws'),back('triangles'))
  show('grass-',grass.draws,grass.triangles)
  document.getElementById('bed-counts').hidden=!bed
  if(bed)show('bed-',bed.draws,bed.triangles)
  const sum=key=>near[key]+back(key)+(grass[key]??0)+(bed?.[key]??0)
  show('',sum('draws'),sum('triangles'))
  show('sun-',redraw?sum('shadowDraws'):0,redraw?sum('shadowTriangles'):0)
  document.getElementById('sun-label').textContent=redraw?'Sun redraw':'Sun cached'
}
let shown=0
const presets=[
  ['oak','one',1,'day',piece('Summer oak','Watch the wind ripple through the crown.')],
  ['oak','one',2,'evening',piece('Autumn oak','Low sunlight turns the crown to copper.','copper')],
  ['beech','wood',1,'day',piece('Beech wood','Look up through the gaps in the canopy.')],
  ['lime','avenue',.8,'evening',piece('Lime avenue','Follow the shadows along the lane.','gold')]
]
const tour=bar('broadleaves',{views:presets.map(p=>p[4]),settings:'form,output',
  initial:presets.findIndex(([kind,scene,season])=>kind===value('kind')&&scene===value('scene')&&season===+value('season')),
  ready:()=>document.body.dataset.ready==='1',
  prepare(i){if(i===2)prepareWood();if(i===0)firstOak()},
  show(i){
    clearTimeout(soon)
    const [kind,scene,season,lightKey]=presets[i]
    const replant=kind!==value('kind')||scene!==value('scene')||value('age')!=='1'||value('seed')!=='1'||(!trees&&!preview)||visibleTurn!==turn
    for(const key of ['x','y','z','lx','ly','lz','view'])query.delete(key)
    for(const [name,v] of Object.entries({kind,scene,season,light:lightKey,age:1,seed:1,wind:.4})){
      form.elements[name].value=v;query.set(name,v)
    }
    if(replant)plant(i===3)
    else for(const t of [trees,preview,far,horizon])if(t)t.season=season
    light();look();inspection=null;dirty=true
  }})
function describeTree(){
  const name=form.elements.kind.selectedOptions[0].text
  tour.update(piece(name,'Look for the light between the branches.',+value('season')>=1.6?'copper':value('light')==='evening'?'gold':'spring'))
}
if(query.has('bare'))document.getElementById('tour').hidden=true
if((query.has('kind')||query.has('scene')||query.has('season'))&&!(query.get('scene')==='wood'&&value('kind')==='beech'&&value('season')==='1'))describeTree()
const growing=plant();look()
let before=0,lastDraw=-Infinity
document.addEventListener('visibilitychange',()=>{before=0;dirty=true})
renderer.setAnimationLoop(now=>{
  const t=performance.now()
  if(before&&!marks.setting&&t-before>50)marks.gaps.push([Math.round(before),Math.round(t-before)])
  before=t;marks.first??=t
  if(!uncapped&&now-lastDraw<1000/60-.6)return
  lastDraw=now
  controls.update()
  camera.position.y=Math.max(park.heightAt(camera.position.x,camera.position.z)+.35,camera.position.y)
  // The shadows cover what lies ahead of the eye.
  camera.getWorldDirection(ahead).setY(0).normalize().multiplyScalar(Math.min(40,controls.getDistance())).add(camera.position)
  const force=Number(value('wind'));wind.set(force,0,.35*force)
  const active=trees??(preview?.group.parent?preview:null)
  // Grass starts after the packed draw. For other seeds it can already
  // show the setting while the workers finish the first stand.
  if(!active&&!pending.length&&!park.moving)return
  const shadow=park.light.track(ahead.x,park.heightAt(ahead.x,ahead.z),ahead.z,force,active)
  // A motionless hazy wood (or a static sky on the fallback backend)
  // needs no new GPU work. Damping, grass growth and uploads keep it awake.
  const still=!uncapped&&active&&!force&&!park.moving&&!pending.length&&document.body.dataset.ready==='1'
  if(still&&!dirty&&!shadow.needsUpdate){
    if(!resting)counts(active.info,far?.info,shadow)
    resting=true
    return
  }
  if(meter&&document.body.dataset.ready==='1')meter.begin(now,shadow,still&&dirty)
  resting=false;dirty=!still
  park.update(now/1000,force)
  far?.update(camera,now/1000,wind,renderer.domElement.height)
  if(active){
    const info=active.update(camera,now/1000,wind,renderer.domElement.height,shadow)
    if(now-shown>300){shown=now;counts(info,far?.info,shadow)}
  }
  if(pending.length)pending.shift()()
  else renderer.render(scene,camera)
  if(active&&visibleTurn===turn)drawn()
  meter?.end()
  if(active?.info.triangles&&marks.firstTree===undefined){
    marks.firstTree=performance.now()
    requestAnimationFrame(()=>{marks.afterTree=performance.now()})
  }
})
await growing
