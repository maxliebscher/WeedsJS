import {studyPark} from './park-day.js'
import {bar,drawn,pictureHeight,piece} from './bar.js'
import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createClimbingPlant} from '../src/arches.js'
import {guides} from './arch-guides.js'

const params=new URLSearchParams(location.search)
const form=document.querySelector('form')
const choices={site:['arch','tunnel','pergola'],species:['houseVine','climbingRose','ivy'],
  season:['summer','spring','autumn','winter'],lod:['near','mid','far'],view:['eye','close','far','foot']}
for(const [name,values] of Object.entries(choices)){
  const select=document.createElement('select')
  select.name=name
  select.setAttribute('aria-label',name)
  for(const value of values)select.add(new Option(value,value))
  if(values.includes(params.get(name)))select.value=params.get(name)
  form.insertBefore(select,form.querySelector('label'))
}
const renderer=new T.WebGLRenderer({antialias:true})
document.body.append(renderer.domElement)
const scene=new T.Scene(),camera=new T.PerspectiveCamera(43,1,.01,100)
const controls=new OrbitControls(camera,renderer.domElement)
scene.background=new T.Color(0xe4edf0)
scene.add(new T.HemisphereLight(0xfffaff,0xe3ceaa,1.8))
const sun=new T.DirectionalLight(0xfff2d5,2.1)
sun.position.set(4,6,2)
scene.add(sun)
const ground=new T.Mesh(new T.PlaneGeometry(120,120),new T.MeshStandardMaterial({color:0xb8bb9b}))
ground.rotation.x=-Math.PI/2
scene.add(ground)
studyPark(T,scene,ground,sun,camera)
const metal=new T.MeshStandardMaterial({color:0x39463d})
const frame=new T.Group()
scene.add(frame)
let plant
function build(){
  const {site,species,season,lod,view,fruit}=Object.fromEntries(new FormData(form))
  if(plant){
    scene.remove(plant.mesh)
    plant.dispose()
    for(const child of frame.children)child.geometry.dispose()
    frame.clear()
  }
  const curves=guides(site)
  const tubes=curves.map(curve=>new T.TubeGeometry(curve,64,.033,8,false))
  frame.add(new T.Mesh(mergeGeometries(tubes),metal))
  const start=performance.now()
  plant=createClimbingPlant({curves,species,season,lod,fruit:!!fruit,seed:42})
  const ms=performance.now()-start
  scene.add(plant.mesh)
  form.querySelector('output').value=Math.round(plant.mesh.geometry.index.count/3).toLocaleString()+' triangles · '+ms.toFixed(1)+' ms'
  camera.position.set(...(view==='foot'?[1.32,.37,1]:view==='close'?[1.32,2.25,1.05]:view==='far'?[5,3,10]:[.34,1.7,4.7]))
  controls.target.set(...(view==='foot'?[1,.4,0]:view==='close'?[.77,2.32,0]:[0,1.5,0]))
  controls.update()
}
function resize(){
  camera.aspect=innerWidth/pictureHeight()
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,pictureHeight())
}
window.onresize=resize
form.onchange=build
resize()
build()
function render(t){
  plant.update(t*.001)
  renderer.render(scene,camera)
  drawn()
  if(!t)Object.assign(renderer.domElement.dataset,{ready:true,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles})
  if(!params.has('pause'))requestAnimationFrame(render)
}
render(0)
const sites=choices.site
const tour=bar('arches',{settings:'form',initial:sites.indexOf(form.elements.site.value),views:[
  piece('Garden arch','Follow the vines over the arch.'),
  piece('Green tunnel','Look along the path through the leaves.'),
  piece('Pergola','Look up at the roof of leaves.','summer')
],show(i){form.elements.site.value=sites[i];build();if(params.has('pause'))render(0)}})
form.addEventListener('change',()=>tour.select(sites.indexOf(form.elements.site.value)))
