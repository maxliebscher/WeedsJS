// node scripts/bake-deer.mjs <folder of animaJS>
// One red deer stag of animaJS and one stride of his walk for lab/walk.html.
// The page then needs neither the library nor its nine megabytes of deer.
import {readFileSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {pack} from '../lab/packed.js'

const root=pathToFileURL(resolve(process.argv[2]??'../animaJS')+'/')
globalThis.self=globalThis
const {GLTFLoader}=await import(new URL('node_modules/three/examples/jsm/loaders/GLTFLoader.js',root))
const {Matrix4}=await import(new URL('node_modules/three/build/three.module.js',root))
const {animalLibrary,makeAnimalMotion,makeSurface}=await import(new URL('src/index.js',root))
const file=readFileSync(new URL('assets/animals-deer.glb',root))
const gltf=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'')
const model=animalLibrary(gltf).get('red-deer'),{position,normal,color,skinIndex,skinWeight}=model.parts[0].geo.attributes
const index=model.parts[0].geo.index,{skin:joints,stride,period}=model.anchors,frames=32

const whole=(a,f)=>Int16Array.from(a.array,x=>Math.round(x*f)),bytes=(a,f)=>Uint8Array.from(a.array,x=>Math.round(x*f))
const speed=stride/period,walk=makeAnimalMotion({model,ground:makeSurface(),activity:'walk',path:(t,out)=>out.set(speed*t,0)})
const poses=new Float32Array(frames*joints*12),place=new Matrix4(),m=new Matrix4()
for(let f=0;f<frames;f++){
  const t=(4+f/frames)*period,p=walk({seconds:t})
  place.makeBasis(p.forward,p.up,p.across).setPosition(p.position.x-speed*t,p.position.y,p.position.z)
  p.skin.forEach((s,j)=>{
    const e=m.multiplyMatrices(place,s).elements
    for(let c=0;c<4;c++)for(let r=0;r<3;r++)poses[12*(f*joints+j)+3*c+r]=e[4*c+r]
  })
}
const result=[['deer',{joints,frames,stride,
  position:Uint16Array.from(position.array,x=>Math.round((x+2)*16000)),normal:new Uint8Array(whole(normal,127).map(x=>x+128)),
  color:Uint8Array.from({length:position.count*4},(_,i)=>i%4===3?255:Math.round(255*color.getComponent(i>>2,i%4))),bone:Uint8Array.from(skinIndex.array),weight:bytes(skinWeight,255),
  index:Uint16Array.from(index.array),poses}]]
const out=gzipSync(pack(result),{level:9})
writeFileSync(new URL('../lab/deer.bin',import.meta.url),out)
console.log('deer.bin',out.length,'bytes',position.count,'vertices',index.count/3,'triangles')
