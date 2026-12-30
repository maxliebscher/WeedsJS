import * as GL from 'three'
import * as GPU from 'three/webgpu'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {growMatureTree} from '../src/trees.js'
import {createMatureGrove} from '../src/grove.js'
import {matureMaterial} from '../src/grove-nodes.js'
import {lightGrove} from './mature-light.js'
import {inlineDisplay} from './mature-output.js'

document.querySelector('details').open=innerWidth>700
const query=new URLSearchParams(location.search)
for(const field of document.querySelectorAll('select')){
  const value=query.get(field.name)
  if(Array.from(field.options).some(option=>option.value===value))field.value=value
}
const wind=document.querySelector('[name=wind]')
wind.checked=query.has('wind')
const {tree,season,view,backend}=Object.fromEntries(new FormData(document.querySelector('form')))
const status=document.querySelector('output')
async function start(){
  const gpu=backend==='WebGPU',T=gpu?GPU:GL
  const scene=new T.Scene()
  const renderer=gpu?new GPU.WebGPURenderer({antialias:true}):new GL.WebGLRenderer({antialias:true})
  if(gpu)await renderer.init()
  document.body.append(renderer.domElement)
  const {ground}=lightGrove(T,renderer,scene,view)
  const bark=view.startsWith('bark')
  const camera=new T.PerspectiveCamera(bark?56:54,1,.02,1200)
  camera.position.set(0,bark?1.2:1.65,bark?Number(view.slice(4)):20)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.target.set(0,bark?1.2:8.05,0)
  controls.update()
  function resize(){
    camera.aspect=innerWidth/innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth,innerHeight)
  }
  resize()
  window.addEventListener('resize',resize)
  const specimen=growMatureTree(tree,{height:18,seed:42,age:70,season})
  const grove=createMatureGrove([specimen],[{at:[0,0,0]}],gpu?{material:matureMaterial}:{})
  scene.add(grove.group)
  if(gpu)inlineDisplay(renderer,scene,ground,grove)
  const name=gpu&&renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'
  const air={x:0,z:0}
  function draw(time=0){
    grove.update(camera,time*.001,air)
    renderer.render(scene,camera)
  }
  if(gpu){
    grove.update(camera,0,air)
    await renderer.compileAsync(scene,camera)
  }
  let frame
  function animate(time){
    draw(time)
    frame=requestAnimationFrame(animate)
  }
  function redraw(){
    if(!wind.checked)draw()
  }
  function toggleWind(){
    cancelAnimationFrame(frame)
    air.x=wind.checked?.35:0
    air.z=wind.checked?.14:0
    if(wind.checked)animate(performance.now())
    else draw()
  }
  controls.addEventListener('change',redraw)
  window.addEventListener('resize',redraw)
  wind.addEventListener('change',toggleWind)
  toggleWind()
  if(gpu&&!wind.checked){
    // Present again on a fresh frame after the first shadow pass.
    await renderer.backend.device?.queue.onSubmittedWorkDone()
    await new Promise(resolve=>requestAnimationFrame(resolve))
    redraw()
  }
  status.textContent=name+' · '+grove.triangles[0].join(' / ')+' triangles · Drag to orbit, scroll to zoom'
}
start().catch(error=>{status.textContent=error.message})
