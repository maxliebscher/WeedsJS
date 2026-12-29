import {MeshSSSNodeMaterial,DoubleSide} from 'three/webgpu'
import {attribute,uniform,positionLocal,screenCoordinate,vec2,vec3,sin,fract,frontFacing,texture,diffuseColor,uv,normalLocal,normalViewGeometry,cameraViewMatrix,float,vec4} from 'three/tsl'

/** Pass as the material option with WebGPURenderer, including its WebGL backend. */
export function matureMaterial(map,wind,eye,band){
  const m=new MeshSSSNodeMaterial({map,vertexColors:true,side:DoubleSide,roughness:.67,alphaTest:.24})
  const base=attribute('base','vec4'),loose=attribute('loose','float')
  const air=uniform(wind),observer=uniform(eye),limits=uniform(band)
  const h=positionLocal.y.sub(base.y).max(0),t=air.w,phase=base.xz.dot(vec2(.17,.23))
  const sway=h.mul(h).mul(.0012).mul(sin(t.mul(.9).add(phase)))
  const branch=h.mul(.006).mul(sin(t.mul(2).add(positionLocal.x.mul(.7)).add(phase)))
  const flutter=loose.max(0).mul(.035).mul(sin(t.mul(7).add(positionLocal.z.mul(5))))
  m.positionNode=positionLocal.add(air.xyz.mul(sway.add(branch).add(flutter)))
  const d=base.xyz.sub(observer).length().div(base.w)
  const detail=attribute('detail','vec4'),rind=attribute('rind','vec3')
  const far=band.y>1e9,baked=map.userData.baked
  if(!far){
    const shift=detail.x.mul(base.w).mul(observer.sub(positionLocal).length().smoothstep(6,8).oneMinus())
    m.positionNode=m.positionNode.add(normalLocal.mul(shift))
  }
  function sampleAt(xy){
    const q=fract(xy.xyx.mul(vec3(.1031,.11369,.13787)))
    const v=q.add(q.dot(q.yzx.add(19.19)))
    return fract(v.x.add(v.y).mul(v.z))
  }
  m.alphaTestNode=sampleAt(screenCoordinate.xy.add(uv().mul(512).floor())).mul(.76).add(.12)
  const cut=sampleAt(screenCoordinate.xy).mul(.24).add(.88)
  const noise=sampleAt(screenCoordinate.yx.add(73))
  const visible=loose.lessThan(-2.5).select(noise.lessThan(loose.negate().sub(3)),noise.greaterThanEqual(loose.negate().sub(1)))
  m.maskNode=visible.and(d.greaterThan(limits.x.mul(cut)).and(d.lessThanEqual(limits.y.mul(cut))))
  const tint=frontFacing.select(vec3(1),vec3(1.08,1.1,1.16))
  if(far){
    const other=sampleAt(screenCoordinate.xy.add(37)).lessThan(rind.x)
    const coord=other.select(detail.xy,uv())
    const offset=other.select(rind.yz,detail.zw)
    const field=texture(baked,coord).grad(uv().dFdx(),uv().dFdy())
    const target=coord.sub(offset.mul(field.b.sub(.502)).mul(field.a))
    const tiles=map.image.width/256
    const inside=target.mul(tiles).floor().equal(coord.mul(tiles).floor())
    const at=inside.all().select(target,coord)
    const normal=texture(baked,at).grad(uv().dFdx(),uv().dFdy()).rg.sub(.502).mul(2)
    m.normalNode=vec3(normal,float(1).sub(normal.dot(normal)).max(.05).sqrt()).normalize()
    m.colorNode=texture(map,at).grad(uv().dFdx(),uv().dFdy()).mul(vec4(tint,1))
  }else{
    const wood=rind.x.greaterThan(.5),field=texture(baked)
    const up=cameraViewMatrix.mul(vec4(0,1,0,0)).xyz
    const width=map.image.width
    const origin=detail.w.add(.5).floor()
    const tile=vec2(origin.mod(width),origin.div(width).floor())
    const coord=detail.yz.add(detail.zy.mul(vec2(.09,-.18))).div(vec2(.72,.108))
    const fold=coord.mod(2).sub(1).abs().oneMinus()
    const micro=tile.add(vec2(16,908)).add(fold.mul(vec2(720,108))).div(width)
    const fibre=texture(baked,micro).rgb.sub(vec3(.502,.502,.78))
    const strength=d.smoothstep(2,7).oneMinus().mul(rind.x.greaterThan(5.5).select(.24,1))
    const slope=field.rg.sub(.502).add(fibre.xy.mul(strength).mul(1.26))
    const delta=normalViewGeometry.cross(up).mul(slope.x).add(up.mul(slope.y))
    m.normalNode=wood.select(normalViewGeometry.add(delta.mul(1.55)).normalize(),normalViewGeometry)
    const ao=field.a.mul(field.b.mul(.2).add(.91)).mul(fibre.z.mul(strength).mul(1.38).add(1).max(.25))
    m.colorNode=texture(map).mul(vec4(wood.select(vec3(ao),tint),1))
  }
  // Only the moving parts of a spray transmit light.
  m.thicknessPowerNode=float(4)
  m.thicknessDistortionNode=float(0)
  m.thicknessColorNode=diffuseColor.rgb.mul(loose.abs().min(1)).mul(.15)
  return m
}
