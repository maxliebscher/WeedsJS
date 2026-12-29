import * as T from 'three'
import {overlap} from './grove-range.js'
import {matureLevels,tile,coverageMips} from './mature-distance.js'

function classic(map,wind,eye,band){
  const m=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:.82,alphaTest:.24})
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{gust:{value:wind},observer:{value:eye},limits:{value:band}})
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
      attribute float loose;
      attribute float rind;
      varying vec4 vStem;
      varying float layer;
      attribute vec4 base;
      uniform vec4 gust;
      uniform vec3 observer;
      varying float rangeAt;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      layer=loose;
      vStem=vec4((position-base.xyz)/base.w,rind);
      rangeAt=distance(base.xyz,observer)/base.w;
      float h=max(0.,position.y-base.y), t=gust.w, phase=dot(base.xz,vec2(.17,.23));
      float bend=h*h*.0012*sin(.9*t+phase)+.006*h*sin(t*2.+position.x*.7+phase);
      transformed.xz+=gust.xz*(bend+.035*max(loose,0.)*sin(7.*t+position.z*5.));`)
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      uniform vec2 limits;
      varying vec4 vStem;
      varying float layer;
      varying float rangeAt;
      float sampleAt(vec2 xy){
        vec3 q=fract(xy.xyx*vec3(.1031,.11369,.13787));
        q+=dot(q,q.yzx+19.19);
        return fract((q.x+q.y)*q.z);
      }
      float grain(vec2 xy){
        vec2 i=floor(xy),f=fract(xy);
        f=f*f*(3.-2.*f);
        return mix(mix(sampleAt(i),sampleAt(i+vec2(1.,0.)),f.x),
                   mix(sampleAt(i+vec2(0.,1.)),sampleAt(i+1.),f.x),f.y);
      }
      float relief(vec3 p,float style){
        vec2 q=vec2(atan(p.z,p.x)*.42,p.y);
        float blot=grain(q*vec2(12.,7.)),salt=grain(q*vec2(310.,260.));
        float w=grain(q*vec2(31.,12.));
        q.x+=.035*blot+.012*w+.002*salt;
        float fibre=grain(q*vec2(125.,42.)),chip=grain(q*vec2(58.,19.));
        float crack=abs(sin(53.*q.x+3.*blot+1.6*w))*.28;
        float scar=1.-smoothstep(.012,.13,crack+.18*chip-.085);
        float grit=.17*(salt-.5)+.24*(fibre-.5)+.32*(chip-.5);
        if(style>5.5)return grit*.46-.23*smoothstep(.72,.93,grain(q*vec2(12.,140.)));
        if(style>4.5)return grit*.4-.61*smoothstep(.72,.91,grain(q*vec2(10.,106.))) -scar*.42*max(0.,1.-p.y);
        if(style>2.5){
          float plate=grain(q*(style>3.5?vec2(18.,12.):vec2(7.,6.)))+.16*chip;
          return grit*.73+.29*smoothstep(.52,.56,plate)-.32*(1.-smoothstep(.01,.055,abs(plate-.5)));
        }
        float cut=style>1.5?1.-smoothstep(.015,.10,abs(grain(q*vec2(11.,9.))-.54)):0.;
        return grit+.14*w-.6*max(scar,cut);
      }`)
    .replace('#include <alphatest_fragment>',`
      float alphaNoise=sampleAt(gl_FragCoord.xy+floor(vMapUv*512.));
      if(diffuseColor.a<=.12+.76*alphaNoise)discard;
      diffuseColor.a=1.;
      float cut=.88+.24*sampleAt(gl_FragCoord.xy);
      if(layer<0.){
        // A flat elevation cannot shadow its interior like a volume.
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          diffuseColor.rgb*=vec3(.69,.75,.75);
        #endif
        float noise=sampleAt(gl_FragCoord.yx+73.);
        if(layer < -2.5 ? noise>=-3.-layer : noise< -1.-layer)discard;
      }
      if(rangeAt<=limits.x*cut||rangeAt>limits.y*cut)discard;
      if(!gl_FrontFacing&&layer!=0.) diffuseColor.rgb*=vec3(1.08,1.1,1.16);`)
    .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
      if(layer!=0.)normal*=faceDirection;
      // Surface gradient in view space, restricted to close bark.
      float detail=0.;
      if(vStem.w>.5&&rangeAt<9.)detail=relief(vStem.xyz,vStem.w)*(1.-smoothstep(3.,9.,rangeAt));
      float height=texture2D(map,vMapUv).g+detail;
      if(vStem.w>.5)diffuseColor.rgb*=clamp(1.+detail*1.25,.25,1.52);
      vec3 tx=dFdx(-vViewPosition),ty=dFdy(-vViewPosition);
      vec3 sx=cross(ty,normal),sy=cross(normal,tx);
      float det=dot(tx,sx);
      vec3 gradient=(sx*dFdx(height)+sy*dFdy(height))*sign(det);
      if(layer==0.&&rangeAt<9.)normal=normalize(normal-gradient*(.0038*(1.-smoothstep(3.,9.,rangeAt))/max(abs(det),1.e-9)));`)
    .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,',`
      reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*min(1.,abs(layer)*4.)*(.23+.72*pow(saturate(-dot(geometryViewDir,directLight.direction)),3.))*max(0.,.58-.42*dot(geometryNormal,directLight.direction))*RECIPROCAL_PI;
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
  const shapes=trees.map((tree,i)=>matureLevels(tree,pixels,stride,i%width*tile,Math.floor(i/width)*tile))
  const map=new T.DataTexture(pixels,stride,stride)
  map.anisotropy=4
  map.mipmaps=coverageMips(pixels,stride);map.generateMipmaps=false;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true
  const wind=new T.Vector4(),eye=new T.Vector3(),group=new T.Group()
  const rows=places.map(({at,tree=0,turn=0,scale=1,tall=1,tone=1})=>{
    if(!shapes[tree]||!(scale>0&&tall>0))throw new RangeError('Invalid grove placement')
    const matrix=new T.Matrix4().makeRotationY(turn).scale(new T.Vector3(scale,scale*tall,scale)).setPosition(...at)
    return {root:new T.Vector3(...at),tree,matrix,scale,tone,first:-1,end:-1,runs:[],
      sin:Math.sin(turn),cos:Math.cos(turn),half:trees[tree].height*.62*scale}
  })
  const levels=[...reach,Infinity].map((upTo,l)=>{
    const vertexCount=rows.reduce((n,r)=>n+shapes[r.tree][l].attributes.position.count,0)
    const indexCount=rows.reduce((n,r)=>n+shapes[r.tree][l].index.count,0)
    const g=new T.BufferGeometry(),indices=new Uint32Array(indexCount)
    for(const [name,n] of Object.entries({position:3,normal:3,color:3,uv:2,loose:1,rind:1,base:4}))
      g.setAttribute(name,new T.BufferAttribute(new Float32Array(vertexCount*n),n))
    let start=0
    for(const row of rows){
      const shape=shapes[row.tree][l],a=g.attributes
      const part=shape.clone().applyMatrix4(row.matrix)
      for(const [key,attr] of Object.entries(part.attributes))a[key].array.set(attr.array,start*attr.itemSize)
      for(let j=start;j<start+part.attributes.position.count;j++){
        a.base.setXYZW(j,row.root.x,row.root.y,row.root.z,row.scale)
        for(let k=0;k<3;k++)a.color.array[3*j+k]*=row.tone
      }
      row.runs.push(Uint32Array.from(shape.index.array,i=>i+start))
      start+=part.attributes.position.count
    }
    g.setIndex(new T.BufferAttribute(indices,1).setUsage(T.DynamicDrawUsage))
    const band=new T.Vector2(l?reach[l-1]:-1,Number.isFinite(upTo)?upTo:1e10)
    const mesh=new T.Mesh(g,material(map,wind,eye,band))
    mesh.frustumCulled=false;mesh.visible=false;mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
    return {upTo,mesh}
  })
  // The two views cover the same screen pixels. Dither between them
  // with the squared direction cosines, mirroring the reverse views.
  function face(row,i){
    const dx=eye.x-row.root.x,dz=eye.z-row.root.z,d=Math.hypot(dx,dz)||1
    const x=dz/d,z=-dx/d,side=x*row.sin+z*row.cos,front=x*row.cos-z*row.sin
    const g=levels[2].mesh.geometry.attributes
    for(let j=0;j<8;j++){
      const k=i*8+j,right=j%4>=2,view=j>>2
      const w=right?row.half:-row.half,flip=view?side<0:front<0
      g.position.setX(k,row.root.x+x*w);g.position.setZ(k,row.root.z+z*w)
      const u=(row.tree%width)*tile+view*512+(right!==flip?510:2)
      g.uv.setX(k,u/stride)
      g.loose.setX(k,-1-view*2-side*side)
      g.normal.setXYZ(k,(x*w/row.half-z)*.64,.42,(z*w/row.half+x)*.64)
    }
    g.position.needsUpdate=g.uv.needsUpdate=g.normal.needsUpdate=g.loose.needsUpdate=true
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
      for(const {mesh} of levels){mesh.geometry.dispose();mesh.material.dispose()}
      map.dispose()
    }}
}
