// Bundle this entry exactly like a lab page. The renderer must use the
// very same TSL stack as the plants. Native module tests alone miss this.
import * as T from 'three/webgpu'
import {Fn,attribute,float,normalLocal,positionLocal,uniform,vec3,roughness,specularColorBlended,instanceColor,referenceAttribute,VarNode} from 'three/tsl'
import {createGrass,createCrop,createWildPlant,createVineyard,createHedge,createWallPlant,createHopYard,
  createUnderstory,createTallGrass,createWildflowers,createPlantContacts,createSurfaceCover,plantCatalog} from 'weedsjs'
import {createWindrows} from 'weedsjs/crops'
import {buildHabitat,buildSpecimen} from '../lab/stages.js'
import {growTree,plantTrees} from 'weedsjs/trees'
import {growShrub} from 'weedsjs/shrubs'
import {growNeedleTree} from 'weedsjs/conifers'
import {growSwordPlant} from 'weedsjs/swords'
import {createCoat} from 'weedsjs/coat'
import {growLimbs,bindLimbs,createLimbMotion} from 'weedsjs/limbs'
import {limbNodes} from 'weedsjs/limbs-node'
import {plantContactNodes} from 'weedsjs/contact-node'
import {matureMaterial} from 'weedsjs/grove-nodes'
import {oakFans,oakSprays} from '../src/oak-shoot.js'
import {earlySteps} from '../src/canopy/early.js'
import {openingSteps} from '../lab/opening.js'
import {places,detail} from '../lab/stands.js'
import {unpack} from '../lab/packed.js'

// The common renderer handles lights, shadow overrides, instancing, normal
// and depth materials and caching. Its only backend here collects source.
// No WebGPU API, browser canvas, native pipeline or command buffer.
class ShaderBackend extends T.Backend {
  isWebGPUBackend=true
  device={features:new Set(),limits:{maxVertexBuffers:8,maxVertexAttributes:16,
    maxUniformBufferBindingSize:65536,maxTextureDimension2D:8192}}
  capabilities={getUniformBufferLimit:()=>this.device.limits.maxUniformBufferBindingSize,getMaxAnisotropy:()=>1}
  utils={getTextureSampleData:()=>({primarySamples:1})}
  seen=new Set()
  casters=new Set()
  counts={programs:0,depth:0,instances:0,shadowedLeaves:0}
  get coordinateSystem(){return T.WebGPUCoordinateSystem}
  hasFeature(){return false}
  hasCompatibility(){return true}
  createIndirectStorageAttribute(){}
  createNodeBuilder(object,renderer){return new T.WGSLNodeBuilder(object,renderer)}
  createProgram({code}){
    if(!code||/\b(?:NaN|undefined|Infinity)\b|\[object Object\]|Recursion detected/.test(code)){
      throw Error('Invalid generated shader source')
    }
    this.counts.programs++
  }
  createRenderPipeline(object){this.get(object.pipeline).pipeline={}}
  clear(){}
  draw(object){
    const {material,object:mesh}=object
    if(material.isShadowPassMaterial){this.casters.add(mesh);this.counts.depth++}
    else{
      this.seen.add(mesh)
      if(mesh.isInstancedMesh||object.geometry.isInstancedBufferGeometry)this.counts.instances++
      if(material.leafTransmissionNode&&mesh.receiveShadow){
        const {fragmentShader}=object.getNodeBuilderState()
        if(fragmentShader.includes('textureSampleCompare'))this.counts.shadowedLeaves++
      }
    }
    const slots=object.getAttributes().reduce((n,a)=>n+Math.ceil(a.itemSize/4),0)
    if(object.getVertexBuffers().length>8||!Number.isFinite(slots)||slots>16)throw Error('Invalid vertex input layout')
  }
}

async function recorder(){
  const renderer=new T.Renderer(new ShaderBackend({canvas:{width:320,height:180,style:{}}}),{antialias:true})
  renderer.library=new T.StandardNodeLibrary()
  renderer.isWebGPURenderer=true
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  await renderer.init()
  renderer._animation.start=()=>{}
  return renderer
}

const settings={quality:0,extent:3,castShadow:true,receiveShadow:true,seed:7}
const kinds={grass:createGrass,crop:createCrop,climber:createWallPlant,hedge:createHedge,
  vineyard:createVineyard,tall:createTallGrass,flower:createWildflowers,understory:createUnderstory}

function field(name,overrides){
  const group=plantCatalog[name].group
  const factory=kinds[group]??createWildPlant
  const opts={...settings,species:name,...overrides}
  if(group==='grass')opts.style=name
  if(group==='climber')opts.lod??='near'
  if(group==='hedge')opts.path=[[-1,0],[1,0]]
  return factory(opts)
}

function fields(run,scene,camera){
  const names=Object.keys(plantCatalog)
  function plot(name,make){
    run(name,()=>{
      const field=make()
      scene.add(field.group)
      field.update(camera,0,.4)
      return field
    })
  }
  for(const name of names){
    plot('field/'+name,()=>field(name))
    // Both wall species can also grow horizontally as wild ground cover.
    if(plantCatalog[name].group==='wall')plot('wall/'+name,()=>createWallPlant({...settings,species:name}))
  }
  const contacts=createPlantContacts({capacity:2})
  contacts.advance(0,[{id:1,x:0,y:0,z:0}])
  for(const name of ['meadow','spelt','maize','tobacco']){
    plot('contact/'+name,()=>field(name,{contacts}))
  }
  for(const name of ['maize','tobacco'])plot('separated/'+name,()=>field(name,{leafSeparation:true,quality:2}))
  for(const training of ['lyre','y'])plot('vineyard/'+training,()=>field('vineyard',{training}))
  plot('straw',()=>createWindrows(settings))
  plot('hop yard',()=>createHopYard(settings))
  const rim=new T.DirectionalLight(0xffdf8e,1.58)
  rim.position.set(.4,.47,-1)
  scene.add(rim)
  plot('ivy/far',()=>field('ivy',{lod:'far'}))
  plot('contact/slope',()=>field('maize',{contacts,castShadow:false,receiveShadow:false,
    surfaceAt(x,z,out){out.height=.15*x;out.normal.set(-.15,1,0).normalize()}}))
  scene.remove(rim)
  plot('underground',()=>field('carrot',{underground:true}))
  plot('off',()=>field('meadow',{translucency:0}))
  plot('plants/pasture',()=>buildHabitat('pasture',{...settings,quality:1,age:.5,growth:1}))
  // Materials of the host itself, with the public helpers only.
  function own(name,build){
    run('own/'+name,()=>{
      const geometry=new T.PlaneGeometry(1,1,1,4).translate(0,.5,0),material=new T.MeshLambertNodeMaterial({side:T.DoubleSide})
      const free=build(geometry,material),mesh=new T.Mesh(geometry,material)
      mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)
      return {dispose(){mesh.removeFromParent();geometry.dispose();material.dispose();free?.()}}
    })
  }
  own('contact',(geometry,material)=>{
    const touch=plantContactNodes(contacts)
    touch.update()
    material.positionNode=touch.bend(positionLocal,vec3(0),float(1))
  })
  own('limbs',(geometry,material)=>{
    const rig=growLimbs([0,.25,.5,.75,1].map((y,i)=>({x:0,y,z:0,radius:.01,parent:i-1})))
    geometry.setAttribute('limb',new T.BufferAttribute(bindLimbs(rig,geometry.attributes.position.array),1))
    const limbs=limbNodes(createLimbMotion([rig],{capacity:1})),first=uniform(0)
    material.positionNode=Fn(()=>{
      const position=positionLocal.toVar(),normal=normalLocal.toVar()
      limbs.bend(first,attribute('limb','float'),{position,normal})
      normalLocal.assign(normal)
      return position
    })()
    return limbs.dispose
  })
  for(const [name,Material] of [['meadow',T.MeshStandardNodeMaterial],['maize',T.MeshLambertNodeMaterial]]){
    run('ground/'+name,()=>{
      const plot=field(name),material=new Material()
      material.colorNode=plot.groundColorNode(positionLocal.xz)
      const ground=new T.Mesh(new T.PlaneGeometry(5,5).rotateX(-Math.PI/2),material)
      ground.receiveShadow=true
      scene.add(ground)
      return {dispose(){ground.removeFromParent();ground.geometry.dispose();material.dispose();plot.dispose()}}
    })
  }
  function specimen(name,underground=false){
    run('specimen/'+name+(underground?'/roots':''),()=>{
      const plant=buildSpecimen(name,{lod:'mid',seed:7,underground})
      if(!plant.mesh.visible){plant.dispose();throw Error('Missing specimen')}
      scene.add(plant.group)
      return plant
    })
  }
  for(const name of names)specimen(name)
  specimen('carrot',true)
}

function trees(run,scene){
  run('static planting',()=>{
    const wood=new T.MeshLambertNodeMaterial({vertexColors:true})
    const leaves=new T.MeshStandardNodeMaterial({side:T.DoubleSide,vertexColors:true})
    const forms=[growTree('apple',{detail:'low',blossom:1}),growTree('willow',{detail:'far'}),
      growShrub('rhododendron',{detail:'low'}),growNeedleTree('pine',{detail:'low'}),growSwordPlant()]
    const group=plantTrees(forms,forms.map((_,tree)=>({at:[0,0,0],tree})),{wood,leaves})
    const ivy=new T.MeshLambertNodeMaterial({side:T.DoubleSide,vertexColors:true})
    const coat=createCoat([{width:1,height:1}],{leaf:'ivy',material:ivy})
    group.add(coat)
    coat.castShadow=coat.receiveShadow=true
    scene.add(group)
    return {dispose(){
      group.removeFromParent()
      for(const m of group.children){m.dispose();m.geometry.dispose()}
      wood.dispose();leaves.dispose();ivy.dispose()
    }}
  })
  // Use the real three distance-band graphs with a tiny atlas. No bark
  // baking is needed to compile UV, relief, thickness and shadow lookups.
  for(const [band,end] of [['near',32],['middle',110],['far',1e10]]){
    for(const oak of end===1e10?[false]:[false,true])run('mature/'+band+(oak?'/oak':''),()=>{
      const atlas=new T.DataTexture(new Uint8Array(64),4,4),baked=atlas.clone()
      atlas.userData={stride:2048,baked,summerOak:oak,onlyOak:oak,oakChart:oak?(end===32?oakSprays:oakFans):undefined}
      const material=matureMaterial(atlas,new T.Vector4(),new T.Vector3(),new T.Vector2(-1,end))
      const geometry=new T.PlaneGeometry()
      for(const [key,n] of Object.entries({color:3,loose:1,rind:4,base:4,detail:4})){
        geometry.setAttribute(key,new T.BufferAttribute(new Float32Array(4*n),n))
      }
      const mesh=new T.Mesh(geometry,material)
      mesh.castShadow=mesh.receiveShadow=true
      scene.add(mesh)
      return {dispose(){mesh.removeFromParent();material.dispose();geometry.dispose();atlas.dispose();baked.dispose()}}
    })
  }
}

function broadleaves(run,scene,packed,park){
  for(const [kind,name,where] of [['oak','day','one'],['lime','evening','avenue']]){
    run('broadleaves/'+name,()=>{
      const list=places({kind,scene:where}),avenue=where==='avenue'
      park.place(list)
      park.setLight(name,{north:avenue?40:0,bright:avenue?1.1:1,avenue})
      // One shader warm-up tree for each distinct seed in the planting.
      const models=[...new Map(list.map(p=>[p.seed,p])).values()]
      const iterator=earlySteps(models,{...detail(where),far:'later'})
      let step
      do{step=iterator.next()}while(!step.done)
      const stand=step.value
      for(const m of stand.group.children){
        m.visible=true
        if(m.geometry.isInstancedBufferGeometry)m.geometry.instanceCount=1
      }
      scene.add(stand.group)
      return stand
    })
  }
  run('broadleaves/opening',()=>{
    const light=park.setLight('day')
    const iterator=openingSteps(places(),unpack(packed),detail('one'))
    let step
    do{step=iterator.next()}while(!step.done)
    const stand=step.value
    stand.light(light)
    // Keep the empty wood slots hidden until their data arrives.
    for(const m of stand.group.children)if(m.visible&&m.geometry.isInstancedBufferGeometry)m.geometry.instanceCount=1
    // The opening uses unlit materials. A lit ground under it requests
    // the sun's shadow map and exercises the tree's caster materials.
    const floor=new T.Mesh(new T.PlaneGeometry(10,10).rotateX(-Math.PI/2),new T.MeshLambertNodeMaterial())
    floor.receiveShadow=true
    scene.add(stand.group,floor)
    return {dispose(){stand.dispose();floor.removeFromParent();floor.geometry.dispose();floor.material.dispose()}}
  })
  park.light.sun.shadow.dispose()
}

function moss(run,scene,camera,renderer,{studio,substrate}){
  const refresh=studio(renderer,scene)
  const plane=new T.PlaneGeometry(1,1,6,6),{normal,position}=plane.attributes
  const stone=substrate({position:position.array,normal:normal.array,index:plane.index.array,
    color:new Float32Array(position.array.length).fill(1),grain:new Uint8Array(64)},'stone')
  scene.add(stone.mesh)
  const cover=createSurfaceCover({surface:stone.mesh,coverage:.534,spacing:.034,quality:2,castShadow:true,
    maxTufts:320,detailDensity:3650,near:4.7,far:13})
  stone.mesh.add(cover.group)
  refresh(new T.Vector3(1,1,1),.52,2)
  try{
    for(const level of ['near','mid','far'])run('moss/'+level,()=>{
      cover.setLOD(level)
      cover.update(camera)
    })
  }finally{cover.dispose();stone.dispose();plane.dispose()}
}

export async function checkVegetation({packed,onScene}){
  const noSelf=!('self' in globalThis),noImages=!('ImageBitmap' in globalThis)
  // Older peers ask for an animation callback at init. Never schedule it.
  if(noSelf)globalThis.self={requestAnimationFrame:()=>1,cancelAnimationFrame(){}}
  if(noImages)globalThis.ImageBitmap=class {}
  let renderer,trials=0
  try{
    renderer=await recorder()
    const {seen,casters,counts}=renderer.backend
    const camera=new T.PerspectiveCamera(60,16/9,.01,1000)
    camera.position.set(0,1.3,2)
    camera.lookAt(0,.5,0)
    camera.updateMatrixWorld()
    const check=scene=>(name,mount)=>{
      onScene(name)
      const owner=mount()
      try{
        const expected=[],shadows=[]
        scene.traverseVisible(mesh=>{
          if(mesh.isLight&&mesh.castShadow)mesh.shadow.needsUpdate=true
          if(!mesh.isMesh||!mesh.material.visible)return
          mesh.frustumCulled=false
          if(mesh.layers.test(camera.layers))expected.push(mesh)
          if(mesh.castShadow)shadows.push(mesh)
        })
        seen.clear()
        casters.clear()
        // The animation loop is disabled. A fresh frame lets Three update
        // shadow overrides for each plot even when the camera is unchanged.
        renderer._nodes.nodeFrame.frameId++
        renderer.render(scene,camera)
        if(!expected.length)throw Error('Empty fixture')
        for(const mesh of expected)if(!seen.has(mesh))throw Error('No draw for '+(mesh.name||mesh.material.type))
        for(const mesh of shadows)if(!casters.has(mesh))throw Error('No shadow for '+(mesh.name||mesh.material.type))
        trials++
      }finally{owner?.dispose()}
    }
    const world=new T.Scene()
    moss(check(world),world,camera,renderer,await import('../lab/moss-scene.js'))
    const scene=new T.Scene(),sky=new T.HemisphereLight(),sun=new T.DirectionalLight()
    sun.position.set(3,2,-5)
    sun.castShadow=true
    scene.add(sun,sun.target,sky)
    fields(check(scene),scene,camera)
    trees(check(scene),scene)
    sun.shadow.dispose()
    const canopy=new T.Scene()
    const {createParkland}=await import('../lab/parkland.js')
    broadleaves(check(canopy),canopy,packed,createParkland({renderer,scene:canopy,camera}))
    const same=float===T.TSL.float&&roughness===T.TSL.roughness&&VarNode===T.VarNode&&
      specularColorBlended===T.TSL.specularColorBlended&&instanceColor===T.TSL.instanceColor&&
      referenceAttribute===T.TSL.referenceAttribute
    return {revision:T.REVISION,trials,...counts,same}
  }finally{
    if(noSelf)delete globalThis.self
    if(noImages)delete globalThis.ImageBitmap
    renderer?.dispose()
  }
}
