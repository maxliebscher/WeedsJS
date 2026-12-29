import {MeshSSSNodeMaterial,DoubleSide} from 'three/webgpu'
import {attribute,uniform,positionLocal,screenCoordinate,vec2,vec3,sin,fract,frontFacing,texture,diffuseColor} from 'three/tsl'

/** Pass as the material option with WebGPURenderer, including its WebGL backend. */
export function matureMaterial(map,wind,eye,band){
  const m=new MeshSSSNodeMaterial({map,vertexColors:true,side:DoubleSide,roughness:.64,alphaTest:.24})
  const base=attribute('base','vec4'),loose=attribute('loose','float')
  const air=uniform(wind),observer=uniform(eye),limits=uniform(band)
  const h=positionLocal.y.sub(base.y).max(0),t=air.w,phase=base.xz.dot(vec2(.17,.23))
  const sway=h.mul(h).mul(.0012).mul(sin(t.mul(.9).add(phase)))
  const branch=h.mul(.006).mul(sin(t.mul(2).add(positionLocal.x.mul(.7)).add(phase)))
  const flutter=loose.max(0).mul(.035).mul(sin(t.mul(7).add(positionLocal.z.mul(5))))
  m.positionNode=positionLocal.add(air.xyz.mul(sway.add(branch).add(flutter)))
  const d=base.xyz.sub(observer).length().div(base.w)
  const cut=fract(fract(screenCoordinate.xy.dot(vec2(.06711,.005837))).mul(52.982)).mul(.24).add(.88)
  const noise=fract(cut.mul(37.17))
  const visible=loose.lessThan(-2.5).select(noise.lessThan(loose.negate().sub(3)),noise.greaterThanEqual(loose.negate().sub(1)))
  m.maskNode=visible.and(d.greaterThan(limits.x.mul(cut)).and(d.lessThanEqual(limits.y.mul(cut))))
  m.colorNode=texture(map).mul(frontFacing.select(vec3(1),vec3(1.18,1.12,1.4)))
  // Only the moving parts of a spray transmit light.
  m.thicknessColorNode=diffuseColor.rgb.mul(loose.abs().min(1)).mul(.32)
  return m
}
