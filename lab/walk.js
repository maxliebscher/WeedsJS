import {bar,drawn,piece,pictureHeight} from './bar.js'
import * as T from 'three/webgpu'
import {bindQuality,labRatio} from './quality.js'
import {plantTrees} from '../src/canopy/index.js'
import {createGrass,createTallGrass,createWildPlant,createPlantContacts} from '../src/field.js'

const query=new URLSearchParams(location.search),form=document.querySelector('form'),value=name=>form.elements[name]
for(const el of form.elements)if(el.name&&query.has(el.name))el.type==='checkbox'?el.checked=query.get(el.name)!=='0':el.value=query.get(el.name)
const still=query.has('still'),measure=query.has('gpu')
const renderer=new T.WebGPURenderer({antialias:true,forceWebGL:query.has('gl'),trackTimestamp:measure,powerPreference:'high-performance'})
await renderer.init()
document.body.prepend(renderer.domElement)
const canvas=renderer.domElement
canvas.dataset.backend=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2'
renderer.toneMapping=T.AgXToneMapping;renderer.toneMappingExposure=1.25
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
let quality=bindQuality(renderer,query,level=>{quality=level;resize()})
const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.04,120)
// A calm grey room. Only the plants have colour.
scene.background=new T.Color(0xc4c8c6);scene.fog=new T.Fog(0xc4c8c6,14,46)
const sun=new T.DirectionalLight(0xfff0d8,6.5),sky=new T.HemisphereLight(0xeef3ff,0xb4b0a2,4.2)
sun.position.set(-9,15,7);sun.castShadow=true
Object.assign(sun.shadow.camera,{left:-17,right:17,top:20,bottom:-20,near:1,far:45});sun.shadow.mapSize.set(4096,4096);sun.shadow.normalBias=.03;sun.shadow.radius=2
const floor=new T.Mesh(new T.PlaneGeometry(160,160).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0x9b9a94,roughness:1}))
floor.receiveShadow=true
scene.add(sun,sky,floor)

// Each tree stands where one of its low boughs hangs across the path x = 0.
// bough is the heading and the reach of that bough in the tree itself.
const sides=[
  {kind:'beech',seed:1,scale:.55,bough:[2.08,3.1],side:1,z:3.2},
  {kind:'hornbeam',seed:3,scale:.55,bough:[.95,4.8],side:-1,z:-.6},
  {kind:'lime',seed:3,scale:.6,bough:[2.5,3.6],side:1,z:-4.6},
  {kind:'oak',seed:1,scale:.6,bough:[.62,5.1],side:-1,z:6.8}]
const places=sides.map(({bough:[a,r],side,z,...tree})=>({...tree,at:[side*r,0,z],turn:-side*Math.PI/2-a}))
const contacts=createPlantContacts({capacity:4,...query.has('swing')&&{swing:Number(query.get('swing'))}})
// ?plain builds the same wood without contact, to compare the cost.
const given=query.has('plain')?null:contacts
const common={extent:17,contacts:given,seed:11,quality:1,receiveShadow:true}
const within=(x,z,w,a,b)=>Math.abs(x)<w&&z>a&&z<b?1:0
// The same plants from every side of the path, and a thinner line on it.
const field=(make,options)=>{const f=make({...common,...options});scene.add(f.group);return f}
const fields=[
  field(createGrass,{style:'meadow',densityAt:(x,z)=>within(x,z,4,8.4,15)}),
  field(createWildPlant,{species:'woodFern',densityAt:(x,z)=>within(x,z,2.6,.6,5.6)*.55}),
  field(createWildPlant,{species:'bracken',seed:5,densityAt:(x,z)=>within(x,z,2.6,-3.4,.2)*.5}),
  field(createWildPlant,{species:'hazel',seed:7,roots:[{x:.36,z:-6.5},{x:-.44,z:-7.2},{x:1.7,z:-7.4},{x:-1.8,z:-6.3}]}),
  field(createTallGrass,{species:'reeds',seed:3,densityAt:(x,z)=>within(x,z,3,-14,-9.2)})]

// The deer is three capsules: the trunk and the two pairs of legs.
const capsules={
  walker:[{id:'walker',along:0,radius:.28,height:1.76}],
  deer:[{id:'trunk',along:-.6,radius:.21,height:1.3,rise:.98,level:true},{id:'fore',along:.5,radius:.15,height:1.5},{id:'hind',along:-.45,radius:.15,height:.95}]}
const grey=new T.MeshStandardMaterial({color:0xa9abaa,roughness:.85}),shapes=new Map()
for(const c of [...capsules.walker,...capsules.deer]){
  const m=new T.Mesh(new T.CapsuleGeometry(c.radius,c.height-2*c.radius,10,28),grey)
  m.castShadow=m.receiveShadow=true;scene.add(m);shapes.set(c.id,m)
}
const actors=[],actor=new Map([...shapes.keys(),'visitor'].map(id=>[id,{id,x:0,y:0,z:0,radius:.28,height:1.76,up:[0,1,0]}]))

// A walker goes to the end of the path and comes back.
const reach=14.5
function station(way){
  const lap=4*reach,s=((way%lap)+lap)%lap,back=s>2*reach
  return {z:back?s-3*reach:reach-s,heading:back?1:-1}
}
const visitor={x:2.1,z:5.6,yaw:0,pitch:0,walking:false,riding:false},keys=new Set()
let way=Number(query.get('way')??9),clock=0,trees=null,paused=false
function advance(dt){
  const pace=Number(value('pace').value),who=value('who').value
  clock+=dt;way+=pace*dt
  actors.length=0
  const put=(list,from,lane)=>{
    const {z,heading}=station(from)
    for(const c of list){
      const a=actor.get(c.id),m=shapes.get(c.id)
      a.radius=c.radius;a.height=c.height
      const x=lane+.08*Math.sin(from*.9)
      if(c.level){a.up[0]=0;a.up[1]=0;a.up[2]=heading;a.x=x;a.y=c.rise;a.z=z+heading*c.along}
      else{a.x=x;a.y=0;a.z=z+heading*c.along}
      m.position.set(a.x,a.y+(c.level?0:a.height/2),a.z+(c.level?heading*a.height/2:0))
      m.rotation.x=c.level?Math.PI/2:0
      actors.push(a)
    }
  }
  const person=who==='person'||who==='both',deer=who==='deer'||who==='both'
  if(person&&!visitor.riding)put(capsules.walker,way,0)
  if(deer)put(capsules.deer,way+(person?6:0),person?-.1:0)
  for(const [id,m] of shapes)m.visible=value('bodies').checked&&actors.some(a=>a.id===id)
  // Your own body pushes as well, once you have started to walk.
  if(visitor.riding){const s=station(way);visitor.x=.08*Math.sin(way*.9);visitor.z=s.z;visitor.yaw+=Math.atan2(Math.sin((s.heading<0?0:Math.PI)-visitor.yaw),Math.cos((s.heading<0?0:Math.PI)-visitor.yaw))*(1-Math.exp(-dt*6));visitor.pitch+=(-.06-visitor.pitch)*(1-Math.exp(-dt*6))}
  const on=(a,b)=>Number(keys.has(a)||keys.has(b)),x=on('KeyD','')-on('KeyA',''),z=on('KeyS','ArrowDown')-on('KeyW','ArrowUp')
  if(x||z){
    visitor.walking=true;visitor.riding=false
    const step=(on('ShiftLeft','ShiftRight')?3.6:1.4)*dt/Math.hypot(x,z),c=Math.cos(visitor.yaw),s=Math.sin(visitor.yaw)
    visitor.x+=(c*x+s*z)*step;visitor.z+=(c*z-s*x)*step
    for(const p of places){
      const dx=visitor.x-p.at[0],dz=visitor.z-p.at[2],d=Math.hypot(dx,dz)||1,r=.62
      if(d<r){visitor.x+=dx/d*(r-d);visitor.z+=dz/d*(r-d)}
    }
  }
  if((visitor.walking||visitor.riding)&&actors.length<contacts.capacity){const a=actor.get('visitor');a.x=visitor.x;a.z=visitor.z;actors.push(a)}
  contacts.advance(dt,value('limbs').checked?actors:[])
}
function place(){
  camera.position.set(visitor.x,1.62,visitor.z)
  camera.rotation.set(visitor.pitch,visitor.yaw,0,'YXZ');camera.updateMatrixWorld()
}
const size=new T.Vector2()
function update(){
  place();renderer.getDrawingBufferSize(size)
  const wind=Number(value('wind').value)
  for(const f of fields)f.update(camera,clock,wind)
  trees?.update(camera,clock,{x:wind*1.3,z:wind*.5},size.y)
}
function resize(){
  const w=innerWidth,h=pictureHeight(),ratio=still?1:labRatio(quality,w,h,Math.min(1.5,devicePixelRatio))
  renderer.setPixelRatio(ratio);renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()
}
const look=(x,z,aimX,aimY,aimZ,riding=false)=>{
  visitor.x=x;visitor.z=z;visitor.walking=false;visitor.riding=riding
  visitor.yaw=Math.atan2(x-aimX,z-aimZ);visitor.pitch=Math.atan2(aimY-1.62,Math.hypot(x-aimX,z-aimZ))
}
const views=[
  [piece('Under the beech','Twigs slide round the walker and swing back.'),()=>{look(-1.9,5.3,.3,1.25,3.2);way=8.6}],
  [piece('Your own way','Take this path through the boughs yourself.','summer'),()=>{look(0,reach,0,1.5,0,true);way=5.6}],
  [piece('Ferns and hazel','Fronds part at the knee and lean back.','gold'),()=>{look(-2.3,-4.2,.2,.8,-1.6);way=13.4}],
  [piece('Through the reeds','Stems close again behind a passing body.','copper'),()=>{look(1.15,-8.7,-.1,.95,-11.6);way=22.6}],
  [piece('Across the meadow','Blades bend low and rise again.','spring'),()=>{look(-1.9,9.1,.1,.4,11.2);way=1}]]
const initial=Math.min(views.length-1,Math.max(0,Number(query.get('view')??0)))
const tour=bar('walk',{settings:'form,#status',counts:'#counts',initial,views:views.map(v=>v[0]),show(i){views[i][1]()}})
views[initial][1]()
if(query.has('way'))way=Number(query.get('way'))
if(query.has('eye')){const [x,z,ax,ay,az]=query.get('eye').split(',').map(Number);look(x,z,ax,ay,az)}

addEventListener('resize',resize)
addEventListener('keydown',e=>{if(!e.target.matches('input,select'))keys.add(e.code)})
addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear())
canvas.addEventListener('pointerdown',e=>canvas.setPointerCapture(e.pointerId))
canvas.addEventListener('pointermove',e=>{
  if(!canvas.hasPointerCapture(e.pointerId))return
  visitor.riding=false;visitor.walking=true
  visitor.yaw+=e.movementX*.0032;visitor.pitch=Math.min(1.3,Math.max(-1.3,visitor.pitch+e.movementY*.0032))
})
document.querySelector('#pause').onclick=e=>{paused=!paused;e.target.textContent=paused?'Resume':'Pause'}
resize()
trees=await plantTrees(places,{contacts:given,limbs:{trees:4,reach:2.3},far:false,castShadow:true,grass:0,soil:0,litter:0})
scene.add(trees.group)
await trees.complete
document.querySelector('#status').hidden=true
let last=0,frames=0
function frame(now){
  const dt=Math.min(.05,last?(now-last)/1000:0);last=now
  if(!paused)advance(dt)
  update();renderer.render(scene,camera);drawn()
  if(frames++%30===0)document.querySelector('#counts').textContent=`${trees.limbs?.bent??0} limbs bend · ${trees.info.draws} draws · ${canvas.dataset.backend}`
}
// Still pictures step the clock by hand.
window.walkLab={trees,contacts,renderer,scene,camera,look,
  async step(seconds){for(let t=0;t<seconds-1e-6;t+=1/60){advance(1/60);update()}await renderer.renderAsync(scene,camera);return {way,z:station(way).z,limbs:{...trees.limbs}}},
  set way(v){way=v}}
canvas.dataset.ready='1'
if(still){advance(0);update();renderer.render(scene,camera);drawn()}
else renderer.setAnimationLoop(frame)
