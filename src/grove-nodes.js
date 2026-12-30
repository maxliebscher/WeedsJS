import {MeshSSSNodeMaterial,DoubleSide,CustomBlending,OneFactor,ZeroFactor,OneMinusSrcAlphaFactor} from 'three/webgpu'
import {Fn,attribute,uniform,positionLocal,screenCoordinate,vec2,vec3,sin,fract,faceDirection,frontFacing,texture,diffuseColor,uv,normalLocal,normalViewGeometry,positionViewDirection,modelViewMatrix,float,vec4} from 'three/tsl'

/** Pass as the material option with WebGPURenderer, including its WebGL backend. */
export function matureMaterial(map,wind,eye,band){
  const m=new MeshSSSNodeMaterial({vertexColors:true,side:DoubleSide,roughness:1})
  const base=attribute('base','vec4'),loose=attribute('loose','float')
  const air=uniform(wind),observer=uniform(eye),limits=uniform(band)
  const h=positionLocal.y.sub(base.y).max(0),t=air.w,phase=base.xz.dot(vec2(.17,.23))
  const sway=h.mul(h).mul(.0012).mul(sin(t.mul(.9).add(phase)))
  const branch=h.mul(.006).mul(sin(t.mul(2).add(positionLocal.x.mul(.7)).add(phase)))
  const flutter=loose.max(0).mul(.035).mul(sin(t.mul(7).add(positionLocal.z.mul(5))))
  m.positionNode=positionLocal.add(air.xyz.mul(sway.add(branch).add(flutter)))
  const d=base.xyz.sub(observer).length().div(base.w)
  const detail=attribute('detail','vec4'),rind=attribute('rind','vec4')
  const warm=rind.x.lessThan(-.5)
  m.aoNode=rind.w.abs().mul(warm.select(.73,1))
  const far=band.y>1e9,baked=map.userData.baked
  if(far){
    // Far normals come from the depth atlas, leaving the vertex
    // normal available for signed quad extents in the shadow pass.
    const size=attribute('normal','vec3')
    const axes=modelViewMatrix.transpose()
    const right=axes.mul(vec4(1,0,0,0)).xyz.normalize()
    const up=axes.mul(vec4(0,1,0,0)).xyz.normalize()
    m.castShadowPositionNode=base.xyz.add(vec3(0,size.z,0))
      .add(right.mul(size.x)).add(up.mul(size.y)).add(air.xyz.mul(sway.add(branch)))
  }else{
    const shift=detail.x.mul(base.w).mul(observer.sub(positionLocal).length().smoothstep(6,8).oneMinus())
    m.positionNode=m.positionNode.add(normalLocal.mul(shift))
  }
  function sampleAt(xy){
    const q=fract(xy.xyx.mul(vec3(.1031,.11369,.13787)))
    const v=q.add(q.dot(q.yzx.add(19.19)))
    return fract(v.x.add(v.y).mul(v.z))
  }
  const width=map.userData.stride
  const cut=sampleAt(screenCoordinate.xy).mul(.24).add(.88)
  const noise=sampleAt(screenCoordinate.yx.add(73))
  const visible=loose.lessThan(-2.5).select(noise.lessThan(loose.negate().sub(3)),noise.greaterThanEqual(loose.negate().sub(1)))
  m.maskNode=visible.and(d.greaterThan(limits.x.mul(cut)).and(d.lessThanEqual(limits.y.mul(cut))))
  const fixed=loose.equal(0)
  const tint=frontFacing.or(fixed).select(vec3(1),vec3(1.08,1.1,1.16))
  if(far){
    const other=sampleAt(screenCoordinate.xy.add(37)).lessThan(rind.x)
    const coord=other.select(detail.xy,uv())
    const offset=other.select(rind.yz,detail.zw)
    const field=texture(baked,coord).grad(uv().dFdx(),uv().dFdy())
    const target=coord.sub(offset.mul(field.b.sub(.502)).mul(field.a))
    const tiles=width/256
    const inside=target.mul(tiles).floor().equal(coord.mul(tiles).floor())
    const at=inside.all().select(target,coord)
    const normal=texture(baked,at).grad(uv().dFdx(),uv().dFdy()).rg.sub(.502).mul(2)
    m.normalNode=vec3(normal,float(1).sub(normal.dot(normal)).max(.05).sqrt()).normalize()
    const shadow=Fn(builder=>builder.renderer.shadowMap.enabled&&
      builder.lightsNode.getLights().some(light=>light.castShadow&&light.shadow)?vec3(.69,.75,.75):vec3(1))()
    m.colorNode=texture(map,at).grad(uv().dFdx(),uv().dFdy()).mul(vec4(tint.mul(shadow),1))
  }else{
    const wood=rind.x.greaterThan(.5)
    const up=modelViewMatrix.mul(vec4(0,1,0,0)).xyz.normalize()
    const cols=width/1024
    const origin=detail.w.add(.5).floor()
    const tile=vec2(origin.mod(cols),origin.div(cols).floor()).mul(1024)
    const start=tile.x.add(8)
    const wrapped=uv().x.mul(width).sub(start).mod(1008).add(start).div(width)
    const barkUV=vec2(wrapped,uv().y)
    const read=(tex,at)=>texture(tex,at).grad(uv().dFdx(),uv().dFdy())
    const coord=detail.yz.add(detail.zy.mul(vec2(.09,-.18))).div(vec2(.72,.108))
    function grain(at){
      const repeat=at.mod(2)
      const fold=repeat.sub(1).abs().oneMinus()
      const sample=texture(baked,tile.add(vec2(16,908)).add(fold.mul(vec2(720,108))).div(width))
      return {sample,slope:sample.rg.sub(.502).mul(repeat.oneMinus().sign())}
    }
    const fibre=grain(coord),grit=grain(detail.yz.mul(vec2(4,3)).div(vec2(.72,.108)))
    const strength=d.smoothstep(2,7).oneMinus().mul(rind.x.greaterThan(5.5).select(.24,1))
    const tangent=normalViewGeometry.cross(up)
    const ray=vec2(positionViewDirection.dot(tangent),positionViewDirection.dot(up))
    const offset=ray.mul(read(baked,barkUV).b.sub(.502)).mul(strength).mul(vec2(9,3)).div(width)
    const at=wood.select(barkUV.add(offset),uv())
    const field=read(baked,at)
    const slope=field.rg.sub(.502).add(fibre.slope.add(grit.slope.mul(.88)).mul(strength))
    const delta=tangent.mul(slope.x).add(up.mul(slope.y))
    m.normalNode=wood.select(normalViewGeometry.add(delta.mul(2.1)).normalize(),
      fixed.select(normalViewGeometry.mul(faceDirection),normalViewGeometry))
    const shade=fibre.sample.a.mul(fibre.sample.b.mul(.99).add(.52)).mul(grit.sample.b.mul(.88).add(.65))
    const ao=field.a.mul(shade.sub(1).mul(strength).add(1))
    const close=d.smoothstep(3,7).oneMinus().mul(field.a.smoothstep(.75,1))
    const blade=loose.greaterThan(0).select(close,0)
    const rib=field.r.sub(.502).abs().smoothstep(.009,.036).oneMinus().mul(field.g.mul(.72).oneMinus())
    const pigment=tint.mul(vec3(1.7,1.3,.52).mul(blade).mul(rib).add(1))
    const opacity=field.b.smoothstep(.18,.48).oneMinus().mul(blade).oneMinus()
    m.colorNode=read(map,at).mul(vec4(wood.select(vec3(ao),pigment),opacity))
  }
  // The graph owns the sole colour/alpha lookup. Setting material.map
  // as well would multiply another, unshifted sample into shadow alpha.
  const twig=rind.w.lessThan(0),alpha=m.colorNode.a
  const edge=loose.greaterThan(0).select(.025,.12)
  m.alphaToCoverage=true
  m.blending=CustomBlending
  m.blendSrc=OneFactor
  m.blendDst=ZeroFactor
  m.blendSrcAlpha=OneFactor
  m.blendDstAlpha=OneMinusSrcAlphaFactor
  m.maskShadowNode=m.maskNode.and(alpha.greaterThan(twig.select(.085,.35)))
  m.maskNode=m.maskNode.and(alpha.greaterThan(twig.select(.12,edge)))
  const pigment=far?m.colorNode.rgb:twig.select(vec3(1),m.colorNode.rgb)
  const leaf=alpha.sub(edge).div(loose.greaterThan(0).select(.56,.76)).clamp(0,1)
  const coverage=twig.select(alpha.mul(1.65).clamp(.25,1),leaf)
  const transparentTarget=m.transparentTarget=uniform(false,'bool')
  m.maskNode=m.maskNode.and(transparentTarget.not().or(coverage.greaterThan(sampleAt(screenCoordinate.xy.add(119)))))
  m.colorNode=vec4(pigment,transparentTarget.select(1,coverage))
  m.specularIntensityNode=loose.equal(0).or(warm).select(0,1)
  // Only the moving parts of a spray transmit light.
  m.thicknessPowerNode=float(4)
  m.thicknessDistortionNode=float(0)
  m.thicknessColorNode=diffuseColor.rgb.mul(loose.abs().mul(4).min(1)).mul(warm.select(vec3(.27,.21,.067),vec3(.15)))
  return m
}
