import {day,turfDark,turfLight} from './park-day.js'
import * as T from 'three/webgpu'
import {diffuseColor,specularColor,specularColorBlended,specularF90,cameraPosition,dot,Fn,fog,mix,mx_noise_float,normalize,normalViewGeometry,cameraViewMatrix,positionWorld,positionWorldDirection,uniform,vec3,vec4} from 'three/tsl'
import {createWeather,createWeatherSky} from 'allweatherjs'
import {createLitter,createSurfaceMaterial,loadTextures} from 'groundsjs/nodes'
import {createGrass} from '../src/grass.js'
import {cellSeed} from '../src/seed.js'
import {treeLight} from '../src/canopy/index.js'
import {smooth,ragged,stemsNear,footLayers} from './footprints.js'

// The setting of the tree page: gentle ground with a wood on the ridge, grass,
// weather and haze. Everything needed for a first picture is made at once, the
// sky and the close ground replace their simple forms when they are ready.

const settings={
  day,
  evening:{hour:18.72,day:190,preset:{clouds:.22,speed:2.4},sun:[1,.50,.18],power:7,sky:[.60,.60,.76],fill:2.7,exposure:1.45,near:[.40,.38,.42],glow:[1.15,.62,.27],zenith:[.13,.21,.42],haze:3600},
  haze:{hour:14.8,day:190,preset:{clouds:.34,speed:1.2},sun:[1,.90,.74],power:3.4,sky:[.72,.80,.95],fill:1.5,exposure:1.2,near:[.62,.68,.76],glow:[.95,.88,.76],zenith:[.42,.52,.68],haze:135}
}
export const skies=Object.keys(settings)

// Only the lab owns the light and knows when *all* its casters are still.
// Layer 1 is reserved for shadow geometry, invisible to the main camera.
export function trackSun(light){
  const {sun}=light,{shadow}=sun
  shadow.camera.layers.enable(1)
  shadow.camera.updateProjectionMatrix()
  let last,season,first=true
  return (x,y,z,wind,trees)=>{
    const p=sun.target.position
    const moved=first||Math.abs(x-p.x)+Math.abs(y-p.y)+Math.abs(z-p.z)>.0001
    if(moved){
      light.follow(x,y,z)
      shadow.updateMatrices(sun)
    }
    if(moved||last!==trees||season!==trees?.season||shadow.autoUpdate&&!wind)shadow.needsUpdate=true
    first=false;last=trees;season=trees?.season
    shadow.autoUpdate=!!wind
    return shadow
  }
}

// Swells of a metre or two, a ridge behind them and hills beyond.
export function land(x,z){
  const d=Math.hypot(x,z),a=Math.atan2(x,z)
  const swell=1.1*Math.sin(x*.021+1.2)*Math.cos(z*.024-.4)+.35*Math.sin(x*.061+z*.047)
  const ridge=(9+4*Math.sin(3*a+1)+2*Math.sin(7*a))*smooth(110,420,d)
  const hills=(34+22*Math.sin(2*a+.7)+13*Math.sin(5*a+2))*smooth(480,1500,d)
  return swell*smooth(12,60,d)+ridge+hills
}
/** Ground height that is level at the foot of every tree. */
export function terrainOf(places){
  const flat=places.map(p=>[p.at[0],p.at[2],land(p.at[0],p.at[2])]),grid=new Map(),cell=12
  for(const f of flat)for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){
    const k=(Math.floor(f[0]/cell)+i)+','+(Math.floor(f[1]/cell)+j)
    grid.has(k)?grid.get(k).push(f):grid.set(k,[f])
  }
  return (x,z)=>{
    let y=land(x,z)
    for(const [a,b,h] of grid.get(Math.floor(x/cell)+','+Math.floor(z/cell))??[])y+=(h-y)*(1-smooth(4,11,Math.hypot(x-a,z-b)))
    return y
  }
}
const nextFrame=()=>new Promise(requestAnimationFrame)
// Rings that grow with their distance.
async function terrainMesh(at,material,from,to,rings,sides=160){
  const vertices=(rings+1)*(sides+1),position=new Float32Array(3*vertices),uv=new Float32Array(2*vertices)
  const index=new (vertices>65535?Uint32Array:Uint16Array)(rings*sides*6)
  let k=0
  for(let i=0;i<=rings;i++)for(let j=0;j<=sides;j++){
    if(!j&&i%12===11)await new Promise(r=>setTimeout(r))
    const d=from+(to-from)*(i/rings)**(from?3.2:1.5),a=j%sides/sides*Math.PI*2,x=Math.sin(a)*d,z=Math.cos(a)*d
    const b=i*(sides+1)+j
    uv[2*b]=position[3*b]=x;position[3*b+1]=at(x,z);uv[2*b+1]=position[3*b+2]=z
    if(i&&j){
      index[k++]=b;index[k++]=b-sides-1;index[k++]=b-1
      index[k++]=b-1;index[k++]=b-sides-1;index[k++]=b-sides-2
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(position,3));g.setIndex(new T.BufferAttribute(index,1));g.computeVertexNormals()
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  const mesh=new T.Mesh(g,material);mesh.receiveShadow=true
  return mesh
}

// Irregular, overlapping patches. Only sampled when roots are planted.
function noise(x,z,seed){
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j)
  return ((cellSeed(seed,i,j)*(1-u)+cellSeed(seed,i+1,j)*u)*(1-v)
    +(cellSeed(seed,i,j+1)*(1-u)+cellSeed(seed,i+1,j+1)*u)*v)/2147483648
}
export function clumpShade(x,z){
  // Broad, saturated exposure patches read as dark ovals at grazing
  // angles. Keep the contrast in broken groups a few tufts across.
  const u=x+.17*noise(x*1.72,z*1.72,31),v=z+.16*noise(x*1.61,z*1.61,73)
  return .25*noise(1.34*u+.69*v,1.34*v-.69*u,127)+.12*noise(3.1*u,3.1*v,19)+.055*noise(6.7*x,6.7*z,5)
}
export function meadow(places,at,bare=()=>0,path=null){
  const stems=stemsNear(places,2.6)
  const cover=(x,z)=>{
    let k=1-.94*bare(x,z)
    for(const [a,b,s] of stems(x,z)){const d=Math.hypot(x-a,z-b)/s;if(d<2.6)k*=.10+.90*smooth(.5,2.4,d+.5*ragged(x,z))}
    return path?k*smooth(1.35,2.1,path(x,z)):k
  }
  return createGrass({style:'meadow',extent:78,distance:48,quality:1,density:2,height:.34,width:.0065,fresh:0x646f40,dry:0x827f4c,patchSize:.78,clumpSize:.19,clumping:.27,heightVariation:.29,heightAt:at,seedHeads:.14,
    cullTufts:true,densityAt:cover,shadeAt:clumpShade,
    // Height, colour and lay have different boundaries. Dry tips can
    // cross a patch of longer grass without outlining the whole patch.
    pigmentAt:(x,z,t)=>.42+.14*t+.19*noise(.57*x,.57*z,57)+.14*noise(2.1*x,2.1*z,29)+.08*noise(5.4*x,5.4*z,43),
    heightScaleAt:(x,z)=>(.89+.10*noise(x*1.3,z*1.3,65)+.11*noise(x*3.4,z*3.4,53)+.07*noise(x*7,z*7,11))*(.45+.55*cover(x,z))})
}

// The litter library manages its own levels. Use the same placement and
// active draw ranges in the lab and the offline counter.
export function forestBed({scale=1,...options},textures,at){
  const bed=createLitter({...options,textures})
  bed.group.scale.setScalar(scale)
  bed.group.position.y=at(0,0)+.05
  bed.group.updateMatrixWorld(true)
  return bed
}
export function bedCounts(bed,camera,shadow){
  const clip=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const eye=new T.Frustum().setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth)
  const sun=shadow.getFrustum()
  let draws=0,triangles=0,shadowDraws=0,shadowTriangles=0
  bed.group.traverseVisible(mesh=>{
    if(!mesh.isMesh)return
    const g=mesh.geometry,count=mesh.isInstancedMesh?mesh.count:g.isInstancedBufferGeometry?g.instanceCount:1
    const n=count*Math.min(g.drawRange.count,g.index?.count??g.attributes.position.count)/3
    if(!n)return
    if(mesh.layers.test(camera.layers)&&(!mesh.frustumCulled||eye.intersectsObject(mesh))){draws++;triangles+=n}
    if(mesh.castShadow&&mesh.layers.test(shadow.camera.layers)&&(!mesh.frustumCulled||sun.intersectsObject(mesh))){
      shadowDraws++;shadowTriangles+=n
    }
  })
  return {draws,triangles,shadowDraws,shadowTriangles}
}

// Ask the same surface library for its maps in a worker while the other
// host resources load. Custom masks or a failed worker use the normal API.
function mapsFor(places,where){
  if(!where||typeof Worker==='undefined')return null
  return new Promise(resolve=>{
    let worker
    const finish=data=>{worker?.terminate();resolve(data)}
    try{
      worker=new Worker(new URL('./site-worker.js',import.meta.url),{type:'module'})
      worker.onmessage=e=>finish(e.data)
      worker.onmessageerror=()=>finish(null)
      worker.onerror=e=>{e.preventDefault();finish(null)}
      worker.postMessage({places,where})
    }catch{finish(null)}
  })
}

// Keep the host material, its maps and its sampling conventions. Avoid
// evaluating two million callbacks a second time on the main thread.
export function siteCover(layers,textures,maps){
  const create=n=>createSurfaceMaterial({layers,textures,size:[n,n],quality:'high'})
  if(!maps)return create(122)
  const site=create(.1),{gBox,gMask,gBake1}=site.uniforms
  const {data,width,height}=maps.mask
  const mask=new T.DataTexture(data,width,height)
  mask.magFilter=mask.minFilter=T.LinearFilter;mask.needsUpdate=true
  gMask.value=mask
  gBox.value.fromArray(maps.box)
  gBake1.value.image=maps.image;gBake1.value.needsUpdate=true
  return {material:site.material,uniforms:site.uniforms,dispose(){mask.dispose();site.dispose()}}
}

export function createParkland({renderer,scene,camera}){
  const near=uniform(new T.Color()),glow=uniform(new T.Color()),zenith=uniform(new T.Color()),toSun=uniform(new T.Vector3(0,1,0)),haze=uniform(1000),dry=uniform(0),lane=uniform(0),shaded=uniform(0)
  const aim=dir=>dot(normalize(vec3(dir.x,0,dir.z)),normalize(vec3(toSun.x,0,toSun.z))).mul(.5).add(.5)
  // The air takes on the colour of the sky behind it, brighter towards the sun.
  const veil=dir=>mix(near,glow,aim(dir).pow(5))
  scene.fogNode=fog(veil(positionWorld.sub(cameraPosition)).mul(.75),positionWorld.distance(cameraPosition).div(haze).negate().exp().oneMinus())
  const clouds=uniform(0)
  const plain=Fn(()=>{
    const d=positionWorldDirection,up=d.y.max(0)
    const c=mix(veil(d),zenith,up.pow(.55).smoothstep(0,.95)).toVar()
    // A still cloud layer for WebGL and while the weather worker starts.
    const p=d.xz.div(up.add(.13)),billows=mx_noise_float(p.mul(.86)).add(mx_noise_float(p.mul(2.8)).mul(.45)).add(mx_noise_float(p.mul(9)).mul(.18))
    const cover=billows.smoothstep(.12,.46).mul(up.smoothstep(.015,.135)).mul(clouds)
    c.assign(mix(c,glow.mul(1.6),cover))
    const s=dot(normalize(d),toSun).max(0)
    return c.add(glow.mul(s.pow(90).mul(.8).add(s.pow(1800).mul(18))))
  })()
  scene.backgroundNode=plain

  const lawn=Fn(()=>{
    const p=positionWorld.xz,broad=mx_noise_float(p.mul(.035)).mul(.5).add(mx_noise_float(p.mul(.16)).mul(.35)).add(.5).clamp(0,1),fine=mx_noise_float(p.mul(2.7)).mul(.5).add(mx_noise_float(p.mul(11)).mul(.5)).mul(.35).add(1)
    const c=mix(vec3(...turfDark),vec3(...turfLight),broad).toVar()
    c.assign(mix(c,vec3(.130,.108,.052),dry))
    // Under a wood lie last year's leaves.
    const roof=positionWorld.xz.length().add(mx_noise_float(p.mul(.08)).mul(12)).smoothstep(82,96).oneMinus().mul(shaded.equal(1).select(1,0)).add(p.y.add(mx_noise_float(p.mul(.2)).mul(3)).smoothstep(-12,-8).oneMinus().mul(p.y.smoothstep(-48,-40)).mul(shaded.equal(2).select(1,0)))
    const leaves=mx_noise_float(p.mul(5.3)).mul(.6).add(mx_noise_float(p.mul(1.1)).mul(.5)).add(mx_noise_float(p.mul(16)).mul(.4)).mul(.5).add(.5).clamp(0,1)
    c.assign(mix(c,mix(vec3(.030,.022,.014),vec3(.135,.088,.046),leaves),roof))
    // The hills are wooded.
    const far=positionWorld.xz.length(),wood=mx_noise_float(p.mul(.006)).add(far.smoothstep(420,900).mul(.7)).smoothstep(.2,.4).max(far.smoothstep(262,285).mul(far.smoothstep(400,470).oneMinus())).mul(far.smoothstep(262,285))
    const side=p.x.sub(p.y.mul(.05).sin().mul(.4)).abs(),earth=side.add(mx_noise_float(p.mul(3)).mul(.12)).smoothstep(1.3,1.6).oneMinus().mul(lane)
    c.assign(mix(c,vec3(.17,.145,.115),earth))
    return mix(c.mul(fine),vec3(.022,.030,.015).mul(mx_noise_float(p.mul(.09)).mul(.5).add(1)),wood)
  })()
  const turf=new T.MeshLambertNodeMaterial();turf.colorNode=lawn
  // Blades stand up and catch a low sun on any slope, flat ground would not.
  const upright=normal=>normalize(normal.add(cameraViewMatrix.mul(vec4(toSun,0)).xyz.mul(.14)))
  turf.normalNode=upright(normalViewGeometry)
  const stage=new T.Group();scene.add(stage)
  let grass=null,light=null,weather=null,sky=null,floor=null,bed=null,textures=null,at=()=>0,sites=[],turn=0,seen=0,name='day'

  function setLight(next,{bright=1,north=0,avenue=false}={}){
    name=next
    const s=settings[name]
    clouds.value=name==='haze'?0:s.preset.clouds/day.preset.clouds
    weather=createWeather({seed:94,preset:s.preset,hour:s.hour,day:s.day,north});weather.update(0,camera.position)
    const {sun}=weather.state
    if(light){scene.remove(light.group);light.sun.shadow.dispose()}
    light=treeLight('day',{reach:58,shadow:4096,towards:[sun.x,sun.y,sun.z]})
    light.track=trackSun(light)
    light.sun.color.setRGB(...s.sun);light.sun.intensity=s.power;light.sky.color.setRGB(...s.sky);light.sky.intensity=s.fill;light.sun.shadow.normalBias=name==='evening'?.22:.06
    if(name==='day'&&avenue){
      // Sky enters through both long sides of the tunnel. It shines
      // through leaves overhead and off the grass into their undersides.
      light.sky.intensity=2.28
      light.sky.groundColor.setRGB(.285,.352,.230)
    }
    scene.add(light.group);toSun.value.copy(sun)
    near.value.setRGB(...s.near);glow.value.setRGB(...s.glow);zenith.value.setRGB(...s.zenith);haze.value=s.haze
    renderer.toneMappingExposure=s.exposure*bright;scene.backgroundNode=sky&&name!=='haze'?null:plain;if(sky)sky.sky.visible=name!=='haze'
    sky?.invalidateHistory()
    return light
  }
  /** Puts more trees on ground that is already laid. */
  const settle=places=>{for(const p of places)p.at[1]+=land(p.at[0],p.at[2])}
  /** Puts trees on the ground. */
  function place(places){
    at=terrainOf(places)
    for(const p of places)p.at=[p.at[0],at(p.at[0],p.at[2])+p.at[1],p.at[2]]
  }
  /** Lays the ground for a list of trees, in small steps. The grass follows with `mown`. `bare(x,z)` is 1 where the wood shades the grass out. */
  async function lay(places,{bare=()=>0,path=null,season=1,roof=0,after=null}={}){
    const mine=++turn
    shaded.value=roof;lane.value=path?1:0;dry.value=.55*smooth(1.6,2.6,season)
    sites=places.filter(p=>Math.hypot(p.at[0],p.at[2])<66).map(({at,age,scale})=>({at,age,scale}))
    const old=[...stage.children],fields=[await terrainMesh(at,turf,0,60,80),await terrainMesh(at,turf,60,1700,60)]
    await nextFrame()
    if(mine===turn)await renderer.compileAsync(fields[0],camera,scene)
    if(mine!==turn){for(const m of fields)m.geometry.dispose();return}
    for(const o of old){stage.remove(o);o.geometry?.dispose()}
    grass?.dispose();floor?.dispose();bed?.dispose();grass=floor=bed=null
    stage.add(...fields)
    const mown=(async()=>{
      await after
      if(mine!==turn)return
      // Keep it off the main update list until the first prefix is ready.
      // That way seeding, the first update and compilation cannot pile up.
      const sown=meadow(places,at,bare,path)
      await nextFrame()
      if(mine!==turn)return sown.dispose()
      sown.update(camera,seen,.5,null,false,2500)
      await nextFrame()
      if(mine!==turn)return sown.dispose()
      await renderer.compileAsync(sown.group,camera,scene)
      if(mine!==turn)return sown.dispose()
      grass=sown;stage.add(sown.group)
    })()
    mown.catch(()=>{})
    return {mown}
  }
  // Share the sky across replants. Don't wait for fine branches, distant
  // stands or the last grass upload before starting the cloud passes.
  let skyJob
  function startSky(){
    if(!renderer.backend.isWebGPUBackend)return
    return skyJob??=createWeatherSky({renderer,scene,camera,quality:'high'}).then(made=>{
      sky=made
      scene.backgroundNode=name==='haze'?plain:null;sky.sky.visible=name!=='haze'
    }).catch(error=>{skyJob=null;console.warn('Weather sky unavailable',error)})
  }
  /** Weather and the close ground. Resolves when both are in place. */
  async function finish({where,bare=()=>0,path=null,litter=null}={}){
    const mine=turn,prepared=mapsFor(sites,where)
    await startSky()
    if(!textures){
      textures=await loadTextures()
      for(const t of Object.values(textures))if(t?.isTexture){renderer.initTexture(t);await new Promise(requestAnimationFrame)}
    }
    if(mine!==turn)return
    const maps=await prepared
    if(mine!==turn)return
    const made=siteCover(footLayers(sites,bare,path),textures,maps)
    if(maps)for(const {value} of [made.uniforms.gMask,made.uniforms.gBake1]){
      await nextFrame()
      if(mine!==turn)return made.dispose()
      renderer.initTexture(value)
    }
    const mesh=stage.children[0],host=made.material
    const bumps=host.normalNode??normalViewGeometry,afar=positionWorld.xz.length().smoothstep(34,58)
    host.normalNode=Fn(()=>normalize(mix(bumps,upright(normalViewGeometry),afar)))()
    // Grass has no sheen at a flat angle.
    const shine=host.setupSpecular
    if(shine)host.setupSpecular=function(...a){shine.apply(this,a);const k=positionWorld.xz.length().smoothstep(20,50).oneMinus().mul(.4);specularColor.mulAssign(k);specularColorBlended.mulAssign(k);specularF90.mulAssign(k)
      // It is darker between the blades, and further out it becomes the plain turf.
      const out=positionWorld.xz.length().smoothstep(34,58).max(positionWorld.distance(cameraPosition).smoothstep(14,46))
      diffuseColor.assign(vec4(mix(mix(diffuseColor.rgb.mul(.62),lawn.mul(.8),shaded.equal(1).select(.35,.5)),lawn,out),1))}
    await nextFrame()
    if(mine!==turn)return made.dispose()
    await renderer.compileAsync(new T.Mesh(mesh.geometry,host),camera,scene)
    if(mine!==turn)return made.dispose()
    floor=made;mesh.material=host
    if(litter){
      // The library's forest mix includes real forked twigs between leaves.
      await nextFrame()
      if(mine!==turn)return
      const next=forestBed(litter,textures,at)
      await nextFrame()
      if(mine!==turn)return next.dispose()
      next.update(camera,seen)
      await nextFrame()
      if(mine!==turn)return next.dispose()
      await renderer.compileAsync(next.group,camera,scene)
      if(mine===turn){bed=next;stage.add(bed.group);light.sun.shadow.needsUpdate=true}else next.dispose()
    }
  }
  return {
    setLight,place,settle,lay,startSky,finish,heightAt:(x,z)=>at(x,z),
    get light(){return light},
    get moving(){return !!sky?.sky.visible||!!grass?.pending},
    litterCounts(){return bed?bedCounts(bed,camera,light.sun.shadow):null},
    grassCounts(){
      let draws=0,triangles=0
      if(grass?.group.parent)for(const m of grass.group.children)if(m.visible){
        draws++;triangles+=m.geometry.drawRange.count/3*m.geometry.instanceCount
      }
      return {draws,triangles}
    },
    update(seconds,wind){
      const dt=Math.min(.1,seconds-seen);seen=seconds
      const state=weather.update(Math.max(0,dt),camera.position)
      if(name!=='haze')sky?.update(state)
      grass?.update(camera,seconds,wind,null,false,2500);bed?.update(camera,seconds)
    }
  }
}
