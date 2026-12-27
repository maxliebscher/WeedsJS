import * as T from 'three'
import { stream } from '../src/branching.js'
import { createPlantGeometry } from '../src/geometry.js'
import { growTree, plantTrees } from '../src/trees.js'
import { labBackdrop } from './horizon.js'

const edge = z => -3.55+.64*Math.sin(z*.43)+.26*Math.sin(z*1.14)+.11*Math.sin(z*3.4)
const waterLine = -.46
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
  const ground = new T.PlaneGeometry(1,1,46,510)
  const pos=ground.attributes.position, colours=[], c=new T.Color()
  for(let i=0;i<pos.count;i++){
    const u=pos.getX(i)+.5,z=-pos.getY(i)*204-71
    const d=-1+5*u+85*u**6,x=edge(z)+d,y=height(x,z)
    pos.setXYZ(i,x,y,z)
    c.setHex(0x62422c).lerp(new T.Color(0x6d8039),T.MathUtils.smoothstep(d+.3*rng(),.54,1.3))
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
      diffuseColor.rgb*=mix(.48,1.,wet)*(.18+.69*grit);
    `)
  }
  soil.receiveShadow=true
  scene.add(soil)
  const distant = [7,15,28].map(seed=>growTree('broad',{seed,detail:'low',density:.58}))
  const hedge = Array.from({length:44},(_,i)=>{
    const x=rng.range(49,62), z=rng.range(-150,30)
    return {tree:i%3,at:[x,height(x,z)-1.2,z],scale:rng.range(.46,.79),tone:rng.range(.54,1.04),turn:rng()*6.28}
  })
  const foliage = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  foliage.emissive.setHex(0x474e49)
  const horizon = plantTrees(distant,hedge,{wood:foliage,leaves:foliage})
  for(const mesh of horizon.children)mesh.castShadow=false
  scene.add(horizon)
  const stone = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshLambertMaterial(),520)
  const pebble = new T.Object3D()
  for(let i=0;i<stone.count;i++){
    const z=rng.range(-23,16), x=edge(z)+rng.range(-.21,.69)
    pebble.position.set(x,height(x,z)-.015,z)
    const w=rng.range(.026,.13)
    pebble.scale.set(w,.55*w,1.42*w)
    pebble.rotation.set(rng()*.52,rng()*6.28,.34)
    pebble.updateMatrix()
    stone.setMatrixAt(i,pebble.matrix)
    stone.setColorAt(i,c.setHex(0x95836b).multiplyScalar(rng.range(.36,1.12)))
  }
  stone.receiveShadow=true
  scene.add(stone)
  const stem=new T.Object3D(), material=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true})
  function patch(name,count,min,max,size,span) {
    const geo=createPlantGeometry(name,{lod:'mid',seed:7}), mesh=new T.InstancedMesh(geo,material,count)
    let n=0
    for(let i=0;i<count;i++){
      const z=15-rng()*span, x=edge(z)+rng.range(min,max)
      if(name!=='meadow' && Math.sin(z*1.23)+Math.sin(z*.52)<.24)continue
      stem.position.set(x,height(x,z)-.014,z)
      stem.rotation.y=rng()*6.28
      const k=size*rng.range(.46,1.43)*(.98+.23*Math.sin(2.6*x+z))
      stem.scale.set(k,k*rng.range(.71,1.22),k)
      stem.updateMatrix()
      mesh.setMatrixAt(n,stem.matrix)
      mesh.setColorAt(n++,c.setRGB(1.13,1,.75).multiplyScalar(rng.range(.57,1.34)))
    }
    mesh.count=n
    mesh.receiveShadow=true
    scene.add(mesh)
  }
  patch('meadow',7200,.63,9,.9,45)
  patch('meadow',2800,.5,6,1.14,155)
  patch('reeds',370,-.32,.42,.71,62)
  patch('cattail',94,-.24,.5,.75,45)
  patch('yarrow',105,.72,3,.68,40)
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
    material.color.setRGB(1+.22*dormancy,1-.34*dormancy,1-.35*dormancy)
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
