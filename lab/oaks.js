import {bar,drawn,piece,pictureHeight} from './bar.js'
import * as T from 'three/webgpu'
import {mix,mx_noise_float,positionWorld,vec3} from 'three/tsl'
import * as trees from '@oaks'
const {plantTrees,treeLight}=trees

// ?count=60&light=day|evening&gl&wind=1&t=0&x=0&eye=1.7&z=60&look=6&fov=54
// &kind=oak|beech|lime|hornbeam &single=1 one tree of that seed, &raw to try seeds outside the five. &size=2560x1440 fixes the drawing size.
// &season=0..3 spring to winter.
// &run=20 measures that many seconds of a walk through the grove.
const query=new URLSearchParams(location.search),get=(k,d)=>query.get(k)??d,num=(k,d)=>Number(get(k,d)),status=document.querySelector('output')
export function places(count){
  const out=[]
  let seed=7
  const r=()=>{seed=Math.imul(seed,48271)%2147483647;return (seed&0x7fffffff)/2147483647}
  for(let i=0;out.length<count&&i<9000;i++){
    const side=Math.sqrt(count)*24,x=(r()-.5)*side*1.25,z=(r()-.5)*side
    if(Math.abs(x)<7||out.some(p=>Math.hypot(p.at[0]-x,p.at[2]-z)<17))continue
    out.push({at:[x,0,z],seed:out.length+1,turn:r()*6.28,scale:.8+.35*r(),tall:.94+.12*r(),tone:.92+.16*r(),warm:r()*.5})
  }
  return out
}
async function start(){
  const renderer=new T.WebGPURenderer({antialias:true,forceWebGL:query.has('gl'),powerPreference:'high-performance'})
  await renderer.init();document.body.append(renderer.domElement)
  const [W,H]=get('size',`${innerWidth}x${pictureHeight()}`).split('x').map(Number)
  renderer.setSize(W,H,!query.has('size'));if(query.has('size'))Object.assign(renderer.domElement.style,{width:'100%',height:'auto'})
  const low=get('light','day')==='low',light=treeLight(low?'evening':get('light','day'),{reach:num('reach',70),shadow:4096}),scene=new T.Scene()
  renderer.toneMapping=T[get('tone','ACESFilmic')+'ToneMapping'];renderer.toneMappingExposure=light.exposure
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  scene.background=light.background;if(low){light.sun.color.set(0xffb470);light.sun.intensity=4.8;light.sky.color.set(0x9fb0dc);light.sky.groundColor.set(0x8a7560);light.sky.intensity=1.3;scene.background=light.background.set(0x8fa8cf)}
  // &sky=0 leaves the sun as the only light.
  if(num('sky',1)===0)light.group.remove(light.sky)
  scene.fog=new T.Fog(light.background,120,1100);scene.add(light.group)
  const turf=new T.MeshLambertNodeMaterial(),at=positionWorld.xz
  turf.colorNode=mix(vec3(.045,.075,.018),vec3(.105,.135,.045),mx_noise_float(at.mul(.09)).mul(.5).add(mx_noise_float(at.mul(.9)).mul(.3)).add(mx_noise_float(at.mul(9)).mul(.35)).add(.5).clamp(0,1))
  const soil=new T.Mesh(new T.PlaneGeometry(4000,4000).rotateX(-Math.PI/2),turf);soil.receiveShadow=true;scene.add(soil)
  // A page that already draws something, as in real use.
  const camera=new T.PerspectiveCamera(num('fov',54),W/H,.05,3000)
  renderer.render(scene,camera)
  const began=performance.now()
  const tasks=[]
  new PerformanceObserver(l=>{for(const e of l.getEntries())tasks.push(`${(e.startTime-began).toFixed(0)}+${e.duration.toFixed(0)}`)}).observe({type:'longtask',buffered:true})
  // &trace names every call that holds the page up for more than 20 ms.
  const slow=[]
  if(query.has('trace'))for(const [on,key] of [[renderer,'render'],[renderer,'compileAsync'],[renderer.backend,'updateTexture'],[renderer.backend,'createProgram'],[renderer.backend,'createRenderPipeline'],[renderer.backend,'generateMipmaps'],[renderer._nodes,'getForRender'],[renderer.backend,'createAttribute'],[renderer.backend,'createIndexAttribute']]){
    const old=on[key]
    if(old)on[key]=function(...a){const t=performance.now(),r=old.apply(this,a),d=performance.now()-t;if(d>20)slow.push(`${key}${a[0]?.image?'('+a[0].image.width+'x'+a[0].image.height+')':a[0]?.object?'('+a[0].object.uuid.slice(0,4)+(a[0].material?.castShadowPositionNode?' s':'')+')':''} ${(t-began).toFixed(0)}+${d.toFixed(0)}`);return r}
  }
  let longest=0,last=began,waiting=true
  const watch=()=>{const t=performance.now();longest=Math.max(longest,t-last);last=t;if(waiting)requestAnimationFrame(watch)}
  requestAnimationFrame(watch)
  const list=query.has('single')?[{at:[0,0,0],seed:num('single',1),turn:num('turn',0)}].map(p=>({...p,age:num('age',1)})):query.has('small')?Array.from({length:64},(_,i)=>({at:[(i%8-3.5)*2.6,0,((i>>3)-3.5)*2.6],seed:i%5+1,turn:i,scale:num('small',.2)})):places(num('count',60))
  const ready=new Promise(r=>requestAnimationFrame(r)),grove=await (query.has('raw')?plantTrees:trees[{oak:'plantOaks',beech:'plantBeeches',lime:'plantLimes',hornbeam:'plantHornbeams'}[get('kind','oak')]])(query.has('raw')?list.map(p=>({...p,kind:get('kind','oak')})):list,{season:num('season',1),near:num('near',0),farAt:num('far',1),...query.has('pixels')?{shootPixels:num('pixels',26)}:{}})
  await ready;waiting=false
  const made=performance.now()-began
  const power=num('wind',location.search?0:.55),wind={x:.7*power,z:.25*power}
  const stand=(x,y,z,look,lx=0,lz=0)=>{camera.position.set(x,y,z);camera.lookAt(lx,look,lz);light.follow(lx+(x-lx)*.6,0,lz+(z-lz)*.6)}
  const draw=t=>{const i=grove.update(camera,t,wind,renderer.domElement.height);renderer.render(scene,camera);drawn();return i}
  stand(num('x',0),num('eye',1.7),num('z',60),num('look',6),num('lx',0),num('lz',0))
  scene.add(grove.group)
  if(!query.has('cold'))await grove.warm(renderer,scene,camera)
  const usable=performance.now()-began
  if(query.has('still')||query.has('run'))await grove.complete
  let info
  for(let i=0;i<3;i++){info=draw(num('t',0));await new Promise(r=>requestAnimationFrame(r))}
  const first=performance.now()-began
  // For scripts that move the camera or the clock step by step.
  window.stage={shot(o){stand(o.x??0,o.eye??1.7,o.z??60,o.look??6,o.lx??0,o.lz??0);return draw(o.t??0)},grove}
  await new Promise(r=>setTimeout(r,60))
  const line=()=>`${renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'} · ${list.length} trees · planted ${made.toFixed(0)} ms · ready ${usable.toFixed(0)} ms · with far pictures ${first.toFixed(0)} ms · longest pause while growing ${longest.toFixed(0)} ms · blocked at ${tasks.join(' ')||'no time'} · ${info.draws} draws · ${(info.triangles/1e6).toFixed(2)} M triangles · leaves ${(info.close??[]).join('+')} within ${grove.near.toFixed(1)} m · far ${info.far}${slow.length?' · slow: '+slow.join(', '):''}`
  if(query.has('run')){
    const seconds=num('run',20),gaps=[],work=[]
    let before=0,begin=0,most=0
    await new Promise(end=>renderer.setAnimationLoop(now=>{
      if(!begin){if(!before)before=now;if(now-before<1500){draw(now/1000);return}begin=before=now;return}
      gaps.push(now-before);before=now
      const s=(now-begin)/1000/seconds
      if(s>=1){renderer.setAnimationLoop(null);end();return}
      const z=90-150*s,c=performance.now();stand(1.5*Math.sin(s*9),1.7,z,5+2*Math.sin(s*7),6*Math.sin(s*5),z-30)
      info=draw(now/1000);most=Math.max(most,info.triangles);work.push(performance.now()-c)
    }))
    const worst=gaps.indexOf(Math.max(...gaps)),when=gaps.slice(0,worst).reduce((a,b)=>a+b,0)/1000,own=work[worst-1]??0
    gaps.sort((a,b)=>a-b);work.sort((a,b)=>a-b)
    const q=(l,p)=>l[Math.min(l.length-1,Math.floor(p*l.length))].toFixed(1)
    status.textContent=line()+` · ${W}x${H} · ${gaps.length} frames · interval median ${q(gaps,.5)} p95 ${q(gaps,.95)} p99 ${q(gaps,.99)} longest ${q(gaps,1)} ms after ${when.toFixed(1)} s (script ${own.toFixed(0)} ms) · script median ${q(work,.5)} p95 ${q(work,.95)} ms · most triangles ${(most/1e6).toFixed(2)} M`
  }else status.textContent=line()
  const form=document.querySelector('form')
  for(const field of form.elements)if(query.has(field.name))field.value=query.get(field.name)
  form.onsubmit=e=>{
    e.preventDefault()
    for(const [k,v] of new FormData(form))query.set(k,v)
    location.search=query
  }
  form.elements.season.oninput=e=>{
    const season=+e.target.value
    grove.season=season;draw(0)
    tour.update(piece(['Spring shoots','Summer leaves','Autumn light','Winter branches'][Math.round(season)],
      'Look for changes across the crowns.',season>=1.6?'copper':'spring'))
  }
  const single=query.has('single')
  const shots=[[0,1.7,single?30:60,7],[0,1.7,single?9:12,5],[15,7,single?28:65,6]]
  if(!location.search)stand(...shots[0])
  const tour=bar('oaks',{settings:'form',counts:'output',views:[
    piece('Summer leaves','See the wind travel through the crowns.'),
    piece('Looking up','Follow the branches towards the light.'),
    piece('Autumn light','Look for copper leaves in the sun.','copper')
  ],show(i){
    form.elements.season.value=grove.season=i===2?2:1
    stand(...shots[i]);draw(0)
  }})
  if(!query.has('size'))addEventListener('resize',()=>{
    renderer.setSize(innerWidth,pictureHeight());camera.aspect=innerWidth/pictureHeight();camera.updateProjectionMatrix();draw(0)
  })
  document.body.dataset.ready='1'
  if(!query.has('still')&&!query.has('run'))renderer.setAnimationLoop(t=>{info=draw(t/1000)})
}
start().catch(e=>{status.textContent=e.message;document.body.dataset.ready='error';console.error(e)})
