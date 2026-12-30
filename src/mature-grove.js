import * as T from 'three'
import {selectViews,views} from './tree-projection.js'
import {crownVolumes,neighbourSky} from './crown-light.js'
import {frames} from './mature.js'
import {overlap} from './grove-range.js'
import {matureLevels,tile,coverageMips} from './mature-distance.js'

const hashGLSL=`
      float sampleAt(vec2 xy){
        vec3 q=fract(xy.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
`
const rangeGLSL=`
      float cut=.88+.24*sampleAt(gl_FragCoord.xy);
      if(rangeAt<=limits.x*cut||rangeAt>limits.y*cut)discard;`

function moveWood(s){
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
      varying float vTwig;
      varying float vSky;
      attribute float loose;
      attribute vec4 rind;
      attribute vec4 detail;
      varying vec4 vDetail;
      varying vec2 vOffset;
      varying vec4 vStem;
      varying float layer;
      attribute vec4 base;
      uniform vec4 gust;
      uniform vec3 observer;
      varying float rangeAt;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      vTwig=1.-step(0.,rind.w);vSky=abs(rind.w);layer=loose;
      vDetail=detail;vOffset=rind.yz;
      vStem=vec4((position-base.xyz)/base.w,rind.x);
      rangeAt=distance(base.xyz,observer)/base.w;
      if(rind.x>.5&&loose==0.)transformed+=normal*detail.x*base.w*(1.-smoothstep(6.,8.,distance(observer,position)));
      #ifdef TREE_SHADOW
        // Far vertices store signed half-extents in the unused normal.
        // Rebuild the plane in the light basis while retaining the
        // viewer's blend of elevations and distance bands.
        if(loose<0.){
          mat3 axes=transpose(mat3(modelViewMatrix));
          transformed=base.xyz+vec3(0.,normal.z,0.)
            +normalize(axes[0])*normal.x+normalize(axes[1])*normal.y;
        }
      #endif
      float h=max(0.,position.y-base.y), t=gust.w, phase=dot(base.xz,vec2(.17,.23));
      float bend=h*h*.0012*sin(.9*t+phase)+.006*h*sin(t*2.+position.x*.7+phase);
      transformed+=gust.xyz*(bend+.035*max(loose,0.)*sin(7.*t+position.z*5.));`)
}

// Shadow cameras share the viewer's distance bands and the wood motion.
// The renderer forces alphaTest=.5 for MSAA. Use our own stroke test
// because shadow maps are single-sampled.
function fadeShadow(material,eye,band,wind){
  material.defines={...material.defines,TREE_SHADOW:1}
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{gust:{value:wind},observer:{value:eye},limits:{value:band}})
    moveWood(s)
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying float rangeAt,layer,vTwig;
      varying vec4 vStem,vDetail;
      uniform vec2 limits;
      ${hashGLSL}`)
    .replace('#include <map_fragment>',`
      vec2 at=vMapUv;
      if(layer<0.){
        float noise=sampleAt(gl_FragCoord.yx+73.);
        if(layer < -2.5 ? noise>=-3.-layer : noise< -1.-layer)discard;
        if(sampleAt(gl_FragCoord.xy+37.)<vStem.w)at=vDetail.xy;
      }
      float area=textureGrad(map,at,dFdx(vMapUv),dFdy(vMapUv)).a;
      if((layer<0.||vStem.w<.5)&&area<(vTwig>.5?.085:.35))discard;
      ${rangeGLSL}`)
    .replace('#include <alphatest_fragment>','')
  }
  return material
}

function classic(map,wind,eye,band){
  // Three r185 has no SunLight count in its shader preprocessor.
  const sunShadow=T.ShaderChunk.lights_fragment_begin.includes('NUM_SUN_LIGHT_SHADOWS')?'+ NUM_SUN_LIGHT_SHADOWS':''
  const transparentTarget={value:false}
  const m=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:1,alphaToCoverage:true})
  m.transparentTarget=transparentTarget
  // Coverage selects colour samples. Preserve the target's opaque
  // alpha instead of unpremultiplying the resolved colour twice.
  m.blending=T.CustomBlending
  m.blendSrc=T.OneFactor
  m.blendDst=T.ZeroFactor
  m.blendSrcAlpha=T.OneFactor
  m.blendDstAlpha=T.OneMinusSrcAlphaFactor
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{transparentTarget,stride:{value:map.userData.stride},baked:{value:map.userData.baked},gust:{value:wind},observer:{value:eye},limits:{value:band}})
    moveWood(s)
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying float vSky;
      varying float vTwig;
      uniform sampler2D baked;
      uniform float stride;
      uniform bool transparentTarget;
      uniform mat4 modelMatrix;
      varying vec4 vDetail;
      varying vec2 vOffset;
      uniform vec2 limits;
      varying vec4 vStem;
      varying float layer;
      varying float rangeAt;
${hashGLSL}      `)
    .replace('#include <map_fragment>',`
      vec2 coord=vMapUv;
      vec4 field=vec4(.5,.5,.5,1.);
      if(layer<0.){
        bool other=sampleAt(gl_FragCoord.xy+37.)<vStem.w;
        if(other)coord=vDetail.xy;
        // A single inverse reprojection. Reject empty depths and disallow
        // travel across atlas cells at silhouettes.
        vec2 ddx=dFdx(vMapUv),ddy=dFdy(vMapUv);
        field=textureGrad(baked,coord,ddx,ddy);
        vec2 shift=(other?vOffset:vDetail.zw)*(field.b-.502)*field.a;
        vec2 target=coord-shift;
        vec2 grid=vec2(stride/256.);
        if(all(equal(floor(coord*grid),floor(target*grid))))coord=target;
        field=textureGrad(baked,coord,ddx,ddy);
        diffuseColor*=textureGrad(map,coord,ddx,ddy);
      }else{
        if(vStem.w>.5){
          float origin=floor(vDetail.w+.5),cols=stride/1024.;
          vec2 tile=vec2(mod(origin,cols),floor(origin/cols))*1024.;
          coord.x=(tile.x+8.+mod(coord.x*stride-tile.x-8.,1008.))/stride;
          float strength=(1.-smoothstep(2.,7.,rangeAt))*(vStem.w>5.5?.24:1.);
          vec3 up=normalize(mat3(viewMatrix)*modelMatrix[1].xyz);
          vec3 eyeDir=normalize(vViewPosition);
          vec2 ray=vec2(dot(eyeDir,cross(vNormal,up)),dot(eyeDir,up));
          // Bound parallax inside the guard texels at grazing angles.
          coord+=ray*(textureGrad(baked,coord,dFdx(vMapUv),dFdy(vMapUv)).b-.502)*strength*vec2(9.,3.)/stride;
          field=textureGrad(baked,coord,dFdx(vMapUv),dFdy(vMapUv));

          vec2 repeatUV=mod((vDetail.yz+vDetail.zy*vec2(.09,-.18))/vec2(.72,.108),2.);
          vec2 micro=(tile+vec2(16.,908.)+(1.-abs(repeatUV-1.))*vec2(720.,108.))/stride;
          vec4 fibre=texture2D(baked,micro);
          vec2 weave=mod(vDetail.yz*vec2(4.,3.)/vec2(.72,.108),2.);
          vec2 small=(tile+vec2(16.,908.)+(1.-abs(weave-1.))*vec2(720.,108.))/stride;
          vec4 grit=texture2D(baked,small);
          float shade=fibre.a*(.52+.99*fibre.b)*(.65+.88*grit.b);
          diffuseColor.rgb*=field.a*mix(1.,shade,strength);
          field.rg+=strength*((fibre.rg-.502)*sign(1.-repeatUV)+.88*(grit.rg-.502)*sign(1.-weave));
        }
        // Winter strokes carry pigment in the vertex colour. Transparent
        // texels contribute only coverage, never a second RGB attenuation.
        vec4 paint=textureGrad(map,coord,dFdx(vMapUv),dFdy(vMapUv));
        diffuseColor*=vTwig>.5?vec4(vec3(1.),paint.a):paint;
        if(layer>0.&&rangeAt<7.){
          vec4 blade=textureGrad(baked,coord,dFdx(vMapUv),dFdy(vMapUv));
          float detailAt=(1.-smoothstep(3.,7.,rangeAt))*smoothstep(.75,1.,blade.a);
          float rib=(1.-smoothstep(.009,.036,abs(blade.r-.502)))*(1.-.72*blade.g);
          diffuseColor.rgb*=1.+detailAt*rib*vec3(1.7,1.3,.52);
          diffuseColor.a*=mix(1.,smoothstep(.18,.48,blade.b),detailAt);
        }
      }`)
    .replace('#include <alphatest_fragment>',`
      if(vTwig>.5){
        // No stochastic holes along a connected twig. A subpixel
        // width contributes partial MSAA coverage on a solid centreline.
        if(diffuseColor.a<.12)discard;
        diffuseColor.a=clamp(diffuseColor.a*1.65,.25,1.);
      }else{
        float edge=layer>0.?.025:.12;
        if(diffuseColor.a<=edge)discard;
        diffuseColor.a=clamp((diffuseColor.a-edge)/(layer>0.?.56:.76),0.,1.);
      }
      if(layer<0.){
        // A flat elevation cannot shadow its interior like a volume.
        #if defined(USE_SHADOWMAP) && (NUM_DIR_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS + NUM_POINT_LIGHT_SHADOWS ${sunShadow} > 0)
          diffuseColor.rgb*=vec3(.69,.75,.75);
        #endif
        float noise=sampleAt(gl_FragCoord.yx+73.);
        if(layer < -2.5 ? noise>=-3.-layer : noise< -1.-layer)discard;
      }
${rangeGLSL}
      if(transparentTarget){
        if(diffuseColor.a<=sampleAt(gl_FragCoord.xy+119.))discard;
        diffuseColor.a=1.;
      }
      if(!gl_FrontFacing&&layer!=0.) diffuseColor.rgb*=vec3(1.08,1.1,1.16);`)
    .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
      if(layer!=0.)normal*=faceDirection;
      if(layer<0.){
        vec2 slope=(field.rg-.502)*2.;
        normal=normalize(vec3(slope,sqrt(max(.05,1.-dot(slope,slope)))));
      }else if(vStem.w>.5){
        vec3 up=normalize(mat3(viewMatrix)*modelMatrix[1].xyz);
        vec3 tangent=cross(normal,up);
        normal=normalize(normal+2.1*((field.r-.502)*tangent+(field.g-.502)*up));
      }`)
    .replace('#include <aomap_fragment>',`#include <aomap_fragment>
      reflectedLight.indirectDiffuse*=vSky*(vStem.w<-.5?.73:1.);`)
    .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
      if(layer==0.||vStem.w<-.5){material.specularColor=material.specularColorBlended=vec3(0.);material.specularF90=0.;}`)
    .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,',`
      reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*min(1.,abs(layer)*4.)*(vStem.w<-.5?vec3(.27,.21,.067):vec3(.15))*pow(saturate(-dot(geometryViewDir,directLight.direction)),4.);
      RE_Direct( directLight,`))
  }
  return m
}

// Static placements share one index buffer per range, across all species.
// Only the visible index runs are recopied when a tree crosses a boundary.
export function createMatureGrove(trees,places,{reach=[32,110],material=classic,maxTextureSize=2048}={}){
  if(!trees.length||!places.length||reach.length!==2||!(reach[0]>0&&reach[1]>reach[0]))throw new RangeError('Expected trees, placements and two rising distances')
  if(!reach.every(Number.isFinite)||reach[1]>=1e9||!Number.isInteger(maxTextureSize)||maxTextureSize<2048||
    trees.length>25||places.length>64)throw new RangeError('Check reach, texture limit and grove batch size')
  for(const {tree=0,at,scale=1,tall=1,tone=1,turn=0} of places){
    if(!Number.isInteger(tree)||!trees[tree]||!Array.isArray(at)||at.length!==3||
      ![...at,scale,tall,scale*tall,tone,turn].every(v=>Number.isFinite(v)&&Number.isFinite(Math.fround(v)))||
      !(Math.fround(scale)>0&&Math.fround(tall)>0&&Math.fround(scale*tall)>0&&tone>=0))throw new RangeError('Invalid grove placement')
  }
  const width=Math.ceil(Math.sqrt(trees.length)),stride=width*tile
  let size=tile
  while(width*size>maxTextureSize)size/=2
  const side=width*size
  function buffers(n){
    const rgba=()=>new Uint8Array(n*n*4)
    return {pixels:rgba(),far:rgba(),depth:rgba(),relief:rgba()}
  }
  // Bake one full tile at a time. On smaller devices pack a lower mip
  // without changing the UV layout or allocating a full-size atlas.
  const maps=buffers(side),scratch=buffers(tile)
  const shapes=trees.map((tree,i)=>{
    const x=i%width,y=Math.floor(i/width)
    for(const data of Object.values(scratch))data.fill(0)
    const levels=matureLevels(tree,scratch.pixels,tile,0,0,scratch)
    for(const [key,data] of Object.entries(scratch)){
      const src=size===tile?data:coverageMips(data,tile)[Math.log2(tile/size)].data
      for(let j=0;j<size;j++)maps[key].set(src.subarray(j*size*4,(j+1)*size*4),4*((y*size+j)*side+x*size))
    }
    for(const {attributes:{uv,detail,rind}} of levels)for(let k=0;k<uv.count;k++){
      uv.setXY(k,(x+uv.getX(k))/width,(y+uv.getY(k))/width)
      if(rind.getX(k)>.5)detail.setW(k,i)
    }
    return levels
  })
  function texture(data,coverage){
    const map=new T.DataTexture(data,side,side)
    map.userData.stride=stride
    map.anisotropy=coverage?4:1
    if(coverage)map.mipmaps=coverageMips(data,side)
    map.generateMipmaps=!coverage
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true
    return map
  }
  const map=texture(maps.pixels,true),far=texture(maps.far,true)
  far.userData.bare=map.userData.bare=trees.some(tree=>!tree.leafCount)
  map.userData.baked=texture(maps.relief,false)
  far.userData.baked=texture(maps.depth,true)
  const wind=new T.Vector4(),eye=new T.Vector3(),group=new T.Group()
  const rows=places.map(({at,tree=0,turn=0,scale=1,tall=1,tone=1})=>{
    const matrix=new T.Matrix4().makeRotationY(turn).scale(new T.Vector3(scale,scale*tall,scale)).setPosition(...at)
    const transmission=frames.get(trees[tree]).woodForm.optics?.[1]??[.04,.08,.01]
    const red=.14*(1-transmission[0]/transmission[1]),blue=.54*(1-transmission[2]/transmission[1])
    return {red,blue,weights:new Float64Array(6),tall,root:new T.Vector3(...at),tree,matrix,scale,tone,first:-1,end:-1,runs:[],
      sin:Math.sin(turn),cos:Math.cos(turn),half:trees[tree].height*.62*scale}
  })
  crownVolumes(rows,trees)
  // Always start from the prototype. Far vertices move through the
  // neighbours' shade as the camera turns.
  function illuminate(row,a,j,source,k){
    const cover=neighbourSky(row.nearby,a.position.getX(j),a.position.getY(j),a.position.getZ(j))
    const signed=source.rind.getW(k),sky=Math.abs(signed)*cover,shade=1-sky
    const sun=(.54+.46*sky)*row.tone
    a.rind.setW(j,(signed<0?-1:1)*(.035+.965*sky**1.55)/(.54+.46*sky))
    a.color.setXYZ(j,source.color.getX(k)*(sun*(1-row.red*shade)),source.color.getY(k)*sun,
      source.color.getZ(k)*(sun*(1-row.blue*shade)))
  }
  const levels=[...reach,Infinity].map((upTo,l)=>{
    const vertexCount=rows.reduce((n,r)=>n+shapes[r.tree][l].attributes.position.count,0)
    const indexCount=rows.reduce((n,r)=>n+shapes[r.tree][l].index.count,0)
    const g=new T.BufferGeometry(),indices=new Uint32Array(indexCount)
    for(const [name,n] of Object.entries({position:3,normal:3,color:3,uv:2,loose:1,rind:4,base:4,detail:4}))
      g.setAttribute(name,new T.BufferAttribute(new Float32Array(vertexCount*n),n))
    let start=0
    for(const row of rows){
      const shape=shapes[row.tree][l],a=g.attributes
      const part=shape.clone().applyMatrix4(row.matrix)
      for(const [key,attr] of Object.entries(part.attributes))a[key].array.set(attr.array,start*attr.itemSize)
      if(l===2)row.far=shape.attributes
      for(let j=start;j<start+part.attributes.position.count;j++){
        a.base.setXYZW(j,row.root.x,row.root.y,row.root.z,row.scale)
        illuminate(row,a,j,shape.attributes,j-start)
      }
      row.runs.push(Uint32Array.from(shape.index.array,i=>i+start))
      start+=part.attributes.position.count
    }
    g.setIndex(new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage))
    const band=new T.Vector2(l?reach[l-1]:-1,Number.isFinite(upTo)?upTo:1e10)
    const mesh=new T.Mesh(g,material(l===2?far:map,wind,eye,band))
    // Alpha-to-coverage also writes alpha to covered samples. On clear
    // backgrounds use binary coverage so resolve does not square alpha.
    if(mesh.material.transparentTarget)mesh.onBeforeRender=(renderer,scene)=>{
      mesh.material.transparentTarget.value=!scene.background?.isColor&&renderer.getClearAlpha()<1
    }
    if(material===classic){
      mesh.customDepthMaterial=fadeShadow(new T.MeshDepthMaterial(),eye,band,wind)
      mesh.customDistanceMaterial=fadeShadow(new T.MeshDistanceMaterial(),eye,band,wind)
    }
    mesh.frustumCulled=false;mesh.visible=false;mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    return {upTo,mesh}
  })
  // One quad carries the first frame and one shares the other two.
  // Complementary masks cover the triangle of directions without sorting.
  function face(row,i){
    const dx=eye.x-row.root.x,dz=eye.z-row.root.z,h=row.half*row.tall
    const d=Math.hypot(dx,dz),above=eye.y-row.root.y
    const dy=d?Math.max(0,above-h):(above-h||-h)
    const x=d?dz/d:1,z=d?-dx/d:0,r=Math.hypot(d,dy)
    const side=x*row.sin+z*row.cos,front=x*row.cos-z*row.sin
    const weights=row.weights,g=levels[2].mesh.geometry.attributes
    selectViews(-side*d,Math.abs(dy),front*d,weights)
    const ox=(row.tree%width)*tile,oy=Math.floor(row.tree/width)*tile
    for(let j=0;j<8;j++){
      const k=i*8+j,right=j%4>=2,upper=j%2,view=j>>2
      const w=right?row.half:-row.half,v=upper?h:-h
      const a=weights[view],b=weights[2],f=views[a],other=views[b]
      g.position.setXYZ(k,row.root.x+x*w+z*dy/r*v,row.root.y+h+d/r*v,row.root.z+z*w-x*dy/r*v)
      const u=ox+(right?252:4),t=oy+(upper?252:4)
      g.uv.setXY(k,(u+a%4*256)/stride,(t+(a>>2)*256)/stride)
      g.loose.setX(k,-1-view*2-(1-weights[3]))
      const scale=255/stride
      g.detail.setXYZW(k,(u+b%4*256)/stride,(t+(b>>2)*256)/stride,
        (front*f.x+side*f.z)*f.r*scale,(d*f.h-dy*(front*f.z-side*f.x)*f.r)/r*scale)
      g.rind.setXYZ(k,view?weights[5]/(weights[4]+weights[5]||1):0,(front*other.x+side*other.z)*other.r*scale,
        (d*other.h-dy*(front*other.z-side*other.x)*other.r)/r*scale)
      g.normal.setXYZ(k,w,v,h)
      if(row.nearby.length)illuminate(row,g,k,row.far,j)
    }
    if(row.nearby.length)g.color.needsUpdate=true
    g.position.needsUpdate=g.uv.needsUpdate=g.normal.needsUpdate=g.loose.needsUpdate=true
    g.rind.needsUpdate=g.detail.needsUpdate=true
  }
  const inverse=new T.Matrix4(),localWind=new T.Vector3()
  const previousEye=new T.Vector3(Infinity,Infinity,Infinity)
  const triangles=shapes.map(level=>level.map(g=>g.index.count/3))
  return {group,triangles,
    update(camera,seconds=0,air){
      if(!Number.isFinite(seconds)||!Number.isFinite(air?.x??1)||!Number.isFinite(air?.z??.4))throw new RangeError('Invalid wind or time')
      group.updateWorldMatrix(true,false)
      inverse.copy(group.matrixWorld).invert()
      localWind.set(air?.x??1,0,air?.z??.4).applyMatrix4(inverse)
      const e=inverse.elements
      wind.set(localWind.x-e[12],localWind.y-e[13],localWind.z-e[14],seconds)
      camera.updateWorldMatrix(true,false);eye.setFromMatrixPosition(camera.matrixWorld);eye.applyMatrix4(inverse)
      if(previousEye.equals(eye))return 0
      previousEye.copy(eye)
      let changed=0
      for(let i=0;i<rows.length;i++){
        const row=rows[i],d=row.root.distanceTo(eye)/row.scale,first=row.first,end=row.end
        overlap(row,levels,d<=reach[0]?0:d<=reach[1]?1:2,d)
        if(row.end===2)face(row,i)
        if(first!==row.first||end!==row.end)changed++
      }
      if(changed)for(let l=0;l<3;l++){
        const mesh=levels[l].mesh,g=mesh.geometry
        let n=0
        for(let i=0;i<rows.length;i++){
          const row=rows[i]
          if(row.first>l||row.end<l)continue
          g.index.array.set(row.runs[l],n);n+=row.runs[l].length
        }
        g.index.needsUpdate=true;g.setDrawRange(0,n);mesh.visible=n>0
      }
      return changed
    },
    dispose(){
      group.removeFromParent()
      for(const {mesh} of levels){
        mesh.geometry.dispose();mesh.material.dispose()
        mesh.customDepthMaterial?.dispose();mesh.customDistanceMaterial?.dispose()
      }
      map.userData.baked.dispose();far.userData.baked.dispose()
      map.dispose();far.dispose()
    }}
}
