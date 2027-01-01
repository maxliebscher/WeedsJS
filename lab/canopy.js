import {bar,drawn,pictureHeight} from './bar.js'
import * as T from 'three/webgpu'
import {mix,mx_noise_float,positionWorld,vec3} from 'three/tsl'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {growCanopy} from '../src/canopy/tree.js'
import {createCanopy} from '../src/canopy/forest.js'
import {prepareTree} from '../src/canopy/prepare.js'
import {growMatureTree} from '../src/trees.js'
import {createMatureGrove} from '../src/grove.js'
import {matureMaterial} from '../src/grove-nodes.js'
import {createSurfaces,loadTextures} from 'groundsjs/nodes'
import {createGrounds} from 'groundsjs'
import {createMeadow} from './meadow.js'

// ?tree=oak&seed=1&distance=30&light=front|side|back|overcast&eye=1.7&old
// &linear leaves out the tone curve, for measuring. &plain drops the grass.
const query=new URLSearchParams(location.search),get=(k,d)=>query.get(k)??d,num=(k,d)=>Number(get(k,d))
const status=document.querySelector('output')
// Bearing of the sun relative to the camera, elevation, sun and sky.
const lights={
  front:{turn:205,rise:42,sun:[1,.93,.82],power:5.2,sky:[.74,.85,1.05],fill:1.5,back:[.36,.55,.86]},
  side:{turn:95,rise:30,sun:[1,.88,.72],power:5.2,sky:[.74,.85,1.05],fill:1.4,back:[.38,.56,.84]},
  back:{turn:14,rise:26,sun:[1,.85,.66],power:5.2,sky:[.70,.82,1.02],fill:1.5,back:[.72,.78,.84]},
  overcast:{turn:200,rise:60,sun:[1,1,1],power:.25,sky:[1,1.04,1.1],fill:3.4,back:[.74,.78,.83]}
}
async function start(){
  const renderer=new T.WebGPURenderer({antialias:true,forceWebGL:query.has('gl'),powerPreference:'high-performance'})
  await renderer.init()
  document.body.append(renderer.domElement)
  renderer.setSize(innerWidth,pictureHeight())
  renderer.toneMapping=query.has('linear')?T.NoToneMapping:query.has('agx')?T.AgXToneMapping:T.ACESFilmicToneMapping;renderer.toneMappingExposure=num('exposure',1.25)
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  const scene=new T.Scene(),light=lights[get('light','front')]??lights.front
  const kind=get('tree','oak'),height=num('height',18),seed=num('seed',1),distance=num('distance',30)
  scene.background=new T.Color(...light.back)
  scene.fog=new T.Fog(new T.Color(...light.back),150,1400)
  const camera=new T.PerspectiveCamera(num('fov',54),innerWidth/pictureHeight(),.05,3000)
  const target=new T.Vector3(0,num('look',Math.min(height*.5,1.7+distance*.42)),0)
  camera.position.set(0,num('eye',1.7),distance)
  const a=light.turn*Math.PI/180,b=light.rise*Math.PI/180
  const sun=new T.DirectionalLight(new T.Color(...light.sun),light.power)
  sun.position.set(Math.sin(a)*Math.cos(b)*80,Math.sin(b)*80,-Math.cos(a)*Math.cos(b)*80)
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:1,far:170})
  sun.shadow.bias=-.0004;sun.shadow.normalBias=.05;sun.shadow.radius=2.5
  scene.add(sun,sun.target,new T.HemisphereLight(new T.Color(...light.sky),new T.Color(.16,.19,.08),light.fill))
  const turf=new T.MeshLambertNodeMaterial(),at=positionWorld.xz
  const patch=mx_noise_float(at.mul(.09)).mul(.5).add(mx_noise_float(at.mul(.9)).mul(.3)).add(mx_noise_float(at.mul(9)).mul(.35)).add(.5)
  turf.colorNode=mix(vec3(.050,.085,.018),vec3(.115,.150,.045),patch.clamp(0,1))
  const soil=new T.Mesh(new T.PlaneGeometry(3000,3000).rotateX(-Math.PI/2),turf)
  soil.receiveShadow=true;scene.add(soil)
  // Earth and old leaves close to the stem, then grass. The soil rises a
  // little towards the tree, as it does around an old one.
  let ground
  if(!query.has('plain')){
    const mound=(x,z)=>{const d=Math.hypot(x,z);return .16*Math.exp(-((d/1.9)**2))+.02*Math.sin(x*.9)*Math.sin(z*.8+1)*Math.min(1,d/3)}
    const bare=(x,z)=>{
      const d=Math.hypot(x,z)+.4*Math.sin(3*Math.atan2(z,x)+1)+.22*Math.sin(x*2.3+z)*Math.sin(z*2.9)
      return Math.min(1,Math.max(0,(d-1.5)/1.3))
    }
    ground=createSurfaces({size:[64,64],cell:.16,grounds:createGrounds({height:mound}),
      layers:['forestFloor',{surface:'lawn',mask:bare}],patches:.8,textures:await loadTextures(),quality:'high',
      tint:[.44,.47,.36],litter:{bedType:'forest',species:['oak'],decay:.75,density:70,deposit:(x,z)=>1-bare(x,z)*.93},sun:sun.position.clone().normalize()})
    soil.position.y=-.06
    scene.add(ground.group,createMeadow({at:(x,z)=>ground.at(x,z)??0,radius:30,tufts:30000,cover:(x,z)=>bare(x,z)**.7*Math.min(1,Math.max(0,(30-Math.hypot(x,z))/14))}))
  }
  const t0=performance.now()
  let grove,grown
  if(query.has('old')){
    const tree=growMatureTree(kind,{seed,height,season:'summer'});grown=performance.now()-t0
    grove=createMatureGrove([tree],[{at:[0,0,0]}],{material:matureMaterial})
  }else{
    const tree=(query.has('far')?prepareTree:growCanopy)(kind,{seed,height});grown=performance.now()-t0
    grove=createCanopy([tree],[{at:[0,0,0],turn:num('turn',0)*Math.PI/180}],{shootPixels:num('shootpixels',26),near:num('near',0),farAt:num('far',1)||1})
  }
  const made=performance.now()-t0
  scene.add(grove.group)
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.copy(target);controls.update()
  const wind=!location.search||query.has('wind')?{x:.7,z:.25}:{x:0,z:0}
  function draw(t){
    const i=grove.update(camera,t,wind,pictureHeight())
    ground?.update(camera,t)
    renderer.render(scene,camera)
    drawn()
    status.textContent=`${renderer.backend.isWebGPUBackend?'WebGPU':'WebGL2'} · grow ${grown.toFixed(0)} ms · set up ${made.toFixed(0)} ms`+
      (i?.triangles?` · ${i.draws} draws · ${(i.triangles/1e3).toFixed(1)} k triangles · close ${i.close} · near ${grove.near.toFixed(1)}`:'')
  }
  addEventListener('resize',()=>{camera.aspect=innerWidth/pictureHeight();camera.updateProjectionMatrix();renderer.setSize(innerWidth,pictureHeight())})
  for(let i=0;i<3;i++){draw(num('t',0));await new Promise(r=>requestAnimationFrame(r))}
  bar('canopy',{counts:'output'})
  document.body.dataset.ready='1'
  if(!query.has('still'))renderer.setAnimationLoop(t=>draw(t/1000))
}
start().catch(e=>{status.textContent=e.message;document.body.dataset.ready='error';console.error(e)})
