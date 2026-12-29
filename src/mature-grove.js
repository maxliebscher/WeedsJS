import * as T from 'three'
import {overlap} from './grove-range.js'
import {matureLevels,tile} from './mature-distance.js'

function classic(map,wind,eye,band){
  const m=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,roughness:.64,alphaTest:.24})
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{gust:{value:wind},observer:{value:eye},limits:{value:band}})
    s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>
      attribute float loose;
      attribute vec4 base;
      uniform vec4 gust;
      uniform vec3 observer;
      varying float rangeAt;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      rangeAt=distance(base.xyz,observer)/base.w;
      float h=max(0.,position.y-base.y), t=gust.w, phase=dot(base.xz,vec2(.17,.23));
      float bend=h*h*.0012*sin(.9*t+phase)+.006*h*sin(t*2.+position.x*.7+phase);
      transformed.xz+=gust.xz*(bend+.035*loose*sin(7.*t+position.z*5.));`)
    s.fragmentShader=s.fragmentShader.replace('#include <common>',`#include <common>
      uniform vec2 limits;
      varying float rangeAt;`)
    .replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
      float cut=.88+.24*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      if(rangeAt<=limits.x*cut||rangeAt>limits.y*cut)discard;
      if(!gl_FrontFacing) diffuseColor.rgb*=vec3(1.18,1.12,1.4);`)
    .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,',`
      reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*.32*max(0.,-dot(geometryNormal,directLight.direction))*RECIPROCAL_PI;
      RE_Direct( directLight,`))
  }
  return m
}

// Static placements share one index buffer per range, across all species.
// Only the visible index runs are recopied when a tree crosses a boundary.
export function createMatureGrove(trees,places,{reach=[32,110],material=classic}={}){
  if(!trees.length||!places.length||!(reach[0]>0&&reach[1]>reach[0]))throw new RangeError('Expected trees, placements and two rising distances')
  const width=Math.ceil(Math.sqrt(trees.length)),stride=width*tile
  const pixels=new Uint8Array(stride*stride*4)
  const shapes=trees.map((tree,i)=>matureLevels(tree,pixels,stride,i%width*tile,Math.floor(i/width)*tile))
  const map=new T.DataTexture(pixels,stride,stride)
  map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true
  const wind=new T.Vector4(),eye=new T.Vector3(),group=new T.Group()
  const rows=places.map(({at,tree=0,turn=0,scale=1,tall=1,tone=1})=>{
    if(!shapes[tree]||!(scale>0&&tall>0))throw new RangeError('Invalid grove placement')
    const matrix=new T.Matrix4().makeRotationY(turn).scale(new T.Vector3(scale,scale*tall,scale)).setPosition(...at)
    return {root:new T.Vector3(...at),tree,matrix,scale,tone,first:-1,end:-1,runs:[]}
  })
  const levels=[...reach,Infinity].map((upTo,l)=>{
    const vertexCount=rows.reduce((n,r)=>n+shapes[r.tree][l].attributes.position.count,0)
    const indexCount=rows.reduce((n,r)=>n+shapes[r.tree][l].index.count,0)
    const g=new T.BufferGeometry(),indices=new Uint32Array(indexCount)
    for(const [name,n] of Object.entries({position:3,normal:3,color:3,uv:2,loose:1,base:4}))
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
  const triangles=shapes.map(level=>level.map(g=>g.index.count/3))
  return {group,triangles,
    update(camera,seconds=0,air){
      wind.set(air?.x??1,0,air?.z??.4,seconds)
      camera.updateWorldMatrix(true,false);eye.setFromMatrixPosition(camera.matrixWorld);group.worldToLocal(eye)
      let changed=0
      for(let i=0;i<rows.length;i++){
        const row=rows[i],d=row.root.distanceTo(eye)/row.scale,first=row.first,end=row.end
        overlap(row,levels,d<=reach[0]?0:d<=reach[1]?1:2,d)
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
