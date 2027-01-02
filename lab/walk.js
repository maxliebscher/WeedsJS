import {bar,drawn,piece,pictureHeight} from './bar.js'
import * as T from 'three/webgpu'
import {Fn,bumpMap,cameraPosition,float,fog,mix,mx_noise_float,normalize,positionWorld,positionWorldDirection,uniform,vec3} from 'three/tsl'
import {bindQuality,labRatio} from './quality.js'
import {plantTrees,treeLight} from '../src/canopy/index.js'
import {createGrass,createTallGrass,createWildPlant,createPlantContacts} from '../src/field.js'
import {stand} from './stands.js'
import {walkingDeer} from './deer.js'

const query=new URLSearchParams(location.search),form=document.querySelector('form'),value=name=>form.elements[name]
for(const el of form.elements)if(el.name&&query.has(el.name))el.type==='checkbox'?el.checked=query.get(el.name)!=='0':el.value=query.get(el.name)
const still=query.has('still'),measure=query.has('gpu')
const renderer=new T.WebGPURenderer({antialias:true,forceWebGL:query.has('gl'),trackTimestamp:measure,powerPreference:'high-performance'})
await renderer.init()
document.body.prepend(renderer.domElement)
const canvas=renderer.domElement
canvas.dataset.backend=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2'
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
let quality=bindQuality(renderer,query,level=>{quality=level;resize()})
const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.04,160)
// A calm grey wood in low sun. Only the plants and the deer have colour.
const from=new T.Vector3(-.56,.50,-.66).normalize(),toSun=uniform(from)
const air=vec3(.34,.36,.36),glow=vec3(1.0,.80,.54)
const veil=dir=>mix(air,glow,normalize(dir).dot(toSun).max(0).pow(4).mul(.85))
scene.backgroundNode=veil(positionWorldDirection)
scene.fogNode=fog(veil(positionWorld.sub(cameraPosition)),positionWorld.distance(cameraPosition).sub(6).max(0).div(27).negate().exp().oneMinus())
const light=treeLight('day',{reach:21,shadow:4096,towards:from.toArray(),fine:true}),{sun,sky}=light
sun.color.setRGB(1,.86,.66);sun.intensity=7.6;sun.shadow.normalBias=.03;
sky.color.setRGB(1,.92,.80);sky.groundColor.setRGB(.46,.43,.36);sky.intensity=2.1
// Gentle swells on both sides of a level path.
const edge=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const rise=(x,z)=>edge(.7,3.4,Math.abs(x))*(1-.9*edge(9,26,Math.hypot(x,z)))*(.10+.07*Math.sin(x*.61+z*.27)+.045*Math.sin(z*.52-x*.33)+(1-edge(9,17,Math.hypot(x,z)))*.022*Math.sin(2.1*x+1.3*z+Math.sin(.8*z)))
const soil=new T.PlaneGeometry(120,120,400,400).rotateX(-Math.PI/2)
{
  const p=soil.attributes.position
  // Close rows near the path, wide ones far away.
  for(let i=0;i<p.count;i++){const x=p.getX(i)/60,z=p.getZ(i)/60,u=60*x*(.28+.72*x*x),v=60*z*(.45+.55*z*z);p.setXYZ(i,u,rise(u,v),v)}
  soil.computeVertexNormals()
}
const grit=new T.MeshStandardNodeMaterial({roughness:1}),spot=positionWorld.xz
// Bodies darken the ground at their feet.
const feet=Array.from({length:4},()=>uniform(new T.Vector4(0,0,1,0)))
const grain=mx_noise_float(spot.mul(1.3)).mul(.5).add(mx_noise_float(spot.mul(6)).mul(.3)).add(mx_noise_float(spot.mul(31)).mul(.22))
grit.colorNode=vec3(.165,.167,.165).mul(grain.mul(.24).add(1)).mul(spot.y.smoothstep(10.2,11).mul(spot.x.abs().smoothstep(3,3.7).oneMinus()).mul(.55).oneMinus()).mul(feet.reduce((k,f)=>k.mul(spot.distance(f.xy).div(f.z).pow(2).negate().exp().mul(f.w).oneMinus()),float(1)))
// Far away the shadows of the stems would draw thin lines across the haze.
grit.receivedShadowNode=Fn(([shadow])=>mix(shadow,1,positionWorld.distance(cameraPosition).smoothstep(8,13.5)))
grit.normalNode=bumpMap(grain.mul(.022))
const ground=new T.Mesh(soil,grit)
ground.receiveShadow=true
scene.add(light.group,ground)

// Tall stems with a high crown and one low bough that hangs across the path x = 0.
const grown=bough=>({girth:.0165,taper:.2,full:.35,sag:.04,lonely:.12,clearance:.05,forms:[null],bough,
  plan:{lower:0,bole:.30,forkSpan:.25,limbs:[9,11],leader:[.6,.7],middle:.62,rim:-.75,reach:.34,clumps:24,inner:5,cloud:.11,spread:.3,flat:.85,long:1.15,gap:.2,lean:.25,kink:.5}})
const sides=[
  {kind:'beech',seed:1,bough:{at:.15},side:1,z:3.4},
  {kind:'hornbeam',seed:3,bough:{at:.172},side:-1,z:-3.2},
  {kind:'lime',seed:2,bough:{at:.152},side:1,z:8.9}]
const places=sides.map(({bough,side,z,...tree})=>({...tree,scale:.6,habit:grown(bough),at:[side*2.3,rise(side*2.3,z)-.03,z],turn:side>0?Math.PI:0}))
// The wood behind them: straight beeches that close high above.
for(const [x,z,k,scale] of [[-6.4,-8.2,0,.72],[5.2,-7.4,1,.70],[-9.5,-15.5,1,.8],[3.4,-16.8,0,.78],[9.6,-13,0,.74],[-3.6,-20.5,1,.82],[8.2,-23,1,.8],[-13,-23,0,.85],[-14,9.5,1,.74],[8,1.5,0,.7],[6.6,10.5,1,.72],[-9,17,0,.76],[-15.5,-7.5,1,.8],[15,-5,0,.8],[1,-28,0,.9],[14.5,-19,1,.85],[3.6,18.5,1,.74],[-3.9,20,0,.72]])
  places.push({kind:'beech',seed:1+k,scale,habit:stand[k],at:[x,rise(x,z)-.03,z],turn:x*1.7+z})
const contacts=createPlantContacts({capacity:4,...query.has('swing')&&{swing:Number(query.get('swing'))}})
// ?plain builds the same wood without contact, to compare the cost.
const given=query.has('plain')?null:contacts,lens=.38
const common={extent:17,contacts:given,seed:11,quality:1,receiveShadow:true,castShadow:true,heightAt:rise,lens}
const within=(x,z,w,a,b)=>Math.abs(x)<w&&z>a&&z<b?1:0
// The same plants from every side of the path, and a thinner line on it.
// The stands are small, so every plant stays until the haze takes it.
const open={thinning:0,distance:26}
const field=(make,options)=>{const f=make({...common,...options});scene.add(f.group);return f}
const fields=[
  field(createGrass,{style:'meadow',height:.36,fresh:0x6f9440,dry:0xb0ac62,densityAt:(x,z)=>within(x,z,3.4,10.6,16)}),
  field(createWildPlant,{species:'woodFern',...open,densityAt:(x,z)=>within(x,z,2.9,-2.3,1.9)*(Math.abs(x)<.35?.30:.62)}),
  field(createWildPlant,{species:'woodFern',seed:5,...open,densityAt:(x,z)=>(within(x,z,4.6,-1.5,7)*edge(1.6,2.6,Math.abs(x)))*.34}),
  field(createWildPlant,{species:'hazel',seed:7,distance:34,roots:[{x:.42,z:-6.9},{x:-.5,z:-7.5},{x:1.8,z:-7.6},{x:-1.9,z:-6.6}]}),
  field(createTallGrass,{species:'reeds',seed:3,...open,densityAt:(x,z)=>within(x,z,2.1,-14,-9.6)*(Math.abs(x)<.45?.16:.40)})]

// Four capsules follow the stag: trunk, shoulders, hind legs, and the head with its antlers.
const capsules={
  walker:[{id:'walker',along:0,radius:.28,height:1.76}],
  deer:[{id:'trunk',along:-.62,radius:.25,height:1.3,rise:1.03,level:true},{id:'fore',along:.42,radius:.17,height:1.42},
    {id:'hind',along:-.5,radius:.15,height:1.05},{id:'head',along:.95,radius:.27,height:1.22,rise:1.38,lean:-.25}]}
const grey=new T.MeshStandardMaterial({color:0x8d8f8e,roughness:.8,shadowSide:T.DoubleSide}),person=new T.Mesh(new T.CapsuleGeometry(.28,1.2,12,32),grey)
{
  // Flatten the lower end a little. A round one seems to float.
  const p=person.geometry.attributes.position
  for(let i=0;i<p.count;i++){const y=p.getY(i);if(y<-.6)p.setY(i,Math.max(-.88,-.6+(y+.6)*2.4))}
}
person.castShadow=person.receiveShadow=true;scene.add(person)
const stag=await walkingDeer();scene.add(stag.mesh)
const actors=[],actor=new Map([...capsules.walker,...capsules.deer,{id:'visitor',radius:.3,height:1.8}].map(c=>[c.id,{id:c.id,x:0,y:0,z:0,radius:c.radius,height:c.height,up:[0,1,0]}]))

// A walker goes to the end of the path and comes back.
const reach=14.5
function station(way){
  const lap=4*reach,s=((way%lap)+lap)%lap,back=s>2*reach
  return {z:back?s-3*reach:reach-s,heading:back?1:-1}
}
const visitor={x:2.1,z:5.6,yaw:0,pitch:0,walking:false,riding:false},keys=new Set()
let way=Number(query.get('way')??9),clock=0,trees=null,paused=false
const hoofShadow=(i,x,y,z)=>{const up=Math.max(0,y-rise(x,z));feet[i].value.set(x,z,.105+up*.7,.82*Math.max(0,1-up/.13)**2)}
function advance(dt){
  const pace=Number(value('pace').value),who=value('who').value
  clock+=dt;way+=pace*dt
  actors.length=0
  const put=(list,start,lane)=>{
    const {z,heading}=station(start),x=lane+.08*Math.sin(start*.9)
    for(const c of list){
      const a=actor.get(c.id)
      a.x=x;a.y=c.rise??0;a.z=z+heading*c.along
      a.up[1]=c.level?0:1;a.up[2]=c.level?heading:heading*(c.lean??0)
      actors.push(a)
    }
    return {x,z,heading}
  }
  const walks=who==='person'&&!visitor.riding,deer=who==='deer'
  person.visible=walks&&value('bodies').checked;stag.mesh.visible=deer
  if(walks){const {x,z}=put(capsules.walker,way,0);person.position.set(x,.88,z)}
  if(deer){const {x,z,heading}=put(capsules.deer,way,0);stag.walk(way,x,z,heading)}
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
  if(visitor.walking||visitor.riding){
    // The hind legs walk in the wake of the trunk. Their capsule goes to the visitor.
    const a=actor.get('visitor');a.x=visitor.x;a.y=rise(visitor.x,visitor.z);a.z=visitor.z
    if(deer)actors[2]=a;else actors.push(a)
  }
  // Each hoof has its own soft shadow. It spreads and fades as the hoof rises.
  for(const f of feet)f.value.set(0,1e3,1,0)
  if(deer)stag.hooves(hoofShadow)
  else if(person.visible)feet[0].value.set(actors[0].x,actors[0].z,actors[0].radius*1.25,.8)
  contacts.advance(dt,value('limbs').checked?actors:[])
}
function place(){
  camera.position.set(visitor.x,1.62+rise(visitor.x,visitor.z),visitor.z)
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
  visitor.yaw=Math.atan2(x-aimX,z-aimZ);visitor.pitch=Math.atan2(aimY-1.62-rise(x,z),Math.hypot(x-aimX,z-aimZ))
}
const go=who=>{value('who').value=who}
const views=[
  [piece('One low bough','It bends out of the way and swings back.'),()=>{go('person');look(-3.5,4.7,.15,1.28,3.1);way=8.6}],
  [piece('Your own way','Take this path through the boughs yourself.','summer'),()=>{go('nobody');look(0,reach,0,1.5,0,true);way=8}],
  [piece('The stag','His antlers lift the twigs out of the way.','gold'),()=>{go('deer');look(3.5,-1.9,-.2,1.42,-3.3);way=14.9}],
  [piece('Ferns and hazel','Fronds part at the knee and lean back.','copper'),()=>{go('person');look(-2.5,2.2,.1,.5,-.3);way=13}],
  [piece('Through the reeds','Stems close again behind a passing body.','spring'),()=>{go('person');look(3.0,-9.3,-.4,1.0,-11.7);way=22.6}],
  [piece('Across the meadow','Blades lie down and rise again.'),()=>{go('person');look(1.15,14.3,-.15,.1,12.3);way=.6}]]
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
trees=await plantTrees(places,{contacts:given,limbs:{trees:3,reach:2.3},far:false,near:14,lens,castShadow:true,grass:0,soil:0,litter:0})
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
