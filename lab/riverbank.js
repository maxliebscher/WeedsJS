import * as T from 'three'
import { stream } from '../src/branching.js'
import { createPlantGeometry } from '../src/geometry.js'
import { applyLeafTransmission } from '../src/transmission.js'
import { growTree, plantTrees } from '../src/trees.js'
import { labBackdrop } from './horizon.js'

const edge = z => -3.55+.64*Math.sin(z*.43)+.26*Math.sin(z*1.14)+.11*Math.sin(z*3.4)
const waterLine = -.46
// Push the turf lip out over a shelf of wet silt. Plant roots use the
// same cross section, including where two heights share one x position.
function bankX(d,z) {
  const lip=.21+.13*Math.cos(z*1.35)+.055*Math.sin(z*4.3)
  return edge(z)+d-lip*Math.exp(-32*(d-.37)**2)-.22*Math.exp(-44*(d+.14)**2)
}
function height(x,z) {
  const d=x-edge(z)
  return -.9+.89*T.MathUtils.smoothstep(d,-.72,.76)
    +Math.min(1,Math.abs(x)*.44)*(.065*Math.sin(2*x+z)+.035*Math.cos(z*4.2-x))
    +T.MathUtils.smoothstep(x,2,25)*(1.8+1.6*Math.cos(.17*z))
}

export function riverbank(scene,renderer,sun) {
  const rng=stream(73), paint=labBackdrop(), sky=paint(0)
  paint.paint('noon')
  sky.frustumCulled=false
  const light=sun.position.clone().sub(sun.target.position).normalize()
  sky.material.onBeforeCompile=shader=>{
    shader.uniforms.sunDir={value:light}
    shader.vertexShader='varying vec3 ray;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nray=position;')
    shader.fragmentShader='varying vec3 ray; uniform vec3 sunDir;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      vec3 dir=normalize(ray);
      float alignment=max(0.,dot(dir,sunDir));
      diffuseColor.rgb+=vec3(1.,.8,.47)*(.21*pow(alignment,12.)+.22*pow(alignment,160.)+1.6*pow(alignment,9700.));
    `)
  }
  scene.add(sky)
  const ground = new T.PlaneGeometry(1,1,64,790)
  const pos=ground.attributes.position, colours=[], c=new T.Color()
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i)+.5,z=-pos.getY(i)*204-71
    const d=-1+5*u+85*u**6,x=edge(z)+d,y=height(x,z)
    pos.setXYZ(i,bankX(d,z),y,z)
    c.setHex(0x514735).lerp(new T.Color(0x6d8039),T.MathUtils.smoothstep(d+.3*rng(),.31,.83))
    c.multiplyScalar((.54+.28*Math.sin(.53*x+.34*z)*Math.cos(.27*z)+.12*rng())*(1+.58*y))
    colours.push(c.r,c.g,c.b)
  }
  ground.setAttribute('color',new T.Float32BufferAttribute(colours,3))
  ground.computeVertexNormals()
  const soil=new T.Mesh(ground,new T.MeshLambertMaterial({vertexColors:true}))
  soil.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 bank;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbank=position;')
    shader.fragmentShader=`varying vec3 bank;
      float fleck(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec4 v=fract(sin(dot(i,vec2(23.1,79.7))+vec4(0.,23.1,79.7,102.8))*9143.);
        return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 p=bank.xz+vec2(bank.y*.61,bank.y*.24);
      float grit=fleck(6.*p)+.74*fleck(p*28.)+.61*fleck(p*120.);
      float wet=smoothstep(-.46,-.31,bank.y+grit*.034);
      float silt=1.-smoothstep(-.4,-.17,bank.y+.08*(grit-1.));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.096,.081,.064),silt*.58);
      diffuseColor.rgb*=mix(.51,1.,wet)*(.18+.69*grit);
    `)
  }
  soil.receiveShadow=true
  scene.add(soil)
  // Stagger understory, woodland and emergent poplars in clumps.
  const forest=stream(443)
  const distant=['alder','oak','poplar','broad','shrub'].map((name,i)=>
    growTree(name,{seed:7+i*11,detail:'low',density:.73,form:{points:135,clusters:7,leaf:[.56,.32]}}))
  const hedge=[]
  for(let i=0;i<15;i++){
    const centreZ=forest.range(-115,29), centreX=forest.range(33,62)
    for(let j=0;j<7;j++){
      const tree=j===0?2:j<3?1:j<5?3:j===5?0:4
      const x=centreX+forest.range(-4,6)-j*1.35,z=centreZ+forest.range(-8,8)
      const scale=forest.range(.54,.97)*(tree===2?.66:1)
      hedge.push({tree,at:[x,height(x,z)-.48,z],scale,tall:forest.range(.81,1.26),
        tone:forest.range(.62,1.17),turn:forest()*6.28})
    }
  }
  const foliage = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  foliage.emissive.setHex(0x31372d)
  const horizon = plantTrees(distant,hedge,{wood:foliage,leaves:foliage})
  for(const mesh of horizon.children)mesh.castShadow=false
  scene.add(horizon)
  // Exposed rootlets branch from the cut edge and taper into the mud.
  const roots=[], rootRng=stream(892)
  function root(start,length,radius,drift,split){
    const path=[]
    for(let i=0;i<=7;i++){
      const t=i/7, z=start.z+t*drift
      path.push(new T.Vector3(start.x-(split?.65:.27)*(1-Math.exp(-7*t))+.035*Math.sin(t*7),
        start.y-length*t*t+.017*Math.sin(t*9),z))
    }
    const tube=new T.TubeGeometry(new T.CatmullRomCurve3(path),7,radius,4,false)
    const p=tube.attributes.position, centre=new T.Vector3(), v=new T.Vector3()
    for(let j=0;j<=7;j++){
      centre.set(0,0,0)
      for(let k=0;k<4;k++)centre.add(v.fromBufferAttribute(p,j*5+k))
      centre.multiplyScalar(.25)
      for(let k=0;k<=4;k++){
        const i=j*5+k
        v.fromBufferAttribute(p,i).lerp(centre,.91*j/7)
        p.setXYZ(i,v.x,v.y,v.z)
      }
    }
    for(const i of tube.index.array)roots.push(p.getX(i),p.getY(i),p.getZ(i))
    if(split)root(path[2],length*.71,radius*.48,-drift*.54,false)
    tube.dispose()
  }
  for(let i=0;i<94;i++){
    const z=rootRng.range(-19,15)
    root(new T.Vector3(edge(z)+.46,-.19,z),rootRng.range(.15,.43),rootRng.range(.009,.039),rootRng.range(-.42,.42),i%2===0)
  }
  const rootGeo=new T.BufferGeometry()
  rootGeo.setAttribute('position',new T.Float32BufferAttribute(roots,3))
  rootGeo.computeVertexNormals()
  const exposed=new T.Mesh(rootGeo,new T.MeshLambertMaterial({color:0x705038}))
  exposed.receiveShadow=true
  scene.add(exposed)
  const stem=new T.Object3D(), patchMaterials=new Map()
  // Use the same moisture bands to vary grass height and pigment. The
  // meadow continues up the slope, thinning to seed heads on the ridge.
  function patch(name,count,min,max,size,span,lod='far',drifts=0) {
    if(!patchMaterials.has(name))patchMaterials.set(name,applyLeafTransmission(
      new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true}),{species:name,plant:true}))
    const geo=createPlantGeometry(name,{lod,seed:7}), mesh=new T.InstancedMesh(geo,patchMaterials.get(name),count)
    const belt=name==='cattail'||name==='reeds'
    const centres=Array.from({length:drifts},()=>[rng.range(-19,12),rng.range(min,max)])
    let n=0
    for(let i=0;i<count;i++){
      const centre=centres[i%drifts]
      const z=centre?centre[0]+(rng()+rng()-1)*2.3:15-rng()*span
      const d=centre?Math.max(.38,centre[1]+(rng()+rng()-1)*.92):rng.range(min,max)
      const x=edge(z)+d, wet=.5+.24*Math.sin(z*.63+x*1.72)+.26*Math.cos(.92*z-.61*x)
      if(belt && Math.sin(z*.71)+.5*Math.sin(z*1.92)<-.34)continue
      stem.position.set(bankX(d,z),height(x,z)-.04,z)
      stem.rotation.y=rng()*6.28
      const k=size*rng.range(.68,1.3)*(belt?1:.64+.72*wet)
      stem.scale.set(k*1.25,k*rng.range(.77,1.14),k*1.25)
      stem.updateMatrix()
      const row=Math.max(0,Math.round(-z/9))
      const clearance=Math.hypot(x-Math.sin(row*4),z+9*row)
      mesh.setMatrixAt(n,stem.matrix)
      if(!drifts && !belt)c.setRGB(1.47-.57*wet,1.17+.24*wet,.83+.31*wet)
      else c.setRGB(1.12,1,.87)
      c.multiplyScalar(rng.range(.86,1.43))
      if(clearance<(row%2?.46:.9)+(drifts?.63:0))continue
      mesh.setColorAt(n++,c)
    }
    mesh.count=n
    mesh.receiveShadow=true
    scene.add(mesh)
  }
  patch('meadow',6600,.32,10,.88,46)
  patch('painterly',4200,.44,18,1.04,54)
  patch('meadow',3400,.3,7,1.3,155)
  patch('meadow',3300,8,29,1.3,55)
  patch('hay',850,1.3,17,.81,47)
  patch('reeds',690,-.31,.27,.68,54)
  patch('cattail',146,-.24,.39,.69,41,'mid')
  patch('oxeyeDaisy',260,.62,8,1.08,36,'far',15)
  patch('brownKnapweed',105,.84,7,.93,36,'far',9)
  patch('yarrow',105,.72,4,.86,40,'mid',8)
  // Mirror the eye, forward and up about the water line. The reflected
  // camera reverses handedness, so reverse screen X once when sampling.
  const mirror=new T.PerspectiveCamera(), target=new T.Vector3(), pixels=new T.Vector2()
  const reflection=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
  const clock={value:0}
  const water=new T.Mesh(new T.PlaneGeometry(340,460),new T.ShaderMaterial({
    uniforms:{image:{value:reflection.texture},pixels:{value:pixels},clock},
    vertexShader:`varying vec3 world;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`uniform sampler2D image;
      uniform vec2 pixels;
      uniform float clock;
      varying vec3 world;
      void main(){
        vec2 uv=gl_FragCoord.xy/pixels;
        uv.x=1.-uv.x;
        vec2 p=world.xz;
        p+=.21*vec2(sin(p.y*1.73+clock*.31)+cos(p.x*1.94),sin(p.x*.92-p.y*.61+clock*.41));
        float d=distance(world,cameraPosition);
        float a=sin(p.x*11.+sin(p.y*4.+clock)+clock*1.6);
        float b=sin(p.y*24.+a*2.+p.x*3.-clock*1.4);
        float c=sin(p.y*47.+b*1.3+sin(p.x*6.-clock)*2.);
        vec2 slope=vec2(.42*a+.22*b,b+.36*c)*(.71+.23*sin(p.y*.82+p.x));
        vec3 view=normalize(cameraPosition-world);
        vec3 reflected=texture2D(image,uv+slope*.009/(1.+d*.045)).rgb;
        float fresnel=pow(1.-clamp(view.y,0.,1.),4.);
        vec3 colour=mix(vec3(.032,.118,.123),reflected,.29+.57*fresnel);
        colour+=vec3(.012,.019,.02)*slope.y/(1.+.06*d);
        gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  water.position.set(-100,waterLine,-70)
  water.rotation.x=-Math.PI/2
  scene.add(water)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  sun.castShadow=true
  sun.shadow.mapSize.set(1536,1536)
  Object.assign(sun.shadow.camera,{left:-14,right:14,top:14,bottom:-14,near:.1,far:78})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias=.027
  sun.shadow.bias=-.00014
  sun.shadow.radius=4
  renderer.info.autoReset=false
  return (camera,time,date)=>{
    const dormancy=Math.max(0,1-Math.abs(date-3))
    for(const material of patchMaterials.values())material.color.setRGB(1+.22*dormancy,1-.34*dormancy,1-.35*dormancy)
    soil.material.color.setRGB(1+.17*dormancy,1-.4*dormancy,1-.31*dormancy)
    foliage.color.setRGB(1,1-.63*dormancy,1-.39*dormancy)
    renderer.info.reset()
    renderer.getDrawingBufferSize(pixels)
    const width=Math.ceil(pixels.x*.5),h=Math.ceil(pixels.y*.5)
    if(reflection.width!==width||reflection.height!==h)reflection.setSize(width,h)
    clock.value=time
    mirror.projectionMatrix.copy(camera.projectionMatrix)
    mirror.position.copy(camera.position)
    mirror.position.y=2*waterLine-camera.position.y
    camera.getWorldDirection(target)
    target.y*=-1
    mirror.up.set(0,-1,0)
    mirror.lookAt(target.add(mirror.position))
    sky.position.copy(mirror.position)
    water.visible=false
    renderer.setRenderTarget(reflection)
    renderer.shadowMap.autoUpdate=false
    renderer.shadowMap.needsUpdate=true
    renderer.render(scene,mirror)
    renderer.setRenderTarget(null)
    water.visible=true
    sky.position.copy(camera.position)
    renderer.render(scene,camera)
  }
}
