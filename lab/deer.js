// Stag and stride are baked from animaJS, MIT License, by scripts/bake-deer.mjs.
import * as T from 'three/webgpu'
import {mx_noise_float,positionGeometry,vec3} from 'three/tsl'
import {unzip} from './packed.js'

// The middle of each sole at rest: joint, x, y, z.
const soles=[[21,.398,-.985,-.124],[25,.398,-.985,.125],[29,-.52,-.985,-.133],[33,-.52,-.985,.134]]

// The red deer stag of animaJS with one stride of his walk, see scripts/bake-deer.mjs.
// The stride runs with the way he has gone, so the hooves stay where they stand.
export async function walkingDeer(){
  const q=(await unzip(await fetch(new URL('./deer.bin',import.meta.url)))).get('deer'),{joints,frames,stride,poses}=q
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(q.position,x=>x/16000-2),3))
  g.setAttribute('normal',new T.BufferAttribute(Float32Array.from(q.normal,x=>(x-128)/127),3))
  g.setAttribute('color',new T.BufferAttribute(q.color,4,true))
  g.setAttribute('skinIndex',new T.BufferAttribute(new Uint16Array(q.bone),4))
  g.setAttribute('skinWeight',new T.BufferAttribute(Float32Array.from(q.weight,x=>x/255),4))
  g.setIndex(new T.BufferAttribute(q.index,1))
  const coat=new T.MeshStandardNodeMaterial({roughness:.86,vertexColors:false}),at=positionGeometry
  const hair=mx_noise_float(at.mul(vec3(34,90,90))).mul(.16).add(mx_noise_float(at.mul(vec3(5,7,7))).mul(.10)).add(1)
  coat.colorNode=T.TSL.attribute('color','vec4').rgb.mul(vec3(.66,.74,.84)).mul(hair)
  const mesh=new T.SkinnedMesh(g,coat),bones=Array.from({length:joints},()=>Object.assign(new T.Bone(),{matrixAutoUpdate:false}))
  mesh.add(...bones);mesh.bind(new T.Skeleton(bones,bones.map(()=>new T.Matrix4())),new T.Matrix4())
  mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false
  const point=new T.Vector3()
  return {mesh,
    /** Stand at x, z after `way` metres, heading along z. */
    walk(way,x,z,heading){
      const f=((way/stride%1)+1)%1*frames,i=Math.floor(f)%frames,k=f-Math.floor(f),a=12*joints*i,b=12*joints*((i+1)%frames)
      for(let j=0;j<joints;j++){
        const e=bones[j].matrix.elements
        for(let c=0;c<4;c++)for(let r=0;r<3;r++){const o=12*j+3*c+r;e[4*c+r]=poses[a+o]*(1-k)+poses[b+o]*k}
      }
      mesh.position.set(x,0,z);mesh.rotation.y=heading<0?Math.PI/2:-Math.PI/2;mesh.updateMatrixWorld(true)
    },
    /** Call visit(i, x, y, z) for the four hooves, with their places in the world. */
    hooves(visit){for(let i=0;i<4;i++){const [joint,x,y,z]=soles[i],p=this.at(joint,x,y,z);visit(i,p.x,p.y,p.z)}},
    /** A resting point of one joint, in the world. */
    at:(joint,x,y,z)=>point.set(x,y,z).applyMatrix4(bones[joint].matrixWorld)}
}
