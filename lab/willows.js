import {bar,drawn,piece,pictureHeight} from './bar.js'
import { riverbank } from './riverbank.js'
import * as T from 'three'
import { growPollard, growTree } from '../src/trees.js'
import { createGrove } from '../src/grove.js'

const renderer = new T.WebGLRenderer({antialias:true})
document.body.append(renderer.domElement)
const scene = new T.Scene(), camera = new T.PerspectiveCamera(49,1,.05,300)
scene.background = new T.Color(0xc4dfef)
scene.fog = new T.FogExp2(scene.background,.009)
const sun = new T.DirectionalLight(0xffedc1,3.55)
sun.position.set(-3,12,-29)
sun.target.position.set(0,0,-5)
scene.add(sun.target)
// Cool fill reflected from the water lifts the shaded side of the bark.
const bounce=new T.DirectionalLight(0xc9e4ff,.84)
bounce.position.set(-5,2,4)
scene.add(bounce)
scene.add(sun,new T.HemisphereLight(0xe4f3ff,0xba9561,1.56))
const draw=riverbank(scene,renderer,sun)
const species = [3,7,11,13].map((seed,i)=>['close','full','mid','low','far'].map((detail,j)=>{
  const options={seed,detail}
  return {tree:i%2?growPollard(options):growTree('willow',options),upTo:[5,16,36,90,Infinity][j]}
}))
const places=Array.from({length:16},(_,i)=>({at:[Math.sin(i*4),0,-9*i],tree:i%4,turn:i*1.72,scale:1-.13*Math.sin(i)}))
const material = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
const grove=createGrove(species,places,{wood:material,leaves:material,glow:.58,cull:true})
scene.add(grove.group)
const slider=document.querySelector('input'), stats=document.querySelector('output')
const views=[[-10,1.7,15,0,3.8,-3],[1.3,1.7,2.4,0,1.45,0],[-6.3,1.7,-5.75,-.75,2.28,-9],[-6,1.7,13,0,4.7,-3],[-5,1.7,6,0,3,0],[-44,1.7,21,0,4,-26],[.36,1.7,1.12,0,1.21,0]]
const wind=new T.Vector3()
const buttons=document.querySelectorAll('button'), dateLabel=document.querySelector('span')
const names=['Spring','Summer','Autumn','Winter','Spring']
let lastTriangles=-1,lastCalls=-1,date=1
function season(){
  date=+slider.value
  dateLabel.textContent=names[Math.round(date)]
  slider.setAttribute('aria-valuetext',dateLabel.textContent)
  for(const levels of species)for(const {tree} of levels)tree.setSeason(date)
}
function select(i){
  const [x,y,z,a,b,c]=views[i]
  camera.position.set(x,y,z); camera.lookAt(a,b,c)
  wind.set(i===4?2.8:.35,0,.1)
  buttons.forEach((button,j)=>button.setAttribute('aria-pressed',j===i))
  if(i===3 || date===3){
    slider.value=i===3?3:1
    season()
  }
}
slider.oninput=season
function resize(){
  camera.aspect=innerWidth/pictureHeight()
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth,pictureHeight())
}
window.onresize=resize
resize()
select(0)
const stops=[0,2,3,4,6]
const tour=bar('willows',{settings:'nav',counts:'output',views:[
  piece('River willows','Look for reflections in the water.','summer'),
  piece('Pollard','New shoots rise from a cut trunk.'),
  piece('Winter river','Trace the bare branches against the sky.','copper'),
  piece('River breeze','Watch the long branches stream sideways.'),
  piece('Willow bark','Follow the ridges down to the water.','gold')
],show:i=>select(stops[i])})
buttons.forEach((button,i)=>button.onclick=()=>{
  select(i)
  if(stops.includes(i))tour.select(stops.indexOf(i))
  else tour.update(piece(i===1?'Willow close up':'River bend','Watch the leaves above the water.'))
})
renderer.setAnimationLoop(time=>{
  grove.update(camera,time*.001,wind)
  draw(camera,time*.001,date)
  drawn()
  const {triangles,calls}=renderer.info.render
  if(lastTriangles!==triangles||lastCalls!==calls){
    lastTriangles=triangles; lastCalls=calls
    stats.textContent=triangles+' triangles · '+calls+' calls including reflection and shadows'
  }
})
