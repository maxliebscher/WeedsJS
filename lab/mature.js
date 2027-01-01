import {studyPark} from './park-day.js'
import {bar,drawn,piece,pictureHeight} from './bar.js'
import * as GL from 'three'
import * as GPU from 'three/webgpu'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {growMatureTree} from '../src/trees.js'
import {createMatureGrove} from '../src/grove.js'
import {matureMaterial} from '../src/grove-nodes.js'
import {aimSun,lightGrove} from './mature-light.js'
import {inlineDisplay} from './mature-output.js'
import {matureView} from './mature-view.js'

document.querySelector('details').open=innerWidth>700
const query=new URLSearchParams(location.search)
for(const field of document.querySelectorAll('select')){
  const value=query.get(field.name)
  if(Array.from(field.options).some(option=>option.value===value))field.value=value
}
const seedField=document.querySelector('[name=seed]')
if(query.get('seed')&&Number.isSafeInteger(Number(query.get('seed'))))seedField.value=Number(query.get('seed'))
const angle=document.querySelector('[name=side]')
function labelAngles(view){
  const names=view==='joint'?['Below','Opposite','Above']:
    view==='leaf'?['Face','Left','Right']:['Main','+120°','−120°']
  for(let i=0;i<names.length;i++)angle.options[i].textContent='ABC'[i]+' · '+names[i]
}
const wind=document.querySelector('[name=wind]')
wind.checked=query.has('wind')||!location.search
const backend=query.get('backend')
if(backend)seedField.form.addEventListener('formdata',e=>e.formData.set('backend',backend))
const age=seedField.form.elements.age
if(query.has('age'))age.value=query.get('age')
const {tree,season,view}=Object.fromEntries(new FormData(document.querySelector('form')))
const status=document.querySelector('output')
async function start(){
  const gpu=backend==='WebGPU',T=gpu?GPU:GL
  const scene=new T.Scene()
  const options={antialias:true,powerPreference:'high-performance'}
  const renderer=gpu?new GPU.WebGPURenderer(options):new GL.WebGLRenderer(options)
  if(gpu)await renderer.init()
  document.body.append(renderer.domElement)
  const specimen=growMatureTree(tree,{height:18,seed:seedField.valueAsNumber,age:age.valueAsNumber,season})
  const {ground,sun}=lightGrove(T,renderer,scene,view,specimen.ground)
  labelAngles(view)
  const shot=matureView(view,specimen,Number(angle.value))
  const camera=new T.PerspectiveCamera(shot.fov,1,.012,1200)
  camera.position.copy(shot.eye)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.target.copy(shot.target)
  controls.update()
  function resize(){
    camera.aspect=innerWidth/pictureHeight()
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth,pictureHeight())
  }
  resize()
  window.addEventListener('resize',resize)
  const grove=createMatureGrove([specimen],[{at:[0,0,0]}],gpu?{material:matureMaterial}:{})
  scene.add(grove.group)
  const dome=studyPark(T,scene,ground,sun,camera)
  if(gpu)inlineDisplay(renderer,scene,ground,grove,dome)
  const name=gpu&&renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'
  const air={x:0,z:0}
  let pendingView='',reported=-1
  function draw(time=0){
    grove.update(camera,time*.001,air)
    renderer.render(scene,camera)
    drawn()
    if(reported!==grove.closeTriangles){
      reported=grove.closeTriangles
      status.textContent=name+' · '+grove.triangles[0].join(' / ')+' triangles · Close +'+reported+' · Drag to orbit, scroll to zoom'
    }
    if(pendingView){
      status.dataset.side=angle.value
      status.dataset.view=pendingView
      pendingView=''
    }
  }
  if(gpu){
    grove.update(camera,0,air)
    await renderer.compileAsync(scene,camera)
  }
  let frame=0,last=-Infinity
  function animate(time){
    frame=0
    if(time-last<1000/60-.5){redraw();return}
    last=time
    draw(time)
    if(wind.checked)redraw()
  }
  function redraw(){
    if(!frame)frame=requestAnimationFrame(animate)
  }
  function toggleWind(){
    air.x=wind.checked?.35:0
    air.z=wind.checked?.14:0
    redraw()
  }
  controls.addEventListener('change',redraw)
  window.addEventListener('resize',redraw)
  wind.addEventListener('change',toggleWind)
  toggleWind()
  await new Promise(resolve=>requestAnimationFrame(resolve))
  if(gpu&&!wind.checked){
    // Present again on a fresh frame after the first shadow pass.
    await renderer.backend.device?.queue.onSubmittedWorkDone()
    await new Promise(resolve=>requestAnimationFrame(resolve))
    draw()
  }
  // Inspect the same live mesh without waiting for another atlas bake.
  const selector=document.querySelector('[name=view]')
  function changeView(){
    const next=selector.value,shot=matureView(next,specimen,Number(angle.value))
    status.dataset.view=''
    pendingView=next
    labelAngles(next)
    aimSun(sun,next)
    camera.position.copy(shot.eye)
    camera.fov=shot.fov
    camera.updateProjectionMatrix()
    controls.target.copy(shot.target)
    controls.update()
    redraw()
  }
  selector.addEventListener('change',changeView)
  angle.addEventListener('change',changeView)
  status.dataset.side=angle.value
  status.dataset.view=view
  const shots=['sun','leaf','bark1','root','back']
  const treeName=seedField.form.elements.tree.selectedOptions[0].text
  const tour=bar('mature',{settings:'form',counts:'output',initial:shots.indexOf(view),views:[
    piece(treeName,'Follow the low sun across the crown.',season==='autumn'?'copper':'gold'),
    piece('Single leaf','Look for the veins in a leaf.'),
    piece('Bark','See how the ridges catch the light.','summer'),
    piece('Roots','Trace the trunk into the ground.'),
    piece('Backlit crown','Look through the leaves towards the sun.','gold')
  ],show(i){selector.value=shots[i];angle.value='0';changeView()}})
  selector.addEventListener('change',()=>{
    if(shots.includes(selector.value))tour.select(shots.indexOf(selector.value))
    else tour.update(piece(treeName,'Follow the grain into the branches.'))
  })
  status.dataset.ready=name
}
start().catch(error=>{status.textContent=error.message;status.dataset.ready='error'})
