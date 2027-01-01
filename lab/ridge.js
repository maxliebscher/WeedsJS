import * as T from 'three/webgpu'
import {attribute,cameraPosition,dot,Fn,int,mix,texture,uniform,uv,vec2,vec3} from 'three/tsl'
import {ridge} from './stands.js'

// The profiles rotate around the foot, not the centre of their picture.
// Store the per-tree dimensions in metres so the CPU counter and the
// shader see the same overdraw, including the holes between branches.
export function ridgeProfiles(views,wood,land){
  const groups={open:[],stand:[],low:[]}
  views.forEach((v,i)=>groups[v.stand?'stand':v.low?'low':'open'].push(i))
  return ridge(wood).map(p=>{
    const candidates=groups[p.shape],id=candidates[Math.floor(p.view*candidates.length)]
    const {up,right,radius,cut}=views[id],[x,y,z]=p.at,s=p.scale,h=s*p.tall
    const [u,v,w,t]=cut
    const base=up+radius*(2*v+t-1),offset=right+radius*(2*u+w-1)
    return {root:[x,y+land(x,z)+base*h,z],width:radius*s*w,offset:offset*s,height:radius*h*t,id,cut,...p}
  })
}

export function createRidge({views,tile,pixels},wood,land){
  const rows=ridgeProfiles(views,wood,land)
  const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  const attr=(name,read)=>g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(rows.flatMap(read)),4))
  attr('ridgeRoot',p=>[...p.root,p.width])
  attr('ridgeSize',p=>[p.height,p.offset,p.id,p.flip])
  attr('ridgeTint',p=>[p.tone,p.warm,p.layer,0])
  attr('ridgeUV',p=>p.cut)
  g.instanceCount=rows.length
  const chart=new T.DataArrayTexture(pixels,tile,tile,views.length)
  chart.magFilter=T.LinearFilter;chart.minFilter=T.LinearMipmapLinearFilter;chart.generateMipmaps=true;chart.needsUpdate=true
  const direct=uniform(new T.Color()),sky=uniform(new T.Color()),sun=uniform(new T.Vector3()),season=uniform(1)
  const material=new T.MeshBasicNodeMaterial({alphaToCoverage:true,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.ZeroFactor,
    blendSrcAlpha:T.OneMinusDstAlphaFactor,blendDstAlpha:T.OneFactor})
  const root=attribute('ridgeRoot','vec4'),size=attribute('ridgeSize','vec4'),tint=attribute('ridgeTint','vec4')
  const eye=cameraPosition.xz.sub(root.xz).normalize(),right=vec2(eye.y,eye.x.negate())
  material.positionNode=Fn(()=>{
    const p=attribute('position','vec3'),x=p.x.mul(root.w).add(size.y.mul(size.w))
    return root.xyz.add(vec3(right.x.mul(x),p.y.mul(size.x),right.y.mul(x)))
  })()
  const cut=attribute('ridgeUV','vec4'),at=vec2(uv().x.sub(.5).mul(size.w).add(.5),uv().y).mul(cut.zw).add(cut.xy)
  const mask=texture(chart,at).depth(int(size.z.add(.5))).toVar()
  const fall=season.smoothstep(1.65,2.95),bare=mask.b
  const cover=mask.a.mul(fall.oneMinus()).mul(season.mul(.25).add(.75).min(1))
  const alpha=cover.max(bare).mul(1.24).clamp()
  material.maskNode=alpha.greaterThan(.08)
  material.opacityNode=alpha
  material.colorNode=Fn(()=>{
    const sample=mask.rg.div(mask.a.max(.01)),light=sample.x
    const face=dot(right,sun.xz).mul(size.w).mul(sample.y.sub(.5)).mul(1.65)
    const sunlit=face.add(sun.y.mul(.57)).add(.16).clamp(.06,1)
    const bounce=sky.mul(light.mul(.93).add(.19)),lit=direct.mul(light.mul(light).mul(1.45)).mul(sunlit)
    const green=mix(vec3(.054,.084,.045),vec3(.098,.112,.041),tint.y)
    const autumn=mix(vec3(.182,.072,.022),vec3(.36,.245,.04),tint.y)
    const leaf=mix(green,autumn,season.add(tint.y.mul(.38)).smoothstep(1.56,2.28))
    const bark=vec3(.067,.058,.042).mul(sky.add(direct.mul(.15)))
    const colour=mix(bark,leaf.mul(lit.add(bounce)),cover.div(bare.max(.01)).min(1))
    // Lose local contrast with distance. Scene fog supplies the actual
    // horizon colour and its dependence on the direction of the sun.
    return mix(colour.mul(tint.x),sky.mul(vec3(.13,.15,.105)),tint.z.mul(.116))
  })()
  const mesh=new T.Mesh(g,material)
  mesh.frustumCulled=false;mesh.name='Ridge'
  return {mesh,info:{draws:1,triangles:2*rows.length},
    set season(value){season.value=value},
    light({sun:source,sky:ambient}){
      sun.value.subVectors(source.position,source.target.position).normalize()
      direct.value.copy(source.color).multiplyScalar(source.intensity/Math.PI)
      sky.value.copy(ambient.color).multiplyScalar(ambient.intensity/Math.PI)
    },
    dispose(){mesh.removeFromParent();material.dispose();chart.dispose();g.dispose()}
  }
}
