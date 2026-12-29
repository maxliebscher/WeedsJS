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

// Shadow cameras need the *viewer's* distance bands. Otherwise a fading
// crown keeps casting its full shadow until its draw range becomes empty.
function fadeShadow(material,eye,band){
  material.onBeforeCompile=shader=>{
    shader.uniforms.observer={value:eye}
    shader.uniforms.limits={value:band}
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute vec4 base;
      uniform vec3 observer;
      varying float rangeAt;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      rangeAt=distance(base.xyz,observer)/base.w;`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform vec2 limits;
      varying float rangeAt;
      ${hashGLSL}`)
    .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
      ${rangeGLSL}`)
  }
  return material
}

function classic(map,wind,eye,band){
  const m=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:1,alphaTest:.24,alphaToCoverage:!!map.userData.bare})
  if(m.alphaToCoverage){
    // Coverage selects colour samples. Preserve the target's opaque
    // alpha instead of unpremultiplying the resolved colour twice.
    m.blending=T.CustomBlending
    m.blendSrc=T.OneFactor
    m.blendDst=T.ZeroFactor
    m.blendSrcAlpha=T.OneFactor
    m.blendDstAlpha=T.OneMinusSrcAlphaFactor
  }
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{baked:{value:map.userData.baked},gust:{value:wind},observer:{value:eye},limits:{value:band}})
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
      vTwig=step(rind.w,0.);vSky=abs(rind.w);layer=loose;
      vDetail=detail;vOffset=rind.yz;
      vStem=vec4((position-base.xyz)/base.w,rind.x);
      rangeAt=distance(base.xyz,observer)/base.w;
      if(rind.x>.5&&loose==0.)transformed+=normal*detail.x*base.w*(1.-smoothstep(6.,8.,distance(observer,position)));
      float h=max(0.,position.y-base.y), t=gust.w, phase=dot(base.xz,vec2(.17,.23));
      float bend=h*h*.0012*sin(.9*t+phase)+.006*h*sin(t*2.+position.x*.7+phase);
      transformed.xz+=gust.xz*(bend+.035*max(loose,0.)*sin(7.*t+position.z*5.));`)
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      varying float vSky;
      varying float vTwig;
      uniform sampler2D baked;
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
        vec2 grid=vec2(textureSize(map,0))/256.;
        if(all(equal(floor(coord*grid),floor(target*grid))))coord=target;
        field=textureGrad(baked,coord,ddx,ddy);
        diffuseColor*=textureGrad(map,coord,ddx,ddy);
      }else{
        if(vStem.w>.5){
          float stride=float(textureSize(map,0).x);
          float strength=(1.-smoothstep(2.,7.,rangeAt))*(vStem.w>5.5?.24:1.);
          vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.);
          vec3 eyeDir=normalize(vViewPosition);
          vec2 ray=vec2(dot(eyeDir,cross(vNormal,up)),dot(eyeDir,up));
          // Bound parallax inside the guard texels at grazing angles.
          coord+=ray*(texture2D(baked,coord).b-.502)*strength*vec2(9.,3.)/stride;
          field=texture2D(baked,coord);
          float origin=floor(vDetail.w+.5);
          vec2 tile=vec2(mod(origin,stride),floor(origin/stride));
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
        diffuseColor*=texture2D(map,coord);
        if(layer>0.&&rangeAt<7.){
          vec4 blade=texture2D(baked,coord);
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
        float coverage=diffuseColor.a;
        if(coverage<.085)discard;
        diffuseColor.a=clamp(coverage*1.35,.24,1.);
      }else{
        float alphaNoise=sampleAt(floor(coord*8192.));
        if(diffuseColor.a<=(layer>0.?.025:.12)+.76*alphaNoise)discard;
        diffuseColor.a=1.;
      }
      if(layer<0.){
        // A flat elevation cannot shadow its interior like a volume.
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          diffuseColor.rgb*=vec3(.69,.75,.75);
        #endif
        float noise=sampleAt(gl_FragCoord.yx+73.);
        if(layer < -2.5 ? noise>=-3.-layer : noise< -1.-layer)discard;
      }
${rangeGLSL}
      if(!gl_FrontFacing&&layer!=0.) diffuseColor.rgb*=vec3(1.08,1.1,1.16);`)
    .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
      if(layer!=0.)normal*=faceDirection;
      if(layer<0.){
        vec2 slope=(field.rg-.502)*2.;
        normal=normalize(vec3(slope,sqrt(max(.05,1.-dot(slope,slope)))));
      }else if(vStem.w>.5){
        vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.);
        vec3 tangent=cross(normal,up);
        normal=normalize(normal+2.1*((field.r-.502)*tangent+(field.g-.502)*up));
      }`)
    .replace('#include <aomap_fragment>',`#include <aomap_fragment>
      reflectedLight.indirectDiffuse*=vSky;`)
    .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
      if(layer==0.){material.specularColor=material.specularColorBlended=vec3(0.);material.specularF90=0.;}`)
    .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,',`
      reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*min(1.,abs(layer)*4.)*.15*pow(saturate(-dot(geometryViewDir,directLight.direction)),4.);
      RE_Direct( directLight,`))
  }
  return m
}

// Static placements share one index buffer per range, across all species.
// Only the visible index runs are recopied when a tree crosses a boundary.
export function createMatureGrove(trees,places,{reach=[32,110],material=classic}={}){
  if(!trees.length||!places.length||reach.length!==2||!(reach[0]>0&&reach[1]>reach[0]))throw new RangeError('Expected trees, placements and two rising distances')
  const width=Math.ceil(Math.sqrt(trees.length)),stride=width*tile
  const pixels=new Uint8Array(stride*stride*4)
  const maps={far:new Uint8Array(pixels.length),depth:new Uint8Array(pixels.length),relief:new Uint8Array(pixels.length)}
  const shapes=trees.map((tree,i)=>matureLevels(tree,pixels,stride,i%width*tile,Math.floor(i/width)*tile,maps))
  function texture(data,coverage){
    const map=new T.DataTexture(data,stride,stride)
    map.anisotropy=coverage?4:1
    if(coverage)map.mipmaps=coverageMips(data,stride)
    map.generateMipmaps=!coverage
    map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true
    return map
  }
  const map=texture(pixels,true),far=texture(maps.far,true)
  far.userData.bare=map.userData.bare=trees.some(tree=>!tree.leafCount)
  map.userData.baked=texture(maps.relief,false)
  far.userData.baked=texture(maps.depth,true)
  const wind=new T.Vector4(),eye=new T.Vector3(),group=new T.Group()
  const rows=places.map(({at,tree=0,turn=0,scale=1,tall=1,tone=1})=>{
    if(!shapes[tree]||!(scale>0&&tall>0))throw new RangeError('Invalid grove placement')
    const matrix=new T.Matrix4().makeRotationY(turn).scale(new T.Vector3(scale,scale*tall,scale)).setPosition(...at)
    return {weights:new Float64Array(6),tall,root:new T.Vector3(...at),tree,matrix,scale,tone,first:-1,end:-1,runs:[],
      sin:Math.sin(turn),cos:Math.cos(turn),half:trees[tree].height*.62*scale}
  })
  crownVolumes(rows,trees)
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
      const transmission=frames.get(trees[row.tree]).woodForm.optics?.[1]??[.04,.08,.01]
      const red=.14*(1-transmission[0]/transmission[1]),blue=.54*(1-transmission[2]/transmission[1])
      for(let j=start;j<start+part.attributes.position.count;j++){
        a.base.setXYZW(j,row.root.x,row.root.y,row.root.z,row.scale)
        const cover=neighbourSky(row.nearby,a.position.getX(j),a.position.getY(j),a.position.getZ(j))
        const signed=a.rind.getW(j),sky=Math.abs(signed)*cover,shade=1-sky
        // Direct light can still enter a gap. Attenuate the ambient
        // component more strongly and remove blue from filtered light.
        const sun=(.54+.46*sky)*row.tone
        a.rind.setW(j,Math.sign(signed)*(.035+.965*sky**1.55)/(.54+.46*sky))
        a.color.array[3*j]*=sun*(1-red*shade)
        a.color.array[3*j+1]*=sun
        a.color.array[3*j+2]*=sun*(1-blue*shade)
      }
      row.runs.push(Uint32Array.from(shape.index.array,i=>i+start))
      start+=part.attributes.position.count
    }
    g.setIndex(new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage))
    const band=new T.Vector2(l?reach[l-1]:-1,Number.isFinite(upTo)?upTo:1e10)
    const mesh=new T.Mesh(g,material(l===2?far:map,wind,eye,band))
    if(material===classic){
      mesh.customDepthMaterial=fadeShadow(new T.MeshDepthMaterial(),eye,band)
      mesh.customDistanceMaterial=fadeShadow(new T.MeshDistanceMaterial(),eye,band)
    }
    mesh.frustumCulled=false;mesh.visible=false;mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    return {upTo,mesh}
  })
  // One quad carries the first frame and one shares the other two.
  // Complementary masks cover the triangle of directions without sorting.
  function face(row,i){
    const dx=eye.x-row.root.x,dz=eye.z-row.root.z,h=row.half*row.tall
    const dy=Math.max(0,eye.y-row.root.y-h),d=Math.hypot(dx,dz)
    const x=d?dz/d:1,z=d?-dx/d:0,r=Math.hypot(d,dy)||1
    const side=x*row.sin+z*row.cos,front=x*row.cos-z*row.sin
    const weights=row.weights,g=levels[2].mesh.geometry.attributes
    selectViews(-side*d,dy,front*d,weights)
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
      g.normal.setXYZ(k,-z*d/r,dy/r,x*d/r)
    }
    g.position.needsUpdate=g.uv.needsUpdate=g.normal.needsUpdate=g.loose.needsUpdate=true
    g.rind.needsUpdate=g.detail.needsUpdate=true
  }
  const previousEye=new T.Vector3(Infinity,Infinity,Infinity)
  const triangles=shapes.map(level=>level.map(g=>g.index.count/3))
  return {group,triangles,
    update(camera,seconds=0,air){
      wind.set(air?.x??1,0,air?.z??.4,seconds)
      camera.updateWorldMatrix(true,false);eye.setFromMatrixPosition(camera.matrixWorld);group.worldToLocal(eye)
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
