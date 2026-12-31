// The same host, light and camera for both builds. Keep the environment
// outside the grove so the library consumes only the scene's lights.
import * as GL from 'three'
import * as GPU from 'three/webgpu'
import {growMatureTree,leafyFrame} from '../src/mature.js'
import {createMatureGrove} from '../src/mature-grove.js'
import {matureMaterial} from '../src/grove-nodes.js'
import {groveFloor,lightGrove} from '../lab/mature-light.js'
import {daylight,treeLine,meadow,crownShade,disposeSetting} from './oak-setting.mjs'
import {bakeSkies,oakFloor} from './oak-scene/host.mjs'

export const shoot=1511,blade=8
export const foot=3.8,secondSeed=8
export const distances=[2,8,25,60]
export const azimuth={front:-.52,side:Math.PI/2,back:2.88}
export const elevations=[25,55]
export const width=1920,height=1080
// Resolve MSAA and mix haze in scene-linear light before the AgX
// output pass on both renderers. Direct WebGL mixes after conversion.
export const rendererOptions={antialias:true,powerPreference:'high-performance',outputBufferType:GL.HalfFloatType}
const current={leafyFrame,growMatureTree,createMatureGrove,matureMaterial}
const calm={x:0,z:0}

// Follow one tagged leaf through the two growth poses. The shoot and
// blade indices, lens and focus distance are fixed on both sides.
function macro(tree,instances){
  const [id,x,y,z,yaw,pitch]=instances[shoot]
  const turn=new GL.Euler(pitch,yaw,0,'YXZ'),twig=tree.twigs[id],k=twig.blades[blade]
  const at=i=>new GL.Vector3().fromArray(twig.position,3*i)
  const target=at(k).applyEuler(turn).add(new GL.Vector3(x,y,z))
  const n=at(k+2).sub(at(k+1)).cross(at(k+3).sub(at(k-3))).normalize().applyEuler(turn)
  const eye=sign=>new GL.Vector3(target.x,0,target.z).normalize().multiplyScalar(.33)
    .addScaledVector(n,sign).setLength(.30).add(target)
  return {above:eye(1),below:eye(-1),target}
}

// The host supplies `skies` by bearing and altitude and the module for
// the `ground`. Without them the plain sky and floor stay in place.
export function createStudy(renderer,gpu,reference=current,{skies,ground:grounds}={}){
  const T=gpu?GPU:GL
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(54,width/height,.012,1100)
  function grow(source,seed){
    const start=performance.now()
    const tree=source.growMatureTree('oak',{height:18,age:70,season:'summer',seed})
    const grove=source.createMatureGrove([tree],[{at:[0,0,0]}],gpu?{material:source.matureMaterial}:{})
    const bakeMs=performance.now()-start
    const shoots=source.leafyFrame(tree).instances
    const focus=seed===42?macro(tree,shoots):null
    return {tree,grove,focus,shoots,bakeMs,seed}
  }
  const first=grow(reference,42),trees=[]
  const {ground,sun}=lightGrove(T,renderer,scene,'sun',first.tree.ground)
  function plant(specimen,floor=new T.Mesh(groveFloor(T,specimen.tree.ground),ground.material.clone())){
    floor.receiveShadow=true
    const site=grounds?oakFloor(grounds,floor,specimen.tree.ground):null
    const field=meadow(T,floor,specimen.tree.ground,specimen.shoots,site)
    const shade=gpu?crownShade(T,specimen.shoots,specimen.tree.height):null
    scene.add(specimen.grove.group,field)
    trees.push({...specimen,field,site,shade,receive:shade?.receiver(sun)})
  }
  plant(first,ground)
  plant(grow(current,42))
  const {sky,haze}=daylight(T),woods=treeLine(T),paper=new T.Color(0xffffff)
  const fill=scene.children.find(o=>o.isHemisphereLight)
  fill.color.setRGB(.91,1.15,1.52)
  fill.groundColor.setRGB(.46,.345,.19)
  scene.add(woods,sun.target)
  sun.shadow.mapSize.set(4096,4096)
  function aim(version,distance,bearing,altitude,mode='photo',below=false,seconds=0){
    if(version===2&&!trees[2])plant(grow(current,secondSeed))
    const {grove,focus}=trees[version]
    for(let i=0;i<trees.length;i++){
      trees[i].grove.group.visible=i===version
      trees[i].field.visible=i===version&&mode==='photo'
    }
    if(distance===.3){
      camera.position.copy(below?focus.below:focus.above)
      camera.lookAt(focus.target)
      camera.fov=32
    }else if(distance===foot){
      camera.position.set(0,.61,foot)
      camera.lookAt(0,.84,0)
      camera.fov=52
    }else{
      camera.position.set(0,1.65,distance)
      camera.rotation.set(distance===2?Math.atan2(.45,2):distance===8?.525:Math.atan2(7.55,distance),0,0)
      camera.fov=distance===2?54:distance===8?71:distance===25?50:22
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const black=mode==='silhouette',alt=altitude*Math.PI/180
    woods.visible=mode==='photo'
    renderer.toneMapping=black?T.NoToneMapping:T.AgXToneMapping
    // Isolate the tree in the timing pass, preserving the sky's lighting.
    const air=skies?.get(bearing+','+altitude)??{sky,haze}
    scene.background=mode==='photo'?air.sky:paper
    scene.environment=black?null:air.sky
    scene.environmentIntensity=.27
    scene.fog=black?null:air.haze
    fill.intensity=black?0:2.28
    sun.intensity=black?0:6
    sun.color.setRGB(1,.74+.21*Math.sin(alt),.45+.36*Math.sin(alt))
    if(air.sun)sun.color.copy(air.sun)
    // Resolve the veins and their shadows on the same scale in each
    // pair. Keep the full depth range for occluders higher up the tree.
    const span=distance===.3?1.45:distance<=foot?4.5:14
    if(distance===.3)sun.target.position.copy(focus.target)
    else sun.target.position.set(0,distance<=foot?2.1:8.5,0)
    sun.target.updateMatrixWorld()
    const shadow=sun.shadow.camera
    if(shadow.right!==span){
      shadow.left=shadow.bottom=-span
      shadow.right=shadow.top=span
      shadow.updateProjectionMatrix()
      sun.shadow.normalBias=.012*span/14
      sun.shadow.bias=-.00004*span/14
      sun.shadow.radius=3.1
    }
    sun.position.set(Math.sin(bearing)*Math.cos(alt),Math.sin(alt),Math.cos(bearing)*Math.cos(alt))
      .multiplyScalar(68).add(sun.target.position)
    sun.updateMatrixWorld()
    const {site,field,shade,receive}=trees[version]
    if(mode==='photo'){
      const direction=sun.position.clone().sub(sun.target.position).normalize()
      site?.setSun(direction)
      site?.update(camera,seconds)
      shade?.turn(direction)
      // The ground can add further meshes as the camera approaches.
      if(shade)field.traverse(({material})=>{
        for(const m of [material].flat())if(m)m.receivedShadowNode=receive
      })
    }
    grove.update(camera,seconds,calm)
    return grove
  }
  function dispose(){
    for(const {grove,field,site,shade} of trees){grove.dispose();site?.dispose();shade?.dispose();disposeSetting(field)}
    disposeSetting(woods)
    sun.dispose();sky.dispose()
    if(skies)for(const air of skies.values())air.sky.dispose()
  }
  return {scene,camera,trees,aim,sun,dispose}
}

function adapter(renderer,native){
  if(native){
    if(!renderer.backend.isWebGPUBackend)throw Error('Native WebGPU required')
    const info=renderer.backend.device.adapterInfo
    if(info?.isFallbackAdapter)throw Error('Hardware adapter required')
    return [info?.vendor,info?.architecture,info?.description].filter(Boolean).join(' ')||'WebGPU'
  }
  const gl=renderer.backend.gl,ext=gl.getExtension('WEBGL_debug_renderer_info')
  return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
}

// Pace draws before each measurement. The measured interval ends at
// GPU completion. A one-pixel read fences the WebGL command stream.
async function start(reference,{ground,weather}={}){
  // One node renderer draws both columns. WebGL 2 is its second backend.
  const gpu=location.search==='?WebGPU'
  const renderer=new GPU.WebGPURenderer({...rendererOptions,forceWebGL:!gpu})
  await renderer.init()
  renderer.setSize(width,height)
  document.body.append(renderer.domElement)
  const device=adapter(renderer,gpu)
  if(/swiftshader|llvmpipe|lavapipe|software|basic render|\bwarp\b/i.test(device))throw Error('Hardware GPU required')
  const setting=[ground?'GroundsJS':'plain floor']
  let skies=null
  if(weather)skies=await bakeSkies(GL,weather,Object.values(azimuth),elevations)
  setting.push(skies?'AllWeatherJS':'plain sky')
  const study=createStudy(renderer,true,reference,{skies,ground})
  const {scene,camera,trees,aim}=study
  const gl=gpu?null:renderer.backend.gl,pixel=new Uint8Array(4)
  const pair=document.createElement('canvas')
  pair.width=2*width;pair.height=height
  const ctx=pair.getContext('2d',{alpha:false})
  const compiled=new Set()
  let last=-Infinity
  async function pace(){
    do{await new Promise(resolve=>requestAnimationFrame(resolve))}while(performance.now()-last<1000/60-.5)
    last=performance.now()
  }
  async function complete(){
    if(gpu)await renderer.backend.device.queue.onSubmittedWorkDone()
    else gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
  }
  async function still(version,d,bearing,altitude,mode,below){
    const grove=aim(version,d,bearing,altitude,mode,below)
    const program=mode+'-'+version+(d>32?'-middle':'-near')
    if(!compiled.has(program)){
      await renderer.compileAsync(scene,camera)
      compiled.add(program)
    }
    await pace()
    renderer.render(scene,camera)
    await complete()
    const active=grove.group.children.filter(m=>m.visible)
    const triangles=active.reduce((a,m)=>a+m.geometry.drawRange.count/3,0)
    if(!triangles||active.length!==1)throw Error('Unexpected distance band')
    return {seed:trees[version].seed,triangles,close:grove.closeTriangles,position:camera.position.toArray(),
      rotation:camera.rotation.toArray(),fov:camera.fov,sun:study.sun.position.toArray()}
  }
  async function timing(d){
    const series=[[],[]]
    for(let i=0;i<32;i++)for(let j=0;j<2;j++){
      const v=(i+j)%2
      await pace()
      const start=performance.now()
      aim(v,d,azimuth.side,25,'tree',false,i/60)
      renderer.render(scene,camera)
      await complete()
      if(i>=7)series[v].push(performance.now()-start)
    }
    return series
  }
  async function sweep(k,n){
    const t=k/(n-1),angle=azimuth.front+(azimuth.back-azimuth.front)*t
    for(let v=0;v<2;v++){
      await pace()
      aim(v,25,angle,25+30*Math.sin(Math.PI*t))
      renderer.render(scene,camera)
      // Queue the canvas copy before yielding. Presentation can discard
      // the drawing buffer while an asynchronous GPU fence is pending.
      ctx.drawImage(renderer.domElement,v*width,0)
      await complete()
    }
    return pair.toDataURL('image/webp',.94).split(',')[1]
  }
  window.oak={still,timing,sweep,device,setting:setting.join(' and '),get bakeMs(){return trees.map(t=>t.bakeMs)},dispose(){
    study.dispose()
    renderer.dispose()
  }}
  document.querySelector('output').dataset.ready='yes'
}

export function launch(reference,host){
  start(reference,host).catch(error=>{
    const status=document.querySelector('output')
    status.dataset.ready='error'
    status.textContent=error.message
  })
}
