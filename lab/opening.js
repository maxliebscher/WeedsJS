import * as T from 'three/webgpu'
import {attribute,dot,Fn,instanceIndex,int,mix,uniform,varying,vec3} from 'three/tsl'
import {canopySteps} from '../src/canopy/forest.js'
import {treeName} from '../src/canopy/prepare.js'
import {foliage} from '../src/canopy/habits.js'

// Use the same positions, projections, camera culling and level selection as
// the detailed stand. A single light sample per shoot replaces volume ray
// marches and the two small programs need no bark charts or leaf meshes.
function materials(kind){
  const sun=uniform(new T.Vector3()),direct=uniform(new T.Color()),sky=uniform(new T.Color())
  const f=foliage[kind],face=vec3(...f.face),wood=vec3(...f.bark)
  const leaves={
    material:new T.MeshBasicNodeMaterial({side:T.DoubleSide}),
    finish(m,tables,v,mask){
      const cover=mask.a.max(.004),year=tables.year
      const leaf=mask.r.div(cover)
      const gone=leaf.mul(7.31).add(v.meta.w).fract().lessThan(year.z)
      const edge=mask.a.fwidth().clamp(.05,.75),threshold=mix(.46,.19,edge.smoothstep(.06,.36))
      const solid=gone.select(mask.b.mul(4),mask.a.sub(threshold).div(edge).add(.5)).clamp(0,1)
      m.opacityNode=solid;m.maskNode=solid.greaterThan(.06)
      m.maskShadowNode=year.z.greaterThan(.8).select(mask.b,mask.a).greaterThan(.4)
      m.colorNode=Fn(()=>{
        const visibility=v.out.w,light=dot(v.out.xyz,sun).mul(.42).add(.54).max(.08)
        const exposure=direct.mul(light).mul(visibility).mul(1.37).add(sky.mul(visibility.mul(.88).add(.24)))
        const fall=mix(vec3(...f.rust),vec3(...f.gold),v.crown.z)
        const pigment=mix(face,fall,year.y.clamp(0,1)).mul(v.crown.w)
        const speckle=mask.g.sub(.5).div(cover).mul(.38).add(leaf.mul(.35)).add(.83)
        return pigment.mul(exposure).mul(speckle.clamp(.6,1.35))
      })()
      return m
    }
  }
  function stem(tables,{treeAt}){
    const first=uniform(0,'int').onObjectUpdate(({object})=>object.userData.first??0),row=int(instanceIndex).add(first)
    const m=new T.MeshBasicNodeMaterial(),colour=varying(vec3(),'v_stem')
    m.positionNode=Fn(()=>{
      const root=treeAt(row,0),pose=treeAt(row,1),p=attribute('position','vec3')
      const turn=v=>vec3(v.x.mul(pose.x).add(v.z.mul(pose.y)),v.y,v.z.mul(pose.x).sub(v.x.mul(pose.y)))
      const n=turn(attribute('normal','vec3')),key=dot(n,sun).max(0)
      const y=p.y.div(tables.height.element(int(pose.w))).clamp(0,1)
      colour.assign(wood.mul(sky.mul(.62).add(direct.mul(key).mul(.53))).mul(y.mul(.27).add(.61)))
      return turn(p).mul(vec3(1,pose.z,1)).mul(root.w).add(root.xyz)
    })()
    m.colorNode=colour
    return m
  }
  return {leaves,stem,light({sun:source,sky:ambient}){
    sun.value.subVectors(source.position,source.target.position).normalize()
    direct.value.copy(source.color).multiplyScalar(source.intensity/Math.PI)
    sky.value.copy(ambient.color).multiplyScalar(ambient.intensity/Math.PI)
  }}
}

// Grow nothing on the UI thread. The oak's original packets stay intact
// for the detailed stand, which can accept that whole tree as prepared data.
export function* openingSteps(list,data,cost){
  const trees=[],ids=new Map(),rows=[],kind=list[0].kind
  const chart=data.get('chart')
  if(!chart)return
  for(const p of list){
    const {seed,age,habit}=p,key=treeName('tree',kind,seed,18,habit,age)
    if(!ids.has(key)){
      const model=data.get(key)
      if(!model||kind!==p.kind)return
      const packets=model.packets.slice(),sky=model.sky??data.get('sky')
      if(!sky||sky.length!==model.count)return
      for(let i=0;i<model.count;i++){
        packets[i*12+8]=Math.round(packets[i*12+8])
        // A simplified material does not need the per-spray colour.
        // Preserve the foot marker and both wind channels across the swap.
        const k=i*12+11
        packets[k]=(packets[k]<0?-1:1)*(1+sky[i])
      }
      ids.set(key,trees.length);trees.push({...model,packets})
      yield
    }
    rows.push({...p,tree:ids.get(key)})
  }
  const quick=materials(kind)
  const stand=yield* canopySteps(trees,rows,{...cost,far:false,litter:0,bark:{[kind]:{pictures:chart}}},quick)
  stand.light=quick.light
  return stand
}

export async function showOpening(list,data,cost,stage){
  const {scene,renderer,camera,drawFrame}=stage
  const steps=openingSteps(list,data,cost)
  let result=steps.next()
  while(!result.done){
    await (globalThis.scheduler?.yield?.()??new Promise(r=>setTimeout(r)))
    result=steps.next()
  }
  const stand=result.value
  if(!stand)return
  scene.add(stand.group)
  try{
    await stand.warm(renderer,scene,camera,undefined,false,null,drawFrame)
    return stand
  }catch(e){stand.dispose();throw e}
}
