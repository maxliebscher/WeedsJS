import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,PerspectiveCamera,OrthographicCamera,MeshBasicMaterial} from 'three'
import {createMatureGrove} from '../src/grove.js'
import {growMatureTree} from '../src/trees.js'
import {review,measures,beechDetail,unrootedFans,strandSpecks,tipCoverage} from './tree-raster.mjs'
import {specimens,framing,captures,cuts,flight} from '../scripts/mature-distance.mjs'

const side=320
const difference=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])))

// A 1:1 crop of the actual 1080p far transition. Include the gaps
// between branches when comparing the apparent weight against the sky.
function crownAtCut({image,side,d,focal},height){
  const first=Math.floor(side*.5-.25*height*focal/d)*side
  let area=0,shade=0
  for(let i=first*5;i<image.length;i+=5){
    const opacity=image[i+4]
    area+=opacity
    shade+=opacity*(.82-.2126*image[i]-.7152*image[i+1]-.0722*image[i+2])
  }
  return {area,shade}
}

// Measure metres per UV unit. Adjacent sprays on a single card should
// retain the same texture scale as individual sprays in the near mesh.
function sprays({attributes:{position:p,uv,loose}}){
  let total=0,native=0,width=0,height=0,vertical=0
  const origin=new Vector3(),u=new Vector3(),v=new Vector3()
  for(let i=0;i<loose.count-3;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    const j=i
    i+=3
    total++
    if(uv.getX(j)>=.75)continue
    native++
    origin.fromBufferAttribute(p,j)
    u.fromBufferAttribute(p,j+2).sub(origin)
    v.fromBufferAttribute(p,j+1).sub(origin)
    width+=u.length()/(uv.getX(j+2)-uv.getX(j))
    height+=v.length()/(uv.getY(j+1)-uv.getY(j))
    vertical+=Math.abs(v.y)/v.length()
  }
  if(!native)return {total,share:0,width:0,height:0,vertical:0}
  return {total,share:native/total,width:width/native,height:height/native,vertical:vertical/native}
}

for(const [kind,height,seed] of specimens)test(kind+' keeps its grain and colour across distance levels',()=>{
  const specimen=review(kind,height,seed,side)
  try{
    const frames=[0,1,2].map(i=>specimen.pass(i))
    const [near,mid,far]=frames.map(measures)
    const opposite=measures(specimen.pass(2,-1))
    const blocked=measures(specimen.pass(2,1,'blocker'))
    const issues=[]
    function limit(label,value,max){
      if(!(value<=max))issues.push(label+' '+value.toFixed(3)+' > '+max)
    }
    if(kind==='beech'){
      // Near beech sheets are 1 m along the shoot before area compensation.
      const length=Math.max(1,Math.min(40,height)/18)
      const [a,b]=frames.slice(0,2).map(frame=>beechDetail(frame,length))
      limit('spray pivots outside rendered wood',unrootedFans(frames[1],length),0)
      limit('largest connected dark leaf patch in pixels',b.lump,Math.max(8,3*a.lump))
      limit('foliage beyond one spray from drawn wood',b.unsupported,.02)
      limit('upper foliage area',Math.abs(b.area/a.area-1),.15)
      limit('upper foliage luminance',Math.abs(b.light-a.light),.02)
    }
    if(kind==='birch'){
      limit('area in isolated specks',strandSpecks(frames[1]),.065)
      for(const frame of frames.slice(0,2))limit('gap under leaders',1-tipCoverage(frame,height),.30)
    }
    const middle=sprays(frames[1].geometry)
    if(middle.total<1600)issues.push('too much hidden wood, only '+middle.total+' foliage cards')
    // Birch uses the dedicated hanging projections checked in mature-detail.
    if(kind!=='birch'){
      const reference=sprays(frames[0].geometry)
      limit('share of grouped patches',1-middle.share,.25)
      for(const axis of ['width','height'])limit('twig '+axis,Math.abs(1-middle[axis]/reference[axis]),.25)
      limit('mean vertical component of shoot axis',Math.abs(middle.vertical-reference.vertical),.12)
    }
    for(const [name,view] of [['middle',mid],['far',far]]){
      limit(name+' trunk RGB',difference(near.trunk,view.trunk),14/255)
      limit(name+' crown RGB',difference(near.crown,view.crown),13/255)
      limit(name+' relative visible area',Math.abs(1-view.area/near.area),.21)
      limit(name+' relative contrast',Math.abs(1-view.contrast/near.contrast),.27)
    }
    // A single large flake can hide in a good mean colour. Keep both
    // axes separate so a layered crown cannot become round clumps.
    for(const axis of ['x','y']){
      limit('middle autocorrelation '+axis,Math.abs(1-mid[axis]/near[axis]),.40)
      // The 248 usable texels cover 1.24 tree heights in this view.
      const texel=side*1.24/(2*framing.distance*Math.tan(framing.fov*Math.PI/360)*248)
      limit('far autocorrelation '+axis,Math.abs(far[axis]-near[axis]),texel+.1*near[axis])
    }
    for(const view of [far,opposite]){
      limit('sun-aligned shadow edge',Math.abs(view.shadow),.20)
      limit('sun-aligned luminance edge',Math.abs(view.cut),.09)
      limit('straight luminance edge at any angle',view.strongest,.20)
      if(view.casters<10000)issues.push('missing tree shadow')
    }
    if(blocked.visibility>far.visibility-.2)issues.push('external shadow missed the canopy')
    if(blocked.crown[1]>far.crown[1]-.015)issues.push('external shadow did not darken the crown')
    for(const [index,pair] of cuts.entries()){
      const a=specimen.atSwitch(index,1,pair[0]),point=a.camera.position.clone()
      const b=specimen.atSwitch(index,1,pair[1])
      assert.ok(point.equals(b.camera.position))
      assert.equal(a.cut,b.cut)
      assert.equal(a.camera.fov,index?54:86)
      assert.ok(Math.abs(point.length()-a.cut)<1e-6)
      const steps=flight.map(f=>specimen.atSwitch(index,f))
      assert.deepEqual(steps.map(s=>s.levels),[[pair[0]],pair,pair,pair,[pair[1]]])
      for(const shot of steps){
        assert.ok(shot.camera===shot.observer)
        if(index&&shot.levels.includes('far'))limit('native far texel',shot.texel,1.5)
      }
    }
    const [before,after]=cuts[1].map(band=>crownAtCut(specimen.native(1,band),height))
    limit('native coverage at far switch',Math.abs(before.area/after.area-1),.18)
    limit('native contrast against sky at far switch',Math.abs(before.shade/after.shade-1),.18)
    assert.deepEqual(issues,[])
  }finally{specimen.dispose()}
})

test('standard birch fills the leader gap in the middle projection',()=>{
  const specimen=review('birch',18,42,side)
  try{
    const frame=specimen.pass(1)
    assert.ok(tipCoverage(frame,18)>.7)
    assert.ok(strandSpecks(frame)<.065)
  }finally{specimen.dispose()}
})

test('distance capture covers each specimen, both sun directions and both far renderers',()=>{
  const shots=new Set()
  for(const [kind] of specimens)for(const [api,band,mirror=false] of captures)
    shots.add([kind,api,band,mirror].join('/'))
  assert.equal(shots.size,30)
  for(const [kind] of specimens){
    for(const level of ['near','middle','far'])assert.ok(shots.has(kind+'/WebGPU/'+level+'/false'))
    assert.ok(shots.has(kind+'/WebGPU/far/true'))
    assert.ok(shots.has(kind+'/WebGL2/far/false'))
  }
})

test('the first far samples stay below 1.5 pixels at 1080p, even after zooming in place',()=>{
  const camera=new PerspectiveCamera(54,16/9,.1,1000),bands=[]
  const material=(map,wind,eye,band)=>{
    bands.push(band)
    return new MeshBasicMaterial({map})
  }
  const tree=growMatureTree('beech',{height:40,seed:42})
  const scale=1.2,tall=1.15
  const grove=createMatureGrove([tree],[{at:[0,0,0],scale,tall}],{material})
  const [,middle,far]=grove.group.children
  const update=d=>{camera.position.z=d*scale;grove.update(camera)}
  try{
    update(110)
    assert.equal(far.visible,false)
    const cut=bands[2].x
    assert.equal(bands[1].y,cut)
    assert.equal(bands[1].x,32)
    const pitch=tree.height*tall*1.24/248
    assert.ok(540*camera.projectionMatrix.elements[5]*pitch/(cut*.88)<=1.5)
    update(.879*cut)
    assert.equal(far.visible,false)
    update(.881*cut)
    assert.ok(middle.visible&&far.visible)
    update(1.121*cut)
    assert.ok(!middle.visible&&far.visible)
    camera.zoom=2
    camera.updateProjectionMatrix()
    grove.update(camera)
    assert.ok(middle.visible&&!far.visible)
    assert.ok(bands[1].y>cut&&bands[2].x===bands[1].y)
    const ortho=new OrthographicCamera(-16,16,9,-9,.1,1000)
    ortho.position.copy(camera.position)
    grove.update(ortho)
    assert.ok(middle.visible&&!far.visible)
    ortho.zoom=.05
    ortho.updateProjectionMatrix()
    grove.update(ortho)
    assert.ok(!middle.visible&&far.visible)
  }finally{grove.dispose()}
})

test('explicit reach overrides the default screen budget',()=>{
  const camera=new PerspectiveCamera(21),tree=growMatureTree('birch')
  const grove=createMatureGrove([tree],[{at:[0,0,0]}],{reach:[16,48]})
  try{
    const [,middle,far]=grove.group.children
    camera.position.z=48
    grove.update(camera)
    assert.ok(middle.visible&&far.visible)
    camera.position.z=55
    grove.update(camera)
    assert.ok(!middle.visible&&far.visible)
  }finally{grove.dispose()}
})
