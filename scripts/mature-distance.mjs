import * as GL from 'three'
import * as GPU from 'three/webgpu'
import {growMatureTree} from '../src/trees.js'
import {farReach,viewSpan,viewTexels} from '../src/tree-projection.js'
import {createMatureGrove} from '../src/grove.js'
import {matureMaterial} from '../src/grove-nodes.js'
import {aimSun,lightGrove} from '../lab/mature-light.js'
import {inlineDisplay} from '../lab/mature-output.js'

// The CPU reference uses the same camera and set of tall trees. Keep the
// viewer fixed and move only the distance observer, below crown centre.
export const specimens=[['beech',40,42],['oak',40,42],['horseChestnut',24,42],
  ['birch',40,7],['linden',36,1],['plane',40,42]]
export const framing={fov:21,eye:.53,distance:3.4,bands:[14,70,260]}
export const nativeView={width:1920,height:1080,nearFov:86,fov:54,eye:1.65}
export const flight=[.86,.94,1,1.06,1.14]
export const cuts=[['near','middle'],['middle','far']]
export const captures=[
  ['WebGPU','near'],['WebGPU','middle'],['WebGPU','far'],['WebGPU','far',true],
  ['WebGL2','far']
]

export function comparison(renderer,gpu,aspect=1){
  const T=gpu?GPU:GL
  const camera=new T.PerspectiveCamera(framing.fov,aspect,.012,1200)
  const observer=new T.PerspectiveCamera(nativeView.fov,aspect)
  const travel=new T.PerspectiveCamera(nativeView.fov,nativeView.width/nativeView.height,.012,1200)
  const ranges=['near','middle','far']
  let scene,grove,ground,sun,height
  function dispose(){
    if(grove){
      grove.dispose()
      ground.geometry.dispose()
      ground.material.dispose()
      sun.dispose()
      grove=null
    }
  }
  function load(tree,metres,seed){
    height=metres
    const t=performance.now()
    dispose()
    const specimen=growMatureTree(tree,{height,seed,age:70,season:'summer'})
    scene=new T.Scene()
    const lights=lightGrove(T,renderer,scene,'sun',specimen.ground)
    ground=lights.ground
    sun=lights.sun
    if(height>20){
      const s=height*1.25
      Object.assign(sun.shadow.camera,{left:-s,right:s,bottom:-s,top:s})
      sun.shadow.camera.updateProjectionMatrix()
    }
    camera.position.set(0,height*framing.eye,height*framing.distance)
    camera.lookAt(0,height*framing.eye,0)
    grove=createMatureGrove([specimen],[{at:[0,0,0]}],gpu?{material:matureMaterial}:{})
    scene.add(grove.group)
    if(gpu)inlineDisplay(renderer,scene,ground,grove)
    return Math.round(performance.now()-t)
  }
  function update(view,band,opposite){
    const i=ranges.indexOf(band)
    if(i<0&&band!=null)throw Error('Unknown distance level: '+band)
    const eye=i<0?view:observer
    if(i>=0)eye.position.set(0,view.position.y,framing.bands[i])
    grove.update(eye,0,{x:0,z:0})
    const meshes=grove.group.children,active=meshes.filter(mesh=>mesh.visible)
    const triangles=active.reduce((count,m)=>count+m.geometry.drawRange.count/3,0)
    if(i>=0&&(active.length!==1||active[0]!==meshes[i]||triangles!==grove.triangles[0][i]))
      throw Error('Distance level not isolated: '+band)
    aimSun(sun,'sun')
    if(opposite)sun.position.x*=-1
    sun.updateMatrixWorld()
    return {scene,camera:view,observer:eye,sun,mesh:active[0],triangles,
      levels:active.map(m=>ranges[meshes.indexOf(m)])}
  }
  function select(band,opposite=false){
    return update(camera,band,opposite)
  }
  function atSwitch(index,factor=1,band){
    // Fit the tall foreground branches even at 86% of the first cut.
    // Keep the lens constant across each five-frame strip.
    travel.fov=index?nativeView.fov:nativeView.nearFov
    travel.updateProjectionMatrix()
    const span=height*viewSpan
    const cut=index?farReach(travel,span,viewTexels):32
    const distance=factor*cut,y=nativeView.eye,z=Math.sqrt(distance**2-y**2)
    // Centre the angular extent. Keep eye-to-foot distance exact.
    travel.position.set(0,y,z)
    const top=index?Math.atan2(height-y,z):Math.atan2(1.08*height-y,z-.44*height)
    travel.rotation.x=(top-Math.atan2(y,z))*.5
    travel.updateMatrixWorld()
    const frame=update(travel,band,false)
    if(!band){
      const expected=cuts[index].filter((_,i)=>i?factor>=.88:factor<=1.12)
      if(frame.levels.join()!==expected.join())throw Error('Unexpected switch at '+distance+' m')
    }
    // Project neighbours at the corners, including foreshortening.
    let texel=0
    if(index){
      const step=span/viewTexels
      const screen=(x,y)=>{
        const p=new T.Vector3(x,y,0).project(travel)
        return p.set(p.x*nativeView.width/2,p.y*nativeView.height/2,0)
      }
      for(const sign of [-1,1])for(const dy of [-1,1]){
        const x=sign*span/2,y=dy>0?span:0,a=screen(x,y)
        texel=Math.max(texel,a.distanceTo(screen(x-sign*step,y)),a.distanceTo(screen(x,y-dy*step)))
      }
      if(factor>=.88&&texel>1.5)throw Error('Far texel exceeds 1.5 px: '+texel)
    }
    return {...frame,cut,distance,texel:index?texel:undefined}
  }
  return {load,select,atSwitch,dispose}
}

async function start(){
  const gpu=new URLSearchParams(location.search).get('backend')==='WebGPU'
  const T=gpu?GPU:GL
  const options={antialias:true,powerPreference:'high-performance'}
  const renderer=gpu?new T.WebGPURenderer(options):new T.WebGLRenderer(options)
  if(gpu)await renderer.init()
  renderer.setSize(innerWidth,innerHeight)
  document.body.append(renderer.domElement)
  const name=gpu&&renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'
  const status=document.querySelector('output')
  const {load,select,atSwitch}=comparison(renderer,gpu,innerWidth/innerHeight)
  async function capture(band,opposite,index,factor){
    const native=index!==undefined
    const {scene,camera,observer,sun,triangles,levels,distance,cut,texel}=native?
      atSwitch(index,factor,band):select(band,opposite)
    const width=native?nativeView.width:1600,height=native?nativeView.height:900
    if(renderer.domElement.width!==width)renderer.setSize(width,height)
    if(gpu&&!native)await renderer.compileAsync(scene,camera)
    for(let n=0;n<(native?1:2);n++){
      await new Promise(resolve=>requestAnimationFrame(resolve))
      renderer.render(scene,camera)
      if(gpu)await renderer.backend.device?.queue.onSubmittedWorkDone()
    }
    return {triangles,levels,distance,cut,texel,fov:camera.fov,position:camera.position.toArray(),
      sun:sun.position.toArray(),observer:observer.position.toArray()}
  }
  window.comparison={load,capture}
  status.dataset.ready=name
}
if(typeof window!=='undefined')start().catch(error=>{
  const status=document.querySelector('output')
  status.textContent=error.message
  status.dataset.ready='error'
})
