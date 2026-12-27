import * as T from 'three'
import { growPollard, growTree } from '../src/trees.js'
import { createGrove } from '../src/grove.js'

const renderer = new T.WebGLRenderer({antialias:true})
document.body.append(renderer.domElement)
const scene = new T.Scene(), camera = new T.PerspectiveCamera(49,1,.05,300)
scene.background = new T.Color(0xd5e6e9)
scene.fog = new T.FogExp2(scene.background,.009)
const sun = new T.DirectionalLight(0xffefd0,2.4)
sun.position.set(-5,7,3)
scene.add(sun,new T.HemisphereLight(0xe4f3ff,0xa18b69,1.52))
function ground(x,y,color){
  const mesh = new T.Mesh(new T.PlaneGeometry(200,400),new T.MeshLambertMaterial({color}))
  mesh.rotation.x=-Math.PI/2
  mesh.position.set(x,y,0)
  scene.add(mesh)
}
ground(96,0,0x899455)
ground(-104,-.06,0x69979e)
const species = [3,7,11,13].map((seed,i)=>['close','full','mid','low','far'].map((detail,j)=>{
  const options={seed,detail}
  return {tree:i%2?growPollard(options):growTree('willow',options),upTo:[5,16,36,90,Infinity][j]}
}))
const places=Array.from({length:16},(_,i)=>({at:[Math.sin(i*4),0,-9*i],tree:i%4,turn:i*1.72,scale:1-.13*Math.sin(i)}))
const material = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
const grove=createGrove(species,places,{wood:material,leaves:material,glow:.26,cull:true})
scene.add(grove.group)
const slider=document.querySelector('input'), stats=document.querySelector('output')
const views=[[-7,1.7,12,0,4,-3],[1,1.7,2,0,1.45,0],[-2,1.7,-6,-.75,2,-9],[-6,1.7,10,0,4,-3],[-5,1.7,6,0,3,0],[-44,1.7,21,0,4,-26]]
const wind=new T.Vector3()
let view=0
function season(){
  for(const levels of species)for(const {tree} of levels)tree.setSeason(+slider.value)
}
function select(i){
  view=i
  const [x,y,z,a,b,c]=views[i]
  camera.position.set(x,y,z); camera.lookAt(a,b,c)
  wind.set(i===4?2.8:.35,0,.1)
  slider.value=i===3?3:1
  season()
}
document.querySelectorAll('button').forEach((button,i)=>button.onclick=()=>select(i))
slider.oninput=season
function resize(){
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,innerHeight)
}
window.onresize=resize
resize()
select(0)
renderer.setAnimationLoop(time=>{
  grove.update(camera,time*.001,wind)
  renderer.render(scene,camera)
  const {triangles,calls}=renderer.info.render
  if(!stats.textContent||stats.dataset.view!==String(view)){
    stats.dataset.view=view
    stats.textContent=triangles+' triangles · '+calls+' calls including ground and water'
  }
})
