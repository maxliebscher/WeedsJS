import {bar,drawn,piece} from './bar.js'
import * as T from 'three'
import {createPlantGeometry} from '../src/geometry.js'
import {applyLeafTransmission} from '../src/transmission.js'

// A common viewing distance, with specimen sizes fitted to the same strip.
const plants=[
  ['woodFern','Wood fern',1.04,.3],['hollyhock','Hollyhock',1.49,.89],
  ['chard','Chard',.92,-.6],['blueFescue','Blue fescue',.77,0],
  ['sunflower','Sunflower',1.95,.35],['butterbur','Butterbur',1.08,-.28],
  ['yellowIris','Yellow iris',1.39,.53],['dahlia','Dahlia',1.15,.85],
  ['maize','Maize',1.62,.68],['hazel','Hazel',1.29,-.45]
]
const spacing=1.2,span=plants.length*spacing,distance=12,aspect=3.5

export function backlightRow(){
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(T.MathUtils.radToDeg(2*Math.atan(span/(2*distance*aspect))),aspect,.05,60)
  camera.position.set(0,.35,distance)
  camera.lookAt(0,.88,0)
  camera.updateMatrixWorld()
  const sun=new T.DirectionalLight(0xffedcc,6.6)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,1024)
  Object.assign(sun.shadow.camera,{left:-7,right:7,top:2.1,bottom:-2.1,near:.1,far:34})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias=-.00015
  sun.shadow.normalBias=.001
  sun.target.position.y=.75
  scene.add(sun,sun.target,new T.HemisphereLight(0xe4f0ff,0xa89576,1.05))
  const ground=new T.Mesh(new T.PlaneGeometry(50,30),new T.MeshStandardMaterial({color:0x777658,roughness:1}))
  ground.rotation.x=-Math.PI/2
  ground.receiveShadow=true
  scene.add(ground)
  const row=plants.map(([species,label,height,turn],i)=>{
    const g=createPlantGeometry(species,{lod:'near',seed:7,maturity:.42})
    g.rotateY(turn)
    const size=g.boundingBox.getSize(new T.Vector3()),center=g.boundingBox.getCenter(new T.Vector3())
    const scale=Math.min(height/size.y,spacing*.89/size.x)
    g.translate(-center.x,-g.boundingBox.min.y,-center.z)
    const off=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:g.userData.material.roughness})
    const on=applyLeafTransmission(off.clone(),{species,plant:true})
    const mesh=new T.Mesh(g,on)
    mesh.scale.setScalar(scale)
    mesh.position.x=((i+.5)*spacing-span*.5)*.964
    mesh.castShadow=mesh.receiveShadow=true
    mesh.name=label
    scene.add(mesh)
    return {mesh,on,off}
  })
  function set(degrees,enabled){
    const a=degrees*Math.PI/180
    const direction=new T.Vector3(Math.sin(a),.102,Math.cos(a)).normalize()
    sun.position.copy(sun.target.position).addScaledVector(direction,15)
    for(const {mesh,on,off} of row)mesh.material=enabled?on:off
    return direction
  }
  function dispose(){
    for(const {mesh,on,off} of row){mesh.geometry.dispose();on.dispose();off.dispose()}
    sun.shadow.dispose()
    ground.material.dispose();ground.geometry.dispose()
  }
  function fit(width,height){
    camera.aspect=width/height
    // Keep the whole row in frame without stretching the specimens.
    const vertical=span/Math.min(camera.aspect,aspect)
    camera.fov=T.MathUtils.radToDeg(2*Math.atan(vertical/(2*distance)))
    camera.updateProjectionMatrix()
  }
  return {scene,camera,sun,row,set,fit,dispose}
}

function start(){
  const canvas=document.querySelector('canvas'),sky=canvas.parentElement
  const viewport=sky.closest('.view')
  viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)*.5
  const labels=document.querySelector('ol'),angle=document.querySelector('#angle')
  const through=document.querySelector('#through'),degrees=document.querySelector('#degrees')
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio))
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const {scene,camera,row,set,fit,dispose}=backlightRow()
  for(const {mesh} of row){
    const item=document.createElement('li')
    item.textContent=mesh.name
    labels.append(item)
  }
  let frame=0,last=-Infinity,previous,width=0,height=0
  function draw(now){
    if(now-last<1000/60-.5){frame=requestAnimationFrame(draw);return}
    frame=0;last=now
    const value=Number(angle.value)
    degrees.value=value+'°'
    const dir=set(value,through.checked)
    if(width!==canvas.clientWidth||height!==canvas.clientHeight){
      width=canvas.clientWidth;height=canvas.clientHeight
      if(!width||!height)return
      fit(width,height)
      renderer.setSize(width,height,false)
    }
    const disc=camera.position.clone().addScaledVector(dir,30).project(camera)
    sky.style.setProperty('--x',dir.z<0?50*(1+disc.x)+'%':'-100%')
    sky.style.setProperty('--y',50*(1-disc.y)+'%')
    renderer.shadowMap.needsUpdate=previous!==value
    previous=value
    renderer.render(scene,camera)
    drawn()
  }
  function invalidate(){if(!frame)frame=requestAnimationFrame(draw)}
  const observer=new ResizeObserver(invalidate)
  observer.observe(canvas)
  angle.addEventListener('input',invalidate)
  through.addEventListener('change',invalidate)
  invalidate()
  bar('backlight',{settings:'header',views:[
    piece('Backlight','Look for sunlight passing through leaves.','copper'),
    piece('Side light','Compare the shadows along the row.','summer'),
    piece('Front light','See the colours facing the sun.','gold')
  ],show(i){angle.value=[174,90,10][i];invalidate()}})
  window.addEventListener('pagehide',e=>{
    if(e.persisted)return
    observer.disconnect();cancelAnimationFrame(frame);dispose();renderer.dispose()
  })
}

if(typeof document!=='undefined')start()
