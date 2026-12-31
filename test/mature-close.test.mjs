import test from 'node:test'
import {oakFans,oakSprays} from '../src/oak-shoot.js'
import assert from 'node:assert/strict'
import {Color,DynamicDrawUsage,PerspectiveCamera,ShaderLib,Vector3} from 'three'
import {Compatibility,DataTexture,LinearFilter,LinearMipmapLinearFilter,Mesh,PCFShadowMap,PlaneGeometry,Float32BufferAttribute,Scene,Vector2,Vector4,
  DirectionalLight,HemisphereLight,WebGPURenderer,WGSLNodeBuilder} from 'three/webgpu'
import {lights} from 'three/tsl'
import {shadowClearance} from '../src/tree-projection.js'
import {growMatureTree,frames} from '../src/mature.js'
import {treeSkin,grain} from '../src/tree-skin.js'
import {coverageMips} from '../src/mature-distance.js'
import {paintBlades} from '../src/mature-close.js'
import {createMatureGrove} from '../src/mature-grove.js'
import {matureMaterial} from '../src/grove-nodes.js'
import {connected} from './wood-sections.mjs'
import {matureView} from '../lab/mature-view.js'

const kinds=['oak','beech','linden','birch']
const grow=(kind,options)=>growMatureTree(kind,{seed:42,...options})

test('root guides descend below grade, with living and spent shoots kept separate',()=>{
  for(const kind of kinds){
    const tree=grow(kind)
    const {nodes,woodForm,tips}=frames.get(tree)
    const R=tree.height*woodForm.girth
    for(const [name,count] of [['root',4],['rootBranch',3]]){
      const roots=nodes.filter(n=>n[name])
      assert.equal(roots.length,woodForm.buttresses.length*count)
      for(let j=0;j<roots.length;j+=count){
        const first=roots[j],cap=roots[j+count-1]
        assert.ok(first.radius>.24*R)
        assert.ok(cap.radius>=.15*R&&cap.p.y+cap.radius<0)
        if(name==='root'){
          assert.ok(Math.abs(cap.dir.y)<.2)
          assert.ok(roots[j+2].p.y+roots[j+2].radius<0)
        }else assert.ok(nodes[first.parent].root)
      }
    }
    const skin=treeSkin(nodes,woodForm,0)
    assert.ok(nodes.some((n,i)=>n.dead&&!n.snag&&skin.grown.has(i)))
    const snags=nodes.filter((n,i)=>n.snag&&skin.grown.has(i))
    assert.ok(snags.length>0&&snags.length<=5)
    assert.ok(nodes.every(n=>!n.dead||n.spent&&!tips.includes(n)))
    // The displaced surface must stay connected above grade. An
    // isolated triangle would read as a detached root on flat soil.
    const heights=skin.points.map((p,i)=>p.y+skin.normals[i].y*skin.coords[i][2])
    assert.ok(heights.every((y,i)=>(y>0)===(skin.points[i].y>0)))
    assert.ok(heights.some(y=>y<=0))
    connected(skin,heights,kind)
    const ab=new Vector3(),ac=new Vector3(),area=new Vector3()
    const {points,normals,coords,faces}=skin
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i],b=faces[i+1],c=faces[i+2]
      ab.subVectors(points[b],points[a]);ac.subVectors(points[c],points[a])
      area.crossVectors(ab,ac)
      assert.ok(Math.max(area.dot(normals[a]),area.dot(normals[b]),area.dot(normals[c]))>0)
      ab.addScaledVector(normals[b],coords[b][2]).addScaledVector(normals[a],-coords[a][2])
      ac.addScaledVector(normals[c],coords[c][2]).addScaledVector(normals[a],-coords[a][2])
      assert.ok(ab.cross(ac).dot(area)>0)
    }
  }
})

test('bark cuts and colour follow one relief field, with smooth callus and a dark birch foot',()=>{
  const pigment=new Color()
  for(const kind of kinds){
    const {woodForm:f}=frames.get(grow(kind))
    let low=0,high=0,cuts=0,lichen=0,peels=0,min=Infinity,max=-Infinity
    for(let j=0;j<90;j++)for(let i=0;i<120;i++){
      const y=.027*j,x=(i/120-.5)*18*f.girth*2*Math.PI
      const h=grain(f,x,y,pigment.setScalar(1))
      min=Math.min(min,h);max=Math.max(max,h)
      if(f.skin==='furrows'&&pigment.g<.55){
        cuts++
        assert.ok(h<0)
      }
      // The occasional overlap of two dark lenticels is not a fissure.
      if(pigment.g<.22&&h<-.006){
        if(y<1.1)low++
        if(y>1.8)high++
      }
      if(pigment.g>pigment.b*1.1)lichen++
      if(pigment.peel>.7)peels++
    }
    if(f.skin==='furrows')assert.ok(cuts>80)
    if(kind==='oak')assert.ok(max-min>.022)
    if(kind==='birch')assert.ok(low>40&&high===0&&peels>30)
    if(kind==='beech')assert.ok(lichen>20&&max-min>.006&&max-min<.022)
    const a=new Color(),b=new Color(),seam=Math.PI*18*f.girth
    assert.ok(Math.abs(grain(f,-seam,1.3,a)-grain(f,seam,1.3,b))<1e-8)
    assert.ok(a.equals(b))
  }
})

test('summer exposure and young shoots warm linden and plane without moving winter buds',()=>{
  for(const kind of ['linden','plane']){
    const tree=grow(kind),bare=grow(kind,{season:'winter'})
    const ratios=tree.instances.map(a=>a[6]/a[7])
    assert.ok(Math.max(...ratios)-Math.min(...ratios)>.15)
    assert.ok(tree.instances.every(a=>a[8]<.34*a[7]))
    for(let i=0;i<tree.instances.length;i+=29)
      assert.deepEqual(tree.instances[i].slice(0,6),bare.instances[i].slice(0,6))
  }
})

test('transparent filter taps keep leaf pigment and exact alpha coverage at each mip',()=>{
  const pixels=new Uint8Array(8*8*4)
  pixels.set([70,117,19,255],0)
  const chain=coverageMips(pixels,8)
  for(const {data,width} of chain.slice(0,-1)){
    assert.deepEqual(Array.from(data.slice(4,8)),[70,117,19,0])
    assert.deepEqual(Array.from(data.slice((width+1)*4,(width+2)*4)),[70,117,19,0])
  }
  assert.equal(chain.at(-1).data[3],4)
})

test('beech blades are cupped across the rib, curved along it and have paired secondary veins',()=>{
  const tree=grow('beech'),{woodForm:f}=frames.get(tree)
  const step=Math.floor(f.outline.length/2)*3
  for(const {position,blades} of tree.twigs){
    const at=i=>new Vector3().fromArray(position,3*i)
    for(const i of blades){
      const base=at(i-step),tip=at(i+step),mid=at(i)
      const l=at(i+1).sub(mid).normalize(),r=at(i+2).sub(mid).normalize()
      assert.ok(l.dot(r)>-.999&&l.dot(r)<-.6)
      assert.ok(mid.distanceTo(base.clone().lerp(tip,.5))>.035*base.distanceTo(tip))
    }
  }
  const pigment=new Uint8Array(4*1024*1024)
  paintBlades(pigment,1024,0,0,f)
  // Sample a column on each side. Lighter ribs have less green
  // pigment than the tissue despite the broad exposure variation.
  for(let n=0;n<4;n++){
    function ribs(x){
      function contrast(y){
        const k=4*((900+y)*1024+n*192+x)
        assert.equal(pigment[k+3],255)
        return pigment[k]-pigment[k+1]
      }
      const peaks=[]
      for(let y=7;y<116;y++){
        const v=contrast(y)
        if(v> -6&&v>contrast(y-1)&&v>=contrast(y+1))peaks.push(y)
      }
      return peaks
    }
    const left=ribs(70),right=ribs(121)
    assert.ok(left.length>=6&&right.length>=6)
    assert.ok(left.filter(v=>right.some(w=>Math.abs(v-w)<=3)).length>=6)
  }
})

test('the node graph emits WGSL for front and back faces without a device',()=>{
  // Only generate shader source. Do not initialize a renderer or a GPU.
  const renderer=new WebGPURenderer({canvas:{width:1,height:1},antialias:true})
  renderer.hasFeature=()=>false
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=PCFShadowMap
  renderer._bindings={getSharedBindGroup:group=>group}
  const map=new DataTexture(new Uint8Array([255,255,255,255]),1,1)
  map.magFilter=LinearFilter
  map.minFilter=LinearMipmapLinearFilter
  map.userData={stride:2048,baked:map.clone()}
  const swatches=Array.from({length:4},()=>new Vector4())
  const g=new PlaneGeometry()
  for(const [key,n] of Object.entries({color:3,rind:4,loose:1,detail:4,base:4}))
    g.setAttribute(key,new Float32BufferAttribute(new Float32Array(4*n),n))
  for(const [end,mode] of [[32],[110],[1e10],[32,'mixed'],[32,'oak'],[110,'oak']]){
    map.userData.oakChart=mode?(end===110?oakFans:oakSprays):undefined
    map.userData.summerOak=!!mode
    map.userData.onlyOak=mode==='oak'
    // Generate both forms of the shadow lookup, including hardware PCF.
    const compare=end!==110
    renderer.hasCompatibility=feature=>compare&&feature===Compatibility.TEXTURE_COMPARE
    // A standalone atlas from an older host has no swatch metadata.
    map.userData.leaves=end===110&&!mode?undefined:swatches
    const m=matureMaterial(map,new Vector4(),new Vector3(),new Vector2(-1,end))
    const mesh=new Mesh(g,m),sun=new DirectionalLight()
    mesh.receiveShadow=mesh.castShadow=sun.castShadow=true
    const builder=new WGSLNodeBuilder(mesh,renderer)
    builder.scene=new Scene()
    builder.material=builder.context.material=m
    builder.camera=new PerspectiveCamera()
    const second=new DirectionalLight()
    second.castShadow=true
    builder.lightsNode=lights([new HemisphereLight(),sun,second])
    builder.build()
    assert.ok(builder.getAttributesArray().length<=8)
    assert.match(builder.fragmentShader,/front_facing/)
    assert.match(builder.fragmentShader,/textureSampleGrad/)
    assert.match(builder.fragmentShader,/texture_depth_2d/)
    if(mode){
      assert.match(builder.fragmentShader,/1\.13[, ]/)
      assert.match(builder.fragmentShader,/textureSampleLevel/)
    }
    // Each directional lookup needs its own offset, even with a shared atlas.
    const offsets=builder.fragmentShader.split(' + '+shadowClearance+' ').length-1
    assert.equal(offsets,end===1e10?2:0)
    assert.match(builder.fragmentShader,compare?/textureSampleCompare/:/textureLoad/)
    const length=end===110&&!mode?2:swatches.length
    assert.match(builder.fragmentShader,new RegExp(`array<\\s*vec4<f32>\\s*,\\s*${length}\\s*>`))
    m.dispose()
  }
  map.userData.baked.dispose();map.dispose();g.dispose()
})

test('the 0.4 m view promotes actual blades and stalks in a bounded eight-attribute batch',()=>{
  const trees=[...kinds,'plane','horseChestnut'].map(k=>grow(k))
  const width=Math.ceil(Math.sqrt(trees.length))
  const rows=trees.map((_,tree)=>({at:[tree*160,0,0],tree,turn:.31*tree}))
  const grove=createMatureGrove(trees,rows)
  try{
    const camera=new PerspectiveCamera(),mesh=grove.group.children[0],g=mesh.geometry
    const a=g.attributes,arrays=Object.values(a).map(v=>v.array),index=g.index.array
    assert.equal(arrays.length,8)
    assert.notEqual(g.index.usage,DynamicDrawUsage)
    const source={...ShaderLib.standard,uniforms:{}}
    mesh.material.onBeforeCompile(source)
    assert.match(source.fragmentShader,/roughnessFactor=gl_FrontFacing/)
    assert.match(source.fragmentShader,/grainX/)
    const swatches=source.uniforms.leafSwatch.value
    assert.equal(swatches.length,2*trees.length)
    for(const [i,t] of trees.entries()){
      const [near,mid,far]=grove.triangles[i]
      const {back,through,roughness,backRoughness}=t.surface
      assert.deepEqual(swatches[i*2].toArray(),[...back,backRoughness])
      assert.deepEqual(swatches[i*2+1].toArray(),[...through.map(v=>v/Math.PI),roughness])
      assert.ok(near<=60000&&mid<=6000&&far===4)
      const {target,eye}=matureView('leaf',t)
      assert.ok(Math.abs(target.distanceTo(eye)-.4)<1e-8)
      const offset=new Vector3(...rows[i].at),up=new Vector3(0,1,0)
      eye.applyAxisAngle(up,rows[i].turn)
      target.applyAxisAngle(up,rows[i].turn)
      camera.position.copy(offset).add(eye)
      assert.ok(grove.update(camera)>0)
      assert.ok(grove.closeTriangles>0&&grove.closeTriangles<=150000)
      assert.equal(g.drawRange.count/3,near+grove.closeTriangles)
      const point=new Vector3(),normal=new Vector3(),centre=target.clone().add(offset)
      let roots=0,free=0,nearest=Infinity
      for(let j=0;j<g.drawRange.count;j++){
        const key=index[j]
        assert.ok(key>=0&&key<a.position.count)
        if(a.rind.getX(key)!==-2)continue
        point.fromBufferAttribute(a.position,key)
        nearest=Math.min(nearest,point.distanceToSquared(centre))
        assert.ok(Math.abs(normal.fromBufferAttribute(a.normal,key).length()-1)<1e-5)
        assert.equal(Math.floor(a.uv.getX(key)*width),i%width)
        assert.equal(Math.floor(a.uv.getY(key)*width),Math.floor(i/width))
        if(a.loose.getX(key)===0)roots++
        else free++
      }
      assert.ok(roots>0&&free>roots&&nearest<1e-8,t.kind+' focus and pinned stalk ends')
      const revision=a.position.version,indexVersion=g.index.version
      assert.equal(grove.update(camera,1,{x:.3,z:.1}),0)
      assert.equal(a.position.version,revision)
      assert.equal(g.index.version,indexVersion)
      if(i===0){
        // Same local eye, twice the world distance. Moving the group
        // and the camera together must still enforce the physical cap.
        grove.group.scale.setScalar(2)
        camera.position.multiplyScalar(2)
        assert.ok(camera.position.length()>8)
        assert.equal(grove.update(camera),1)
        assert.equal(grove.closeTriangles,0)
        grove.group.scale.setScalar(1)
        camera.position.multiplyScalar(.5)
        assert.equal(grove.update(camera),1)
        assert.ok(grove.closeTriangles>0)
      }
      camera.position.copy(offset).setZ(8.01)
      // The tree stays in the near band. A shadow host still needs
      // notification when just the inserted geometry changes.
      assert.equal(grove.update(camera),1)
      assert.equal(grove.closeTriangles,0)
      assert.equal(g.drawRange.count/3,near)
      assert.equal(g.index.updateRanges[0].count,g.drawRange.count)
      for(const [j,attr] of Object.values(a).entries())assert.equal(attr.array,arrays[j])
      assert.equal(g.index.array,index)
      for(const view of ['root','joint']){
        const shot=matureView(view,t)
        assert.ok(shot.eye.length()<8&&shot.target.y>=0&&shot.eye.distanceTo(shot.target)>.4)
        if(view==='root'&&t.kind==='linden'){
          camera.position.copy(offset).add(shot.eye.applyAxisAngle(up,rows[i].turn))
          grove.update(camera)
          assert.ok(grove.closeTriangles>0,'basal shoots need solid twigs at the flare')
        }
      }
    }
  }finally{grove.dispose()}
})

test('the leaf view finds a retained winter birch twig and ignores magnified trees beyond 8 m',()=>{
  const tree=grow('birch',{season:'winter'})
  const grove=createMatureGrove([tree],[{at:[0,0,0]},{at:[60,0,0],scale:1.55}])
  try{
    const camera=new PerspectiveCamera(),{target,eye}=matureView('leaf',tree)
    camera.position.copy(eye)
    grove.update(camera)
    const g=grove.group.children[0].geometry,p=new Vector3()
    let nearest=Infinity
    for(let i=0;i<g.drawRange.count;i++){
      const j=g.index.array[i]
      assert.notEqual(g.attributes.rind.getX(j),-2)
      nearest=Math.min(nearest,p.fromBufferAttribute(g.attributes.position,j).distanceTo(target))
    }
    assert.ok(nearest<1e-5&&grove.closeTriangles>0)
    camera.position.copy(eye).multiplyScalar(1.55)
    assert.ok(camera.position.length()>8)
    camera.position.x+=60
    grove.update(camera)
    assert.equal(grove.closeTriangles,0)
  }finally{grove.dispose()}
})
