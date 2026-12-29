import {MeshSSSNodeMaterial,DoubleSide} from 'three/webgpu'
import {attribute,uniform,positionLocal,screenCoordinate,vec2,vec3,sin,fract,frontFacing,texture,diffuseColor,uv} from 'three/tsl'

/** Pass as the material option with WebGPURenderer, including its WebGL backend. */
export function matureMaterial(map,wind,eye,band){
  const m=new MeshSSSNodeMaterial({map,vertexColors:true,side:DoubleSide,roughness:.82,alphaTest:.24})
  const base=attribute('base','vec4'),loose=attribute('loose','float')
  const air=uniform(wind),observer=uniform(eye),limits=uniform(band)
  const h=positionLocal.y.sub(base.y).max(0),t=air.w,phase=base.xz.dot(vec2(.17,.23))
  const sway=h.mul(h).mul(.0012).mul(sin(t.mul(.9).add(phase)))
  const branch=h.mul(.006).mul(sin(t.mul(2).add(positionLocal.x.mul(.7)).add(phase)))
  const flutter=loose.max(0).mul(.035).mul(sin(t.mul(7).add(positionLocal.z.mul(5))))
  m.positionNode=positionLocal.add(air.xyz.mul(sway.add(branch).add(flutter)))
  const d=base.xyz.sub(observer).length().div(base.w)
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
  m.colorNode=texture(map).mul(frontFacing.select(vec3(1),vec3(1.08,1.1,1.16)))
  // Only the moving parts of a spray transmit light.
  m.thicknessColorNode=diffuseColor.rgb.mul(loose.abs().min(1)).mul(.32)
  return m
}
