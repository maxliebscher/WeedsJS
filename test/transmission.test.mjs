import test from 'node:test'
import assert from 'node:assert/strict'
import {plantCatalog,surfaceProfiles} from 'weedsjs/geometry'
import {treeForms,matureForms,growPollard,plantTrees} from 'weedsjs/trees'
import {shrubForms} from 'weedsjs/shrubs'
import {swordForms} from 'weedsjs/swords'
import {coniferForms} from 'weedsjs/conifers'
import {coatForms,createCoat} from 'weedsjs/coat'
import {createGrove} from 'weedsjs/grove'
import {createTurf} from 'weedsjs/turf'
import {createRowCrops,rowLevels} from 'weedsjs/rows'
import {createClimbingPlant} from 'weedsjs/arches'
import {closePlant} from 'weedsjs/close'
import {leafOptics,leafTransmittance} from 'weedsjs/transmission'
import {transmitted} from '../scripts/backlight.mjs'
import {backlightRow} from '../lab/backlight.js'
import {buildSpecimen} from '../lab/stages.js'
import {DoubleSide,LineCurve3,MeshLambertMaterial,MeshStandardMaterial,ShaderLib,Vector3} from 'three'
import {DirectionalLight,GLSLNodeBuilder,Mesh,MeshStandardNodeMaterial,PCFShadowMap,PerspectiveCamera,PlaneGeometry,
  Scene,WebGPURenderer,WGSLNodeBuilder} from 'three/webgpu'
import {lights} from 'three/tsl'
import {applyLeafTransmission,leafTransmissionGLSL} from 'weedsjs/transmission'
import {applyLeafTransmissionNode} from 'weedsjs/transmission-node'
import {createPlantGeometry} from 'weedsjs/geometry'
import {createBiome,createCrop,createGrass,createHedge,createHopYard,createSurfaceCover,createVineyard,createWallPlant,createWildPlant} from 'weedsjs'

// Generate source on the CPU. Never initialize the renderer or request a device.
function source(mesh,Builder){
  const renderer=new WebGPURenderer({canvas:{width:1,height:1},forceWebGL:Builder===GLSLNodeBuilder})
  renderer.hasFeature=()=>false
  renderer.hasCompatibility=()=>true
  renderer._bindings={getSharedBindGroup:group=>group}
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=PCFShadowMap
  const sun=new DirectionalLight(),builder=new Builder(mesh,renderer)
  sun.castShadow=true
  builder.scene=new Scene()
  builder.camera=new PerspectiveCamera()
  builder.material=builder.context.material=mesh.material
  builder.lightsNode=lights([sun])
  // A fallback shader can still have plausible attributes and valid text.
  const {warn,error}=console,diagnostics=[]
  try{
    console.warn=console.error=(...args)=>diagnostics.push(args.filter(a=>typeof a==='string').join(' ').slice(0,240))
    builder.build()
  }finally{console.warn=warn;console.error=error}
  assert.ok(!diagnostics.length,diagnostics[0])
  const vertex=builder.vertexShader,fragment=builder.fragmentShader
  assert.ok(!/undefined|NaN/.test(vertex+fragment))
  const attributes=builder.getAttributesArray()
  const buffers=new Set(attributes.map(({name,node})=>{
    const a=node?.attribute?node.getObjectAttribute(mesh):mesh.geometry.getAttribute(name)
    assert.ok(a,'missing geometry input '+name)
    return a.isInterleavedBufferAttribute?a.data:a
  }))
  assert.ok(buffers.size<=8&&attributes.length<=16,'vertex layout '+buffers.size+'/'+attributes.length)
  return {vertex,fragment,attributes}
}

test('ten different plants stay in frame when the lab changes lighting',()=>{
  const {scene,camera,sun,row,set,fit,dispose}=backlightRow()
  try{
    assert.ok(row.length===10&&new Set(row.map(p=>p.mesh.name)).size===10)
    assert.ok(set(0,false).z>.98&&row.every(p=>p.mesh.material===p.off))
    assert.ok(set(90,false).x>.98&&set(180,true).z<-.98&&sun.castShadow)
    scene.updateMatrixWorld()
    const point=new Vector3()
    for(const [width,height] of [[1400,400],[1080,600],[1600,300]]){
      fit(width,height)
      assert.equal(camera.aspect,width/height)
      let lastX=-1
      for(const {mesh,on} of row){
        assert.ok(mesh.material===on&&mesh.castShadow&&mesh.receiveShadow)
        const positions=mesh.geometry.attributes.position
        let minX=1,maxX=-1
        for(let i=0;i<positions.count;i++){
          point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld).project(camera)
          assert.ok(Math.max(Math.abs(point.x),Math.abs(point.y))<1,mesh.name)
          minX=Math.min(minX,point.x)
          maxX=Math.max(maxX,point.x)
        }
        assert.ok(minX>lastX,mesh.name)
        lastX=maxX
      }
    }
  }finally{dispose()}
})

function classic(material){
  const base=material.isMeshDepthMaterial?'depth':material.isMeshLambertMaterial?'lambert':'standard'
  const shader={...ShaderLib[base],uniforms:{}}
  material.onBeforeCompile(shader)
  return shader
}

test('living blades reuse shadow and tissue samples on both node backends',()=>{
  const eye=new PerspectiveCamera(55,1,.01,100)
  eye.position.set(0,1.3,2)
  eye.lookAt(0,.5,0)
  eye.updateMatrixWorld()
  for(const [factory,settings] of [
    [createGrass,{style:'meadow'}],[createCrop,{species:'sunflower'}],[createCrop,{species:'maize'}],[createCrop,{species:'cabbage'}],
    [createWildPlant,{species:'woodFern'}],[createWildPlant,{species:'whiteWaterLily'}],
    [createWallPlant,{species:'ivy',lod:'far'}],[createHedge,{species:'yewHedge',path:[[-1,0],[1,0]]}],
    [createVineyard,{}]
  ]){
    const options={...settings,quality:0,extent:3,castShadow:true}
    const lit=factory(options),off=factory({...options,translucency:0})
    try{
      for(const field of [lit,off])field.update(eye,0)
      const mesh=lit.group.children.find(m=>m.material.leafTransmissionNode)
      assert.ok(mesh?.receiveShadow&&mesh?.castShadow,settings.species??factory.name)
      const dark=off.group.children[lit.group.children.indexOf(mesh)]
      assert.ok(!dark.material.leafTransmissionNode)
      for(const Builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
        const a=source(mesh,Builder),b=source(dark,Builder)
        const samples=s=>(s.match(/texture\w*\(/g)??[]).length
        assert.ok(/textureSampleCompare|sampler2DShadow/.test(a.fragment),'missing shadow input')
        assert.ok(samples(a.fragment)===samples(b.fragment),factory.name+' reused samples')
        assert.ok(a.attributes.length===b.attributes.length)
        assert.ok(a.fragment.includes('0.62')&&a.fragment.includes('0.38'))
      }
    }finally{lit.dispose();off.dispose()}
    assert.throws(()=>factory({...options,translucency:-.1}),RangeError)
  }
})

test('classic light injection follows shadowing and composes once with a host shader',()=>{
  const m=new MeshStandardMaterial({side:DoubleSide})
  let calls=0
  m.onBeforeCompile=()=>calls++
  m.customProgramCacheKey=()=>'host'
  applyLeafTransmission(m,{species:'fern'})
  applyLeafTransmission(m,{species:'fern'})
  const s=classic(m),f=s.fragmentShader
  assert.ok(calls===1&&m.customProgramCacheKey().includes('host'))
  assert.ok(f.includes(leafTransmissionGLSL)&&!f.includes('#include <lights_fragment_begin>'))
  assert.ok(f.lastIndexOf('weedsLeafTransmission(')>f.lastIndexOf('getShadow('))
  assert.ok(!/texture|sampler|pow\(/.test(leafTransmissionGLSL))
  assert.ok(s.uniforms.uWeedsLeaf.value.y===leafTransmittance('fern')[1])
  assert.ok(!s.vertexShader.includes('attribute float transmission'))
  m.dispose()
})

test('static planting keeps seasonal host tints live and leaves the wood shader untouched',()=>{
  const tree=growPollard({detail:'far',season:'autumn'})
  try{
    for(const host of [new MeshLambertMaterial({vertexColors:true}),new MeshStandardNodeMaterial({vertexColors:true})]){
      const {children}=plantTrees([tree],[{at:[0,0,0]}],{wood:host,leaves:host,translucency:.5})
      const [trunk,crown]=children
      try{
        host.color.setRGB(.75,.33,.15)
        assert.ok(trunk.material===host&&crown.material!==host)
        assert.ok(crown.material.color.g===.33)
        if(host.isNodeMaterial){
          assert.ok(!host.leafTransmissionNode&&crown.material.leafTransmissionNode)
          for(const builder of [WGSLNodeBuilder,GLSLNodeBuilder])source(crown,builder)
        }else{
          assert.ok(!classic(host).uniforms.uWeedsLeaf)
          assert.ok(classic(crown.material).uniforms.uWeedsAutumn.value.x===leafTransmittance('willow',.5,'autumn')[0])
        }
      }finally{trunk.dispose();crown.dispose();host.dispose()}
    }
  }finally{tree.wood.dispose();tree.leaves.dispose()}
})

test('one material can serve independent coats and a pre-lit grove',()=>{
  const faces=[{width:1,height:1}]
  for(const material of [new MeshLambertMaterial(),new MeshStandardNodeMaterial()]){
    const a=createCoat(faces,{material,leaf:'box'})
    const b=createCoat(faces,{material,leaf:'ivy',translucency:0})
    const c=createCoat(faces,{material,leaf:'ivy',translucency:.5})
    try{
      assert.ok(a.material===material&&b.material!==material&&c.material!==material)
      if(material.isNodeMaterial){
        for(const builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
          for(const mesh of [a,b,c])assert.ok(source(mesh,builder).fragment.includes('0.62')===(mesh!==b))
        }
      }else{
        assert.ok(!classic(b.material).uniforms.uWeedsLeaf)
        const tint=m=>classic(m.material).uniforms.uWeedsLeaf.value.y
        assert.ok(tint(a)===leafTransmittance('box')[1]&&tint(c)===leafTransmittance('ivy',.5)[1])
        const tree={wood:new PlaneGeometry(),leaves:a.geometry}
        const wood=new MeshLambertMaterial()
        const grove=createGrove([[{tree,upTo:Infinity}]],[{at:[0,0,0]}],{wood,leaves:material,translucency:.5})
        const shader=classic(grove.group.children[1].material)
        assert.ok(shader.fragmentShader.split('uniform vec3 uWeedsLeaf;').length===2)
        assert.ok(shader.fragmentShader.includes('uGlow*weedsLeafTransmission('))
        grove.set({translucency:0})
        assert.ok(shader.uniforms.uGlow.value===0)
        grove.dispose()
        wood.dispose()
        tree.wood.dispose()
      }
    }finally{
      for(const m of [a,b,c]){m.geometry.dispose();m.dispose()}
      material.dispose()
    }
  }
})

test('turf and arches use their existing blade data and bend the shadow with the plant',()=>{
  const turf=createTurf({rings:[{reach:2,density:4,parts:2,tile:2}],castShadow:true})
  const arch=createClimbingPlant({curves:[new LineCurve3(new Vector3(),new Vector3(1,1,1))],castShadow:true,species:'houseVine'})
  try{
    for(const [mesh,expression] of [[turf.rings[0],'turfCell('],[arch.mesh,'vineWind*']]){
      const {fragmentShader,vertexShader}=classic(mesh.material),depth=classic(mesh.customDepthMaterial)
      assert.ok(mesh.castShadow&&mesh.receiveShadow)
      assert.ok(vertexShader.includes(expression)&&depth.vertexShader.includes(expression))
      assert.ok(fragmentShader.includes(leafTransmissionGLSL)&&!depth.fragmentShader.includes(leafTransmissionGLSL))
      assert.ok(!vertexShader.includes('attribute float transmission;'))
    }
  }finally{turf.dispose();arch.dispose()}
})

test('row materials use the baked species data, close detail adds a single organ input',()=>{
  const levels=rowLevels('cabbage',{variants:[0],reach:{far:10},season:'autumn'})
  const rows=createRowCrops({crops:[{row:.4,step:.3,levels}],sample(){},translucency:.4})
  const m=new MeshStandardMaterial()
  try{
    const shader=classic(rows.meshes[0][0][0].material)
    assert.ok(shader.uniforms.uWeedsLeaf.value.y===leafTransmittance('cabbage',.4,'autumn')[1])
    assert.ok(shader.vertexShader.includes('attribute float transmission;'))
    const s=classic(applyLeafTransmission(closePlant(m,'cabbage'),{plant:true,species:'cabbage'}))
    assert.ok(s.vertexShader.split('attribute float organ;').length===2)
    assert.ok(s.fragmentShader.includes('weedsVein=rib'))
  }finally{rows.dispose();m.dispose();levels[0].geometries[0].dispose()}
})

test('baked specimens distinguish leafy heads, husks, woody shoots and grapes on each renderer',()=>{
  const keys=new Set()
  for(const species of ['cabbage','maize','climbingRose','vineyard']){
    const specimen=buildSpecimen(species,{lod:'mid'})
    const off=buildSpecimen(species,{lod:'mid',translucency:0})
    const m=applyLeafTransmission(new MeshStandardMaterial(),{species,plant:true})
    try{
      keys.add(m.customProgramCacheKey())
      const {vertexShader:v}=classic(m)
      assert.ok(v.includes('organ==6.')===(species==='maize'))
      assert.ok(v.includes('organ==2.')===(species!=='climbingRose'))
      assert.ok(v.includes('organ==3.')===(species!=='vineyard'))
      for(const builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
        const a=source(specimen.mesh,builder),b=source(off.mesh,builder)
        const samples=s=>(s.match(/texture\w*\(/g)??[]).length
        assert.ok(samples(a.fragment)===samples(b.fragment),species)
        assert.ok(a.fragment.includes('0.62')&&a.fragment.includes('0.38'))
      }
    }finally{specimen.dispose();off.dispose();m.dispose()}
  }
  assert.ok(keys.size===4)
})

test('mixtures and planned beds forward the leaf strength to the planted layers',()=>{
  const camera=new PerspectiveCamera(65,1,.01,100)
  camera.position.set(0,1.3,2)
  camera.lookAt(0,.5,0)
  camera.updateMatrixWorld()
  for(const biome of ['meadow','medieval','windowBox','vegetables','hops']){
    for(const translucency of [0,1]){
      const settings={biome,quality:0,extent:3,translucency}
      const plot=biome==='hops'?createHopYard(settings):createBiome(settings)
      try{
        plot.update(camera,0)
        let lit=0,blades=0
        plot.group.traverse(({material:m})=>{
          if(m?.type==='FieldLeafMaterial')blades++
          if(m?.leafTransmissionNode)lit++
        })
        assert.ok(blades>0&&(lit>0)===!!translucency,biome+' lit '+lit+' of '+blades)
      }finally{plot.dispose()}
    }
  }
})

test('moss and lichen retain a shared tuft material and shade the mat fringe',()=>{
  const eye=new PerspectiveCamera(65,1,.01,10),geometry=new PlaneGeometry(1,1)
  eye.position.z=1
  eye.updateMatrixWorld()
  const cover=createSurfaceCover({geometry,coverage:1,spacing:.05,lod:'near',maxTufts:80,castShadow:true})
  try{
    cover.update(eye)
    assert.ok(cover.group.children.some(m=>m.isInstancedMesh))
    for(const mesh of cover.group.children){
      assert.ok(mesh.material.leafTransmissionNode&&mesh.receiveShadow&&mesh.castShadow)
      for(const Builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
        const {fragment}=source(mesh,Builder)
        assert.ok(fragment.includes('0.62')&&fragment.includes('0.38'))
      }
    }
    cover.setLOD('far')
    cover.update(eye)
    assert.ok(cover.group.children.at(-1).material.leafTransmissionNode)
  }finally{cover.dispose();geometry.dispose()}
})

test('node host builds both backends without extra textures or attributes',()=>{
  for(const Builder of [WGSLNodeBuilder,GLSLNodeBuilder])for(const plant of [false,true]){
    const geometry=plant?createPlantGeometry('daisy'):new PlaneGeometry()
    const mesh=new Mesh(geometry,new MeshStandardNodeMaterial({side:DoubleSide,vertexColors:plant}))
    mesh.receiveShadow=true
    const baseline=source(mesh,Builder)
    applyLeafTransmissionNode(mesh.material,{species:'daisy',plant})
    const lit=source(mesh,Builder),calls=s=>(s.match(/texture\w*\(/g)??[]).length
    assert.ok(lit.fragment.includes('0.62')&&lit.fragment.includes('0.38'))
    assert.ok(calls(lit.fragment)===calls(baseline.fragment)&&calls(lit.fragment)>0)
    assert.ok(lit.vertex.includes('transmission')===plant)
    assert.ok(lit.attributes.length===baseline.attributes.length+(plant?2:0))
    mesh.material.dispose()
    geometry.dispose()
  }
})

test('only the back hemisphere transmits and the shadowed beam bounds both sides',()=>{
  const R=[.062,.156,.036],T=leafTransmittance('broad')
  const green=(nl,nv,vl,vein=0,beam=1)=>transmitted(nl,nv,vl,R,T,vein,[1,beam,1])[1]
  assert.ok(green(1,1,-1)===0&&green(0,1,-1)===0&&green(-1,1,-1,0,0)===0)
  const peak=green(-1,1,-1)
  assert.ok(peak>0&&peak===green(1,-1,-1)&&green(-1,1,-1,1)<peak*.2)
  assert.ok(green(-1,1,0)<green(-1,1,-.8)&&green(-1,1,-.8)<peak)
  assert.ok(green(-1,1,-1,0,.25)===peak*.25&&green(-.5,1,-1)===peak*.5)
  for(const value of [0,.5,.95,1]){
    const reflected=[value,1-value,.02]
    const light=transmitted(-1,1,-1,reflected,[3,2,1],0,[1,1,1])
    assert.ok(light.every((t,i)=>t>=0&&reflected[i]+Math.PI*t<=1+1e-10))
  }
})

test('a bright petal keeps its hue at the energy bound',()=>{
  const yellow=[.9,.62,.03],pass=leafTransmittance('petal').map((v,i)=>v*yellow[i]/.9)
  const light=transmitted(-1,1,-1,yellow,pass,0,[1,1,1])
  assert.ok(light[0]>light[1]&&light[1]>10*light[2])
  assert.ok(Math.abs(light[1]/light[0]-pass[1]/pass[0])<1e-12)
})

test('a live field changes its transmission colour with the season and reuses the material',()=>{
  const field=createGrass({extent:3,quality:0,style:'meadow',translucency:.5})
  const camera=new PerspectiveCamera(65,1,.01,100)
  camera.position.set(0,1.3,2)
  camera.lookAt(0,.5,0)
  camera.updateMatrixWorld()
  try{
    field.update(camera,0)
    const material=field.group.children.find(m=>m.material.leafTransmissionNode).material
    const pigments=new Set()
    material.leafTransmissionNode.traverse(n=>{
      if(n.isUniformNode&&n.value?.isVector3&&n.updateType==='render')pigments.add(n)
    })
    assert.ok(pigments.size===1)
    const [pass]=pigments
    for(const season of ['summer','autumn','spring']){
      field.setConditions({season})
      pass.update({})
      const expected=leafTransmittance('meadow',.5,season)
      assert.ok(pass.value.toArray().every((v,k)=>v===expected[k]))
      assert.ok(field.group.children.some(m=>m.material===material))
    }
  }finally{field.dispose()}
})

test('all vegetation has a bounded optical preset, including static trees and surface species',()=>{
  const species=[...coatForms,...[plantCatalog,surfaceProfiles,treeForms,matureForms,shrubForms,swordForms,coniferForms].flatMap(Object.keys)]
  for(const name of species){
    assert.ok(Object.hasOwn(leafOptics,name),name)
    const rgb=leafTransmittance(name)
    assert.ok(rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=1),name)
    assert.ok(leafTransmittance(name,0).every(v=>v===0))
    assert.ok(leafTransmittance(name,.5).every((v,i)=>v===rgb[i]*.5))
    assert.ok(rgb.some(v=>v>0)===(plantCatalog[name]?.profile.kingdom!=='Animalia'),name)
  }
  for(const invalid of [-1,.5+1,NaN,Infinity,'0',null])assert.throws(()=>leafTransmittance('broad',invalid))
})

test('green, autumn, flower and thick tissue have different transmission spectra',()=>{
  const [r,g,b]=leafTransmittance('broad')
  assert.ok(g>r&&r>g*.5&&b<g*.1)
  assert.ok(leafTransmittance('lettuce').every((t,i)=>Math.round(t*1000)===[39,91,22][i]))
  assert.ok(leafTransmittance('autumn')[0]>leafTransmittance('autumn')[1]*2)
  assert.ok(leafTransmittance('petal').every(v=>v>.3))
  for(const name of ['agave','stonecrop','yewHedge','pine','cypress']){
    assert.ok(leafTransmittance(name).every(v=>v<.01),name)
  }
  assert.ok(leafTransmittance('oak',1,'winter').every(v=>v===0))
})
