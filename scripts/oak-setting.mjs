// Host scenery for the oak comparison. Only the tree enters the timed pass.
import {growTree,plantTrees} from '../src/trees.js'
import {matureForms} from '../src/mature.js'
import {createPlantGeometry} from '../src/geometry.js'
import {groundDetail,releaseGroundDetail} from '../src/foliage.js'
import {stream,tau,ease} from '../src/branching.js'
import {lightShadowMatrix,positionWorld,texture,uniform,vec2,vec4} from 'three/tsl'

export function daylight(T){
  const w=256,h=128,data=new Uint16Array(w*h*4)
  const air=new T.Color(1.035,1.26,1.468),top=new T.Color(.12,.33,.79)
  const earth=new T.Color(.22,.18,.094),colour=new T.Color()
  for(let y=0;y<h;y++){
    const up=Math.sin(Math.PI*((y+.5)/h-.5))
    // Give both sides of the filtered horizon the same radiance as
    // the haze, including the first cubemap samples below the horizon.
    const slope=Math.max(0,(Math.abs(up)-.026)/.974)
    colour.copy(air).lerp(up>0?top:earth,slope**(up>0?.62:.32))
    for(let x=0;x<w;x++){
      const i=4*(y*w+x)
      for(let j=0;j<3;j++)data[i+j]=T.DataUtils.toHalfFloat(j===0?colour.r:j===1?colour.g:colour.b)
      data[i+3]=T.DataUtils.toHalfFloat(1)
    }
  }
  const sky=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
  sky.mapping=T.EquirectangularReflectionMapping
  sky.magFilter=sky.minFilter=T.LinearFilter
  sky.needsUpdate=true
  return {sky,haze:new T.Fog(air,51,372)}
}

export function treeLine(T){
  const r=stream(715),places=[]
  const forms=['broad','oak','alder','shrub'].map((name,i)=>growTree(name,{seed:71+i,detail:'far'}))
  forms.push(growTree('shrub',{seed:137,detail:'far',density:1.35}))
  for(let band=0;band<3;band++)for(let x=-147;x<147;x+=r.range(1.3,4.2)){
    const row=band===0
    const z=-113-26*band+11*Math.sin(.056*x+band)+r.range(-9,9)
    const size=.69+.14*Math.cos(.107*x+band)+.11*Math.sin(.25*x)
    if(row){
      const cover=1.5+.43*Math.cos(x*.18)
      places.push({at:[x,-.43,z-6],tree:4,tone:.49,turn:r()*tau,scale:r.range(1.13,1.76)*cover})
    }
    places.push({at:[x,row?-.14:0,z],turn:r()*tau,scale:size*r.range(.62,1.32)*(row?2.45:1),
      tall:r.range(.74,1.24),tone:r.range(.48,1),tree:row?3:r.pick([0,0,1,1,2])})
  }
  const grove=plantTrees(forms,places,{wood:new T.MeshLambertMaterial({vertexColors:true}),
    leaves:new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})})
  for(const m of grove.children)m.castShadow=m.receiveShadow=false
  return grove
}

// Approximate the sky blocked from the meadow by each shoot. A high
// shoot casts a broader, weaker patch. The sun uses its own shadow map.
function shelter(shoots){
  const span=32,n=64,step=n/span,shade=new Float32Array(n*n)
  for(const [,x,y,z] of shoots){
    const u=(x+span/2)*step,v=(z+span/2)*step,r=(.86+.44*y)*step
    for(let j=Math.max(0,Math.ceil(v-r));j<=Math.min(v+r,n-1);j++){
      for(let i=Math.max(0,Math.ceil(u-r));i<=Math.min(u+r,n-1);i++){
        const w=Math.max(0,1-((i-u)**2+(j-v)**2)/(r*r))
        shade[j*n+i]+=w*w/(r*r)
      }
    }
  }
  for(let i=0;i<shade.length;i++)shade[i]=.53+.47*Math.exp(-.17*shade[i])
  return (x,z)=>{
    const u=(x+span/2)*step,v=(z+span/2)*step
    if(u<0||v<0||u>=n-1||v>=n-1)return 1
    const a=Math.floor(u),b=Math.floor(v),t=u-a,s=v-b,i=b*n+a
    return (1-s)*((1-t)*shade[i]+t*shade[i+1])+s*((1-t)*shade[i+n]+t*shade[i+n+1])
  }
}

// The shadow map of a close view covers a few metres around the lens.
// Its border used to end the shade on the grass in a straight, stepped
// line. Beyond it the meadow reads the light that passes the crown from
// a soft chart, seen along the same sun and wide enough for the tree.
export function crownShade(T,shoots,height){
  const n=256,span=28,step=n/span,data=new Uint8Array(n*n).fill(255),depth=new Float32Array(n*n)
  const chart=new T.DataTexture(data,n,n,T.RedFormat)
  chart.magFilter=chart.minFilter=T.LinearFilter
  const right=new T.Vector3(),up=new T.Vector3(),centre=new T.Vector3(0,.47*height,0),sun=new T.Vector3()
  // Area of one shoot across the ray, spread over a soft disc. The sum
  // covers as much of the meadow as the full shadow map does.
  const area=.163,radius=1.03,girth=matureForms.oak.girth*height
  function stamp(x,y,z,r,weight){
    const u=(right.x*x+right.y*(y-centre.y)+right.z*z+span/2)*step-.5
    const v=(up.x*x+up.y*(y-centre.y)+up.z*z+span/2)*step-.5
    r*=step
    for(let j=Math.max(0,Math.ceil(v-r));j<=Math.min(v+r,n-1);j++){
      for(let i=Math.max(0,Math.ceil(u-r));i<=Math.min(u+r,n-1);i++){
        const w=1-((i-u)**2+(j-v)**2)/(r*r)
        if(w>0)depth[j*n+i]+=weight*w*w
      }
    }
  }
  function turn(direction){
    if(sun.distanceToSquared(direction)<1e-10)return
    sun.copy(direction)
    right.set(0,1,0).cross(sun).normalize()
    up.crossVectors(sun,right)
    depth.fill(0)
    for(const [,x,y,z] of shoots)stamp(x,y,z,radius,3*area/(Math.PI*radius*radius))
    for(let y=0;y<.6*height;y+=.08)stamp(0,y,0,1.3*girth*(1-.6*y/height)+.22,.17)
    for(let i=0;i<data.length;i++)data[i]=Math.round(255*Math.exp(-depth[i]))
    chart.needsUpdate=true
  }
  // Set on every material of the meadow. Three hands over the light from
  // its own map. Blend before that map ends, not at its last texel.
  function receiver(lamp){
    const U=uniform(right),V=uniform(up),C=uniform(centre)
    return near=>{
      const at=positionWorld.sub(C),coord=vec2(at.dot(U),at.dot(V)).div(span).add(.5)
      const frame=lightShadowMatrix(lamp).mul(vec4(positionWorld,1)).xy.sub(.5).abs().mul(2)
      return frame.x.max(frame.y).smoothstep(.62,.96).mix(near,texture(chart,coord).level(0).r)
    }
  }
  return {chart,turn,receiver,dispose(){chart.dispose()}}
}

function surface(T,ground,earth,light){
  const {geometry,material}=ground,{position,color}=geometry.attributes
  const uv=new T.BufferAttribute(new Float32Array(position.count*2),2)
  const span=32,n=1024,texels=new Uint8Array(n*n*4)
  for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/span,.5+position.getZ(i)/span)
  // The floor's contact tint compensates for green grass. At the base
  // the pigment comes from soil instead. Keep the dark contact neutral.
  for(let i=0;i<position.count;i++){
    const dark=1-color.getX(i)
    color.setY(i,1-.91*dark)
    color.setZ(i,1-.77*dark)
  }
  geometry.setAttribute('uv',uv)
  const litter=groundDetail().clone(),detail=litter.image.data
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5-n/2)*span/n,z=(j+.5-n/2)*span/n,r=Math.sqrt(x*x+z*z)
    const grain=detail[(j%256)*256+i%256]/255-.5
    const patch=detail[(j>>2)*256+(i>>2)]/255-.5
    const soil=ease(1.45*earth.radius-r+.63*grain+.5*patch)
    const weight=(1+.86*grain+.73*patch)*light(x,z)
    const mix=ease((15.5-r)/4),k=(j*n+i)*4
    texels[k]=Math.min(255,111+mix*((111+13*soil)*weight-111))
    texels[k+1]=Math.min(255,126+mix*((126-38*soil)*weight-126))
    texels[k+2]=Math.min(255,45+mix*((45+16*soil)*weight-45))
    texels[k+3]=255
  }
  releaseGroundDetail()
  const fine=uv.clone()
  for(let i=0;i<position.count;i++)fine.setXY(i,position.getX(i)/2.8,position.getZ(i)/2.8)
  geometry.setAttribute('uv1',fine)
  litter.channel=1
  material.bumpMap=litter
  material.bumpScale=.011
  material.aoMap=litter
  material.aoMapIntensity=.52
  const map=new T.DataTexture(texels,n,n)
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.needsUpdate=true
  material.color.setScalar(.202)
  material.map=map
}

// Use the oak outline for the few dry leaves caught between root
// shoulders. They belong to the receiving surface in this scene.
function leafFall(T){
  const {outline,leaf}=matureForms.oak,points=[0,.075,-.5],index=[]
  for(let i=1;i<outline.length-1;i++){
    const t=i/(outline.length-1),k=2*i-1
    for(const side of [-outline[i],outline[i]])points.push(side*leaf[2]*.5,.075*(1-2*t)**2+.04*side*t,t-.5)
    if(i===1)index.push(0,k,k+1)
    else index.push(k-2,k,k+1,k-2,k+1,k-1)
  }
  const tip=points.length/3
  points.push(0,.075,.5)
  index.push(tip-2,tip,tip-1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

// Last year's cups. The rim curls in and rings of scales roughen the
// outside. The mouth stays open, so the dark inside shows.
function acornCup(T){
  const profile=[[.0015,-.006],[.0052,-.0048],[.0081,-.0012],[.0088,.0025],[.0082,.0043],[.0071,.0036],[.0062,-.0005],[.001,-.0032]]
  const g=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),12),p=g.attributes.position
  const colour=new Float32Array(p.count*3),c=new T.Color()
  for(let i=0;i<p.count;i++){
    const row=i%profile.length,out=1+(row<5?.055*Math.sin(5.1*row+2.4*Math.floor(i/profile.length)):0)
    p.setX(i,p.getX(i)*out);p.setZ(i,p.getZ(i)*out)
    c.set(row<5?(row%2?0x8a7357:0x6c573f):0x4a3320).toArray(colour,3*i)
  }
  g.setAttribute('color',new T.BufferAttribute(colour,3))
  g.computeVertexNormals()
  return g
}

export function meadow(T,ground,{earth,litter,pockets,mound},shoots,site){
  const light=shelter(shoots)
  surface(T,ground,earth,light)
  const group=new T.Group(),colour=new T.Color(),up=new T.Vector3(0,1,0)
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0)),hits=[]
  const stem=new T.Object3D()
  function place(mesh,i,x,z,turn,ink){
    stem.position.set(x,0,z)
    stem.quaternion.identity()
    if(x*x+z*z<16){
      // Follow the very triangles the camera sees, even inside a pocket.
      ray.ray.origin.set(x,1,z)
      hits.length=0
      const hit=ray.intersectObject(ground,false,hits)[0]
      if(hit){
        stem.position.y=hit.point.y
        stem.quaternion.setFromUnitVectors(up,hit.face.normal)
      }
    }
    if(site)stem.position.y=site.at(x,z)??0
    stem.rotateY(turn)
    stem.updateMatrix()
    mesh.setMatrixAt(i,stem.matrix)
    mesh.setColorAt(i,ink.multiplyScalar(light(x,z)))
  }
  const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  // The pocket centres leave room for both growth poses. Windrows of
  // shorter grass and fallen leaves reach the actual edge of the soil.
  const scatter=stream(615)
  const bank=mound.map(({at:[x,,z]})=>{
    const f=1+scatter.range(.06,.32)/Math.hypot(x,z)
    return {at:[x*f,0,z*f],radius:scatter.range(.16,.33),amount:Math.floor(scatter()**1.5*10)}
  })
  const drift=[...litter,...bank]
  const dry=new T.InstancedMesh(leafFall(T),new T.MeshLambertMaterial({side:T.DoubleSide}),
    drift.reduce((n,patch)=>n+patch.amount,0))
  const random=stream(3181)
  let k=0
  for(const {at:[x,,z],amount,radius} of drift)for(let i=0;i<amount;i++){
    const a=random()*tau,r=random()**.7*(radius??(amount>2?.35:.83))
    const x0=x+r*Math.cos(a),z0=z+r*Math.sin(a)
    stem.scale.setScalar(random.range(.068,.137))
    colour.set(random.pick([0x74502d,0x705238,0x4e3c2b,0x9c763b]))
    place(dry,k++,x0,z0,random()*tau,colour)
  }
  dry.castShadow=dry.receiveShadow=true
  group.add(ground,dry)
  if(site){
    // The host's ground lies over the plain floor and brings its own
    // leaves. Keep the floor below it as the view beyond its border.
    ground.position.y=-.035
    dry.visible=false
    group.add(site.group)
  }
  // Reuse the meadow both close to the camera and as a fine fringe
  // against the distant wood. Keep taller straw out of the deep shade.
  for(const local of [true,false]){
    // Changing the number of roots must not replant the distant field.
    const r=stream(local?1833:5170)
    const g=createPlantGeometry('meadow',{lod:local?'near':'far',seed:local?7:19})
    const grass=new T.InstancedMesh(g,material,local?13200:46000)
    let n=0
    for(let i=0;i<grass.count;i++){
      const clumps=i<4*bank.length?bank:pockets
      const pocket=local&&i<900?clumps[i%clumps.length]:null
      const a=r()*tau,radius=pocket?pocket.radius*r()**.7:1.28+6.6*r()**1.25
      const z=local?(pocket?.at[2]??0)+Math.sin(a)*radius:r.range(-66,56)
      // Cover the combined view of all four lenses, well past the oak.
      const x=local?(pocket?.at[0]??0)+Math.cos(a)*radius:r.range(-1,1)*Math.max(1.18*(8-z),.9*(25-z),.39*(60-z))
      const d=Math.hypot(x,z)
      const growth=.5+.24*Math.cos(x*1.41+z)+.21*Math.sin(z*1.57-x*.81)
      const cover=local?ease((7.9-d)/4):ease(Math.min((z+57+11*growth)/36,(56-z)/7))
      const inner=ease((d-1.11+.28*growth)/1.62)
      const scale=(local?.71:.99)*r.range(.62,1.3)*(.5+.96*growth)*Math.sqrt(cover)*(.32+.68*inner)
      if(!pocket&&r()>.18+.86*inner)continue
      const tall=r.range(.46,.93),turn=r()*tau
      if(scale<.095)continue
      stem.scale.set(scale,tall*scale,scale)
      colour.setRGB(1+.31*growth,.77+.15*growth,.94-.16*growth)
      place(grass,n++,x,z,turn,colour)
    }
    grass.count=n
    grass.castShadow=local
    grass.receiveShadow=true
    group.add(grass)
  }
  // Cups roll into the angle between two roots and come to rest there.
  const roll=stream(907),cups=new T.InstancedMesh(acornCup(T),material,84)
  for(let i=0;i<cups.count;i++){
    const {at:[x,,z]}=mound[Math.floor(roll()*mound.length)],r=Math.hypot(x,z)
    const f=1+(.03+.75*roll()**2.2)/r,turn=roll()*tau
    stem.scale.setScalar(roll.range(.85,1.35))
    place(cups,i,x*f,z*f,turn,colour.setScalar(roll.range(.7,1.25)))
    stem.position.y+=.0055
    stem.rotateX(roll.range(-1.5,1.5))
    stem.updateMatrix()
    cups.setMatrixAt(i,stem.matrix)
  }
  cups.castShadow=cups.receiveShadow=true
  group.add(cups)
  return group
}

export function disposeSetting(group){
  const materials=new Set()
  for(const mesh of group.children){
    if(!mesh.isMesh)continue
    materials.add(mesh.material)
    mesh.geometry.dispose()
    if(mesh.isInstancedMesh)mesh.dispose()
  }
  for(const m of materials){m.map?.dispose();m.bumpMap?.dispose();m.dispose()}
}
