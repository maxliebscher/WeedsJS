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
ground(-104,-.002,0x69979e)
const species = [3,7,11,13].map((seed,i)=>['close','full','mid','low','far'].map((detail,j)=>{
  const options={seed,detail}
  return {tree:i%2?growPollard(options):growTree('willow',options),upTo:[5,16,36,90,Infinity][j]}
}))
const places=Array.from({length:16},(_,i)=>({at:[Math.sin(i*4),0,-9*i],tree:i%4,turn:i*1.72,scale:1-.13*Math.sin(i)}))
// Soft contact at the foot, independent of the shadow map budget.
const shade = new T.Mesh(new T.PlaneGeometry(200,400),new T.ShaderMaterial({
  transparent:true, depthWrite:false,
  uniforms:{roots:{value:places.map(p=>new T.Vector2(p.at[0],p.at[2]))}},
  vertexShader:`varying vec2 world;
    void main(){vec4 p=modelMatrix*vec4(position,1.);world=p.xz;gl_Position=projectionMatrix*viewMatrix*p;}`,
  fragmentShader:`varying vec2 world;
    uniform vec2 roots[16];
    void main(){
      float a=0.;
      for(int i=0;i<16;i++){
        vec2 p=world-roots[i];
        a+=.48*exp(-dot(p,p)*2.)+.31*exp(-dot(p,p)*(i%2==0?.09:.34));
      }
      gl_FragColor=vec4(.05,.06,.025,a);
    }`
}))
shade.position.set(96,.004,0)
shade.rotation.x=-Math.PI/2
scene.add(shade)
const material = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
const grove=createGrove(species,places,{wood:material,leaves:material,glow:.58,cull:true})
scene.add(grove.group)
const slider=document.querySelector('input'), stats=document.querySelector('output')
const views=[[-7,1.7,13,0,4.7,-3],[1,1.7,2,0,1.45,0],[-4.7,1.7,-5,-.75,2.3,-9],[-6,1.7,13,0,4.7,-3],[-5,1.7,6,0,3,0],[-44,1.7,21,0,4,-26]]
const wind=new T.Vector3()
let lastTriangles=-1,lastCalls=-1
function season(){
  for(const levels of species)for(const {tree} of levels)tree.setSeason(+slider.value)
}
function select(i){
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
  if(lastTriangles!==triangles||lastCalls!==calls){
    lastTriangles=triangles; lastCalls=calls
    stats.textContent=triangles+' triangles · '+calls+' calls including bank and water'
  }
})
