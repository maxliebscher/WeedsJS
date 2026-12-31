import test from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {PerspectiveCamera,ShaderLib,Vector3} from 'three'
import {growMatureTree,matureForms,growTree} from 'weedsjs/trees'
import {createMatureGrove,createGrove} from 'weedsjs/grove'
import {matureMaterial} from 'weedsjs/grove-nodes'

import {crownLight,crownVolumes,neighbourSky} from '../src/crown-light.js'
import {frames} from '../src/mature.js'
import {treeSkin} from '../src/tree-skin.js'
import {coverageMips} from '../src/mature-distance.js'

test('season preserves twig transforms and suppresses blades in winter',()=>{
  const a=growTree('linden',{detail:'mature',seed:42,height:18})
  const b=growMatureTree('linden',{seed:42,height:18,season:'winter'})
  assert.ok(a.leafCount>=100000&&a.leafCount<=200000)
  assert.equal(b.leafCount,0)
  assert.equal(a.instances.length,b.instances.length)
  for(let i=0;i<a.instances.length;i+=23)assert.deepEqual(a.instances[i].slice(0,6),b.instances[i].slice(0,6))
  assert.equal(a.twigs.length,8)
  for(const twig of a.twigs){
    assert.equal(twig.blades.length,32)
    assert.equal(twig.position.length,twig.color.length)
    assert.ok(twig.index.every(k=>k>=0&&3*k<twig.position.length))
    for(const k of twig.blades){
      const p=twig.position
      const length=Math.hypot(...[0,1,2].map(j=>p[3*(k+9)+j]-p[3*(k-12)+j]))
      assert.ok(length>=.07&&length<.102)
    }
  }
  assert.ok(b.twigs.every(t=>t.index.length===t.woodIndices))
  const bare=createMatureGrove([b],[{at:[0,0,0]}])
  const [near,mid,far]=bare.triangles[0]
  assert.ok(near<=60000&&mid<=6000&&far===4)
  // Bare sprays must survive minification, even without any blades.
  for(const mesh of bare.group.children){
    assert.equal(mesh.material.alphaToCoverage,true)
    assert.ok(Object.keys(mesh.geometry.attributes).length<=8)
    const rind=mesh.geometry.attributes.rind
    assert.ok(rind.array.some((v,i)=>i%4===3&&v<0))
  }
  const winter=bare.group.children[0].material.map
  for(const level of [0,2,4]){
    const {width,data}=winter.mipmaps[level]
    let area=0
    for(let y=512>>level;y<896>>level;y++)for(let x=0;x<768>>level;x++)
      area+=data[(y*width+x)*4+3]/255
    assert.ok(area*4**level>1000)
  }
  bare.dispose()
  assert.ok(a.ground.litter.every(item=>item.kind==='linden'&&item.at[1]===0))
  assert.ok(a.wood.position.every(Number.isFinite))
  assert.equal(a.wood.position.length,a.wood.color.length)
})

test('all forms fit the three budgets and share draw ranges',()=>{
  const trees=Object.keys(matureForms).map(kind=>growMatureTree(kind,{seed:42}))
  // Six slots halve the atlas resolution, moving the far band out.
  const places=Array.from({length:25},(_,i)=>({tree:i%6,at:[0,0,i*8],turn:i}))
  const grove=createGrove(trees,places)
  const guide=readFileSync(new URL('../docs/MATURE.md',import.meta.url),'utf8')
  const names={oak:'English oak',beech:'European beech',linden:'Small-leaved linden',birch:'Silver birch',
    plane:'Plane',horseChestnut:'Horse chestnut'}
  for(const [i,counts] of grove.triangles.entries()){
    const [near,mid,far]=counts
    const name=names[trees[i].kind]
    const row=guide.split('\n').find(line=>line.startsWith('| '+name+' |'))
    assert.deepEqual(row?.split('|').slice(2,5).map(v=>Number(v.replaceAll(',',''))),counts,name+' published budgets')
    assert.ok(near>mid&&near<=60000)
    assert.ok(mid>far&&mid<=6000)
    assert.equal(far,4)
  }
  const camera=new PerspectiveCamera()
  assert.equal(grove.update(camera),25)
  const meshes=grove.group.children
  assert.equal(meshes.filter(m=>m.visible).length,3)
  // At 50 degrees and 124 texels per view the first far samples
  // appear just beyond 150 m, leaving the last six trees in range.
  assert.equal(meshes[2].geometry.drawRange.count,6*12)
  // A leaf must span several texels at the cluster scale. Otherwise the
  // mip chain erases the entire crown before the middle level appears.
  const {data,width}=meshes[1].material.map.image
  assert.ok(width<=2048)
  const shrink=3072/width
  for(const y of [514,758]){
    let occupied=0
    for(let j=y;j<y+220;j++)for(let i=778;i<998;i++){
      if(data[(Math.floor(j/shrink)*width+Math.floor(i/shrink))*4+3])occupied++
    }
    assert.ok(occupied>220*220*.12)
  }
  const near=meshes[0].geometry.attributes
  assert.ok(Object.keys(near).length<=8)
  // The integer nearest to detail.w names the atlas tile. Only the near
  // oak adds a quarter of the weight of its second chart at the forks,
  // from 0 to 0.25. That stays below a half, so the tile survives.
  const oakTile=trees.findIndex(t=>t.kind==='oak')
  for(const mesh of meshes.slice(0,2)){
    const {rind,detail}=mesh.geometry.attributes,slots=new Set(),weights=[]
    for(let i=0;i<rind.count;i++){
      if(rind.getX(i)<=0)continue
      const w=detail.getW(i),slot=Math.round(w)
      slots.add(slot)
      if(w===slot)continue
      assert.ok(mesh===meshes[0]&&slot===oakTile,'second chart on tile '+w)
      assert.ok(w>slot&&w<=slot+.25,'chart weight '+w)
      weights.push(4*(w-slot))
    }
    assert.deepEqual([...slots].sort(),[0,1,2,3,4,5])
    if(mesh===meshes[0])assert.ok(weights.length>100&&Math.max(...weights)>.95&&Math.min(...weights)<.1)
  }
  const sky=[[],[]]
  for(let i=0;i<near.rind.count;i+=19){
    const value=near.rind.getW(i)
    assert.ok(value>0&&value<=1)
    sky[Number(near.rind.getX(i)===0)].push(value)
  }
  for(const values of sky){
    assert.ok(values.some(v=>v<.35))
    assert.ok(values.some(v=>v>.85))
  }
  const relief=meshes[0].material.map.userData.baked
  assert.equal(relief,meshes[1].material.map.userData.baked)
  assert.equal(meshes[0].material.roughness,1)
  for(const row of [200,950]){
    const {data,width}=relief.image
    const values=[new Set(),new Set(),new Set(),new Set()]
    for(let x=16;x<736;x++)for(let channel=0;channel<4;channel++)
      values[channel].add(data[(Math.floor(row/shrink)*width+Math.floor(x/shrink))*4+channel])
    assert.ok(values.every(channel=>channel.size>10))
  }
  const buffers=meshes.map(m=>m.geometry.index.array)
  assert.equal(grove.update(camera,1),0)
  camera.position.z=-200
  assert.ok(grove.update(camera,2)>0)
  assert.equal(meshes[2].geometry.drawRange.count,25*12)
  const revision=meshes[2].geometry.attributes.position.version
  grove.update(camera,3)
  assert.equal(meshes[2].geometry.attributes.position.version,revision)
  for(const [i,m] of meshes.entries())assert.equal(m.geometry.index.array,buffers[i])
  grove.dispose()
})

test('shaping, age, wind and adjacent crowns remain finite with node materials',()=>{
  for(const shape of ['clipped','pollard']){
    const tree=growMatureTree('oak',{age:32,shape,wind:[.2,0],neighbours:[[4,0,3]]})
    assert.ok(tree.height<18)
    assert.ok(tree.instances.length&&tree.instances.every(row=>row.every(Number.isFinite)))
    const grove=createMatureGrove([tree],[{at:[0,0,0]}],{material:matureMaterial})
    assert.ok(grove.group.children.every(m=>m.material.isNodeMaterial))
    for(const {material} of grove.group.children){
      assert.equal(material.map,null)
      assert.ok(material.maskShadowNode&&material.alphaToCoverage)
    }
    grove.dispose()
  }
  assert.throws(()=>growMatureTree('missing'),RangeError)
  assert.throws(()=>growMatureTree('beech',{height:0}),RangeError)
})

function closed({points,faces,normals}){
  // A connected, capped tree has Euler characteristic two. Every
  // directed edge must also appear once in the opposite direction.
  const n=points.length,edges=new Set()
  assert.equal(n-faces.length/6,2)
  assert.ok(points.every(p=>Number.isFinite(p.lengthSq())))
  assert.ok(normals.every(p=>Math.abs(p.length()-1)<1e-5))
  for(let i=0;i<faces.length;i++){
    const a=faces[i],b=faces[i%3===2?i-2:i+1]
    if(a===b||edges.has(a*n+b))assert.fail('duplicate edge')
    if(!edges.delete(b*n+a))edges.add(a*n+b)
  }
  assert.equal(edges.size,0)
}

test('connected wood from root cap through saddles, five ages per form',()=>{
  const rootOffsets=[-.12,.04,.17,-.03,.02]
  for(const kind of Object.keys(matureForms)){
    const signatures=new Set()
    for(const [i,seed] of [42,7,92,209,108].entries()){
      const age=[70,40,120,165,200][i]
      const tree=growMatureTree(kind,{seed,age,rootOffsets,lift:i%2?4:0,moss:false})
      const {nodes,woodForm}=frames.get(tree)
      assert.equal(nodes.filter(n=>n.root).length,20)
      const roots=nodes.filter(n=>n.root)
      rootOffsets.forEach((y,k)=>assert.ok(Math.abs(roots[k*4+3].p.y-y+tree.height*woodForm.girth*.28)<1e-6))
      signatures.add(nodes[1].p.x/tree.height)
      const near=treeSkin(nodes,woodForm,0),mid=treeSkin(nodes,woodForm,1)
      closed(near);closed(mid)
      assert.ok(near.faces.length<=36000*3)
      assert.ok(mid.faces.length<=6000*3)
    }
    assert.equal(signatures.size,5)
  }
  assert.throws(()=>growMatureTree('oak',{rootOffsets:[0,0]}),RangeError)
})

test('mip opacity preserves area and transparent texels do not darken leaves',()=>{
  const pixels=new Uint8Array(64)
  for(const i of [0,1,4,10,14])pixels.set([63,110,29,255],4*i)
  const levels=coverageMips(pixels,4)
  assert.deepEqual(levels.map(m=>m.width),[4,2,1])
  assert.deepEqual(Array.from(levels[2].data),[63,110,29,80])
})

test('forked roots shelter soil and litter between successive buttresses',()=>{
  const tree=growMatureTree('linden',{seed:42,rootOffsets:[0,.12,-.06,.02]})
  const {nodes,woodForm}=frames.get(tree)
  assert.equal(nodes.filter(n=>n.rootBranch).length,12)
  assert.equal(tree.ground.pockets.length,4)
  for(const rib of woodForm.buttresses)assert.ok(rib.shoulder>=.6&&rib.shoulder<=1.2)
  for(const {at,radius,amount} of tree.ground.pockets){
    assert.ok(radius>amount&&amount>0)
    assert.ok(tree.ground.litter.some(site=>site.at===at&&site.amount>0))
  }
})

test('woody stalks reach the midrib of each linden blade',()=>{
  const tree=growMatureTree('linden',{seed:42})
  for(const {blades,position,index,woodIndices} of tree.twigs){
    assert.equal(woodIndices,18*(38+blades.length))
    for(const [i,key] of blades.entries()){
      const vertex=index[18*(38+i)]
      for(let j=0;j<3;j++){
        const component=position[3*(key-12)+j]
        const centre=[1,3,5].reduce((v,k)=>v+position[3*(vertex+k)+j]/3,0)
        assert.ok(Math.abs(component-centre)<.0016)
      }
    }
  }
})

test('a lost leader carries no leaf instances',()=>{
  const tree=growMatureTree('linden',{seed:92})
  const {nodes,tips}=frames.get(tree)
  assert.ok(nodes.some(n=>n.spent))
  assert.ok(tips.every(n=>!n.spent))
})

test('octahedral interpolation reconstructs the continuous L1 viewing direction',async()=>{
  const {selectViews,views}=await import('../src/tree-projection.js')
  const weights=new Float64Array(6)
  for(const height of [0,.02,.5,1,3,100]){
    for(let i=0;i<360;i++){
      const x=Math.sin(i*Math.PI/180),z=Math.cos(i*Math.PI/180)
      selectViews(x,height,z,weights)
      const sum=[0,0,0],scale=Math.abs(x)+height+Math.abs(z)
      for(let j=0;j<3;j++){
        const w=weights[j+3],v=views[weights[j]]
        assert.ok(w>=-1e-10&&w<1+1e-10)
        const d=(Math.abs(v.x)+Math.abs(v.z))*v.r+v.h
        sum[0]+=w*v.x*v.r/d;sum[1]+=w*v.h/d;sum[2]+=w*v.z*v.r/d
      }
      assert.ok(Math.hypot(sum[0]-x/scale,sum[1]-height/scale,sum[2]-z/scale)<1e-8)
    }
  }
})

test('winter axes share the summer buds, with paired stalks on horse chestnut',()=>{
  for(const kind of ['linden','horseChestnut']){
    const summer=growMatureTree(kind,{seed:7}),winter=growMatureTree(kind,{seed:7,season:'winter'})
    const count=kind==='linden'?38:22
    const twig=summer.twigs[0],bare=winter.twigs[0]
    assert.equal(bare.index.length,18*count)
    assert.deepEqual(twig.position.slice(0,bare.position.length),bare.position)
    const centre=(k,tip)=>[0,1,2].map(j=>[0,2,4].reduce((v,i)=>v+twig.position[(twig.index[k*18]+i+tip)*3+j]/3,0))
    const length=k=>Math.hypot(...centre(k,1).map((v,i)=>v-centre(k,0)[i]))
    assert.ok(length(0)>length(5))
    const d=Math.hypot(...centre(count,0).map((v,i)=>v-centre(count+1,0)[i]))
    assert.ok(kind==='linden'?d>.04:d<.004)
  }
})


test('side foliage reduces sky visibility and only nearby leafy neighbours cast shade',()=>{
  const shoot=[0,0,6,0,0,0]
  const tree={height:12,leafCount:32,instances:[shoot]}
  const form={leaf:[.07,.1,.9]}
  const initial=crownLight(tree,form)(0,6,0)
  tree.instances.push(...Array(50).fill([0,1.2,6,0,0,0]))
  const sky=crownLight(tree,form)
  assert.ok(sky(0,6,0)<initial)
  assert.equal(sky(0,40,0),1)
  const rows=[0,2,4,50].map((x,i)=>({tree:i===2?1:0,root:new Vector3(x,0,0),scale:1,tall:1,half:7}))
  crownVolumes(rows,[tree,{...tree,leafCount:0}])
  assert.equal(rows[0].nearby.length,1)
  assert.ok(neighbourSky(rows[0].nearby,1,6,0)<neighbourSky(rows[0].nearby,-1,6,0))
  assert.equal(neighbourSky(rows[3].nearby,50,6,0),1)
})

test('the public grove entries reject offline copies before baking live trees',()=>{
  const tree=growTree('beech',{detail:'mature',seed:42})
  const copy=Object.defineProperties({},Object.getOwnPropertyDescriptors(tree))
  const places=[{at:[0,0,0]}]
  // Reading any instance would start the first bake.
  Object.defineProperty(tree,'instances',{get(){assert.fail('baking an invalid grove')}})
  for(const create of [createGrove,createMatureGrove]){
    for(const trees of [[copy],[tree,copy],[tree,[]]])
      assert.throws(()=>create(trees,places),/original growMatureTree/)
  }
})

test('invalid input fails before allocating an atlas or generating non-finite pigments',()=>{
  for(const options of [{seed:NaN},{wind:[0]},{neighbours:[[0,1,Infinity]]},
    ...[{floor:1},{leaf:[0,.1,1]},{coverage:NaN},{outline:[0,Infinity,0]},
      {farTint:[1,NaN,1]},{mass:Infinity}].map(form=>({form}))]){
    assert.throws(()=>growMatureTree('linden',{season:'autumn',...options}),RangeError)
  }
  const tree=growMatureTree(),place={at:[0,0,0]}
  for(const bad of [{tree:.1},{at:[1,2]},{tone:Infinity},{turn:NaN},{scale:Infinity},{tall:NaN}]){
    assert.throws(()=>createMatureGrove([tree],[{...place,...bad}]),RangeError)
  }
  for(const reach of [[32,Infinity],[32,1e9]])assert.throws(()=>createMatureGrove([tree],[place],{reach}),RangeError)
  assert.throws(()=>createMatureGrove(Array(65).fill(tree),[place]),RangeError)
  assert.throws(()=>createMatureGrove([tree],Array(215).fill(place)),RangeError)
})

test('custom coverage, angular seam, local wind and both shadow casters',()=>{
  const tree=growMatureTree('linden',{seed:42,form:{coverage:undefined}})
  const grove=createMatureGrove([tree],[{at:[0,0,0]}])
  const [near,,far]=grove.group.children
  assert.ok(far.material.map.image.data.some((v,i,a)=>i%4===1&&v>a[i-1]&&a[i+2]>0))
  const {attributes:{uv,rind,position},index}=near.geometry
  const foot=frames.get(tree).nodes[1].p
  for(let i=0;i<index.count;i+=3){
    const tri=index.array.subarray(i,i+3)
    if(!tri.every(k=>rind.getX(k)&&position.getX(k)<foot.x))continue
    const u=Array.from(tri,k=>uv.getX(k))
    assert.ok(Math.max(...u)-Math.min(...u)<.51)
  }
  const camera=new PerspectiveCamera()
  grove.group.rotation.y=Math.PI
  grove.group.position.x=-200
  grove.update(camera,2,{x:2,z:0})
  assert.ok(far.visible&&!near.visible)
  const source={...ShaderLib.standard,uniforms:{}}
  far.material.onBeforeCompile(source)
  assert.match(source.vertexShader,/vDirectionalShadowCoord\[ i \]\.z=.*treeCentre/)
  assert.match(source.vertexShader,/directionalShadowMatrix\[ i \]\*worldPosition/)
  assert.ok(far.castShadow&&far.receiveShadow)
  for(const m of [far.customDepthMaterial,far.customDistanceMaterial]){
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <begin_vertex>',
      fragmentShader:'#include <common>\n#include <map_fragment>\n#include <alphatest_fragment>'}
    m.onBeforeCompile(shader)
    assert.equal(shader.uniforms.gust.value.x,-2)
    assert.match(shader.vertexShader,/gust.xyz/)
    assert.match(shader.vertexShader,/normal\*detail.x/)
    assert.match(shader.vertexShader,/transpose\(mat3\(modelViewMatrix\)\)/)
    assert.match(shader.vertexShader,/card-axis\*dot\(axis,card\)/)
    assert.match(shader.fragmentShader,/vDetail.xy/)
    assert.match(shader.fragmentShader,/\.085/)
    assert.doesNotMatch(shader.fragmentShader,/alphatest_fragment/)
  }
  grove.group.position.x=0
  grove.update(camera)
  assert.ok(near.visible&&!far.visible)
  grove.dispose()
})

test('birch sprays droop and even the innermost autumn leaves turn gold',()=>{
  const tree=growMatureTree('birch',{seed:42,season:'autumn'})
  assert.ok(tree.instances.every(a=>a[6]>a[7]))
  assert.ok(tree.instances.filter(a=>a[5]>Math.PI/2).length>.95*tree.instances.length)
})

test('birch whips vary in length and break bud along living internodes',()=>{
  const birch=growMatureTree('birch',{seed:42,season:'winter'})
  const lengths=birch.twigs.map(t=>t.position[31*18+4])
  assert.ok(Math.max(...lengths)>2*Math.min(...lengths))
  const {nodes}=frames.get(birch)
  const sites=new Set()
  for(let i=0;i<birch.instances.length;i+=9){
    const [,x,y,z]=birch.instances[i]
    const p=new Vector3(x,y,z)
    const n=nodes.find(n=>n.parent>=0&&!n.spent&&
      Math.abs(p.distanceTo(n.p)+p.distanceTo(nodes[n.parent].p)-n.p.distanceTo(nodes[n.parent].p))<1e-8)
    assert.ok(n)
    if(n.kids.length)sites.add(n)
  }
  assert.ok(sites.size>120)
})

test('beech boughs rise from staggered sockets, sag at their ends and carry horizontal foliage',()=>{
  for(const seed of [42,7,92]){
    const tree=growMatureTree('beech',{seed})
    const {nodes}=frames.get(tree)
    const limbs=Array.from({length:9},(_,i)=>nodes.filter(n=>n.bough===i))
    const heights=new Set(limbs.map(l=>nodes[l[0].parent].p.y))
    assert.ok(heights.size>=6)
    assert.ok(new Set(limbs.map(l=>l.length)).size>=4)
    for(const limb of limbs.slice(0,3)){
      assert.ok(limb[0].p.y>nodes[limb[0].parent].p.y)
      assert.ok(limb.at(-1).p.y<limb.at(-2).p.y)
      assert.ok(Math.max(...limb.map(n=>n.p.y))>limb.at(-1).p.y)
    }
    assert.ok(limbs.slice(-2).every(l=>l.at(-1).dir.y>.25))
    assert.ok(tree.instances.filter(a=>Math.abs(Math.cos(a[5]))<.45).length>.8*tree.instances.length)
  }
})

test('chestnut candles stand upright only in spring and fit both geometry budgets',async()=>{
  const {panicle}=await import('../src/mature.js')
  const tree=growMatureTree('horseChestnut',{seed:42,season:'spring'})
  const {flowers}=frames.get(tree)
  assert.ok(flowers.length>80)
  for(const flower of flowers){
    let high=0
    panicle(flower,3,p=>{
      assert.ok(p.y>=flower.p.y)
      high=Math.max(high,p.y-flower.p.y)
    })
    assert.ok(Math.abs(high-flower.length)<1e-8)
  }
  assert.equal(frames.get(growMatureTree('horseChestnut',{seed:42})).flowers.length,0)
  const grove=createMatureGrove([tree],[{at:[0,0,0]}])
  const [near,mid,far]=grove.triangles[0]
  assert.ok(near<=60000&&mid<=6000&&far===4)
  grove.dispose()
})

test('plane sprays carry small blades and fruit persists after leaf fall',()=>{
  const tree=growMatureTree('plane',{seed:42})
  assert.equal(tree.leafCount,tree.instances.length*48)
  for(const twig of tree.twigs){
    assert.equal(twig.blades.length,48)
    for(const k of twig.blades){
      const a=new Vector3().fromArray(twig.position,3*(k-12))
      const b=new Vector3().fromArray(twig.position,3*(k+9))
      assert.ok(a.distanceTo(b)>=.12&&a.distanceTo(b)<=.16)
    }
  }
  const {fruit,tips}=frames.get(tree)
  assert.ok(fruit.length>0&&fruit.every(head=>tips.some(n=>n.p===head.p)))
  assert.deepEqual(frames.get(growMatureTree('plane',{seed:42,season:'winter'})).fruit,fruit)
  assert.throws(()=>growMatureTree('plane',{form:{arms:7}}),RangeError)
})

test('living oak axes end in sprays and carry foliage between forks',()=>{
  const tree=growMatureTree('oak',{seed:42})
  const {nodes,tips}=frames.get(tree)
  const ends=nodes.filter(n=>n.reach!==undefined&&!n.spent&&!n.kids.length)
  assert.deepEqual(tips,ends)
  for(const [i,n] of ends.entries())assert.deepEqual(tree.instances[i].slice(1,4),n.p.toArray())
  const inner=nodes.filter(n=>n.kids.length&&n.p.y>6)
  const along=tree.instances.slice(ends.length).filter((row,i)=>i%20===0&&inner.some(n=>{
    const a=nodes[n.parent].p,p=new Vector3(...row.slice(1,4))
    return Math.abs(a.distanceTo(p)+p.distanceTo(n.p)-a.distanceTo(n.p))<1e-8
  }))
  assert.ok(along.length>60)
})

test('birch leaders carry short rising shoots above varied hanging whips',()=>{
  const {instances}=growMatureTree('birch',{seed:42})
  const leaders=instances.filter(a=>a[2]>16.3)
  assert.ok(leaders.length>20&&leaders.every(a=>a[0]<3&&a[5]<Math.PI/2))
  const lower=instances.filter(a=>a[2]<12)
  assert.ok(lower.some(a=>a[5]>2.95)&&lower.some(a=>a[5]<1.7))
})
