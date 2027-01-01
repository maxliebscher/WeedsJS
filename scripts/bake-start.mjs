// node --max-old-space-size=2500 scripts/bake-start.mjs
// Keep the full coarse oak for the handover. The ten seeds in the wood
// share one chart and only need the two stem meshes and their live shoots.
import {writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {jobs,treeName} from '../src/canopy/prepare.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {heightAt} from '../src/canopy/tree.js'
import {cells} from '../src/canopy/volume.js'
import {shootCentre} from '../src/canopy/shoots.js'
import {places} from '../lab/stands.js'
import {pack} from '../lab/packed.js'

function chart(kind){
  const {pictures:{cover,normal,width,height,frames,skew,reach}}=jobs.preview({kind})
  // Coverage and bare twig masks, one light sample and the leaf number.
  for(let i=0;i<cover.length;i+=4){
    cover[i]=normal[i+3];cover[i+1]=normal[i+1]
  }
  return {cover,width,height,frames,skew,reach}
}
function sky({packets,count,volume:{low,size,data}}){
  const out=new Uint8Array(count),p=[]
  const cell=k=>Math.min(cells-1,Math.max(0,Math.floor((p[k]-low[k])*cells/size)))
  for(let i=0;i<count;i++){
    shootCentre(packets,12*i,p,0)
    out[i]=data[2*(cell(0)+cells*(cell(1)+cells*cell(2)))+1]
  }
  return out
}
function stem({position,normal,index,graft}){
  let n=index.length,vertices=0
  while(n&&graft[index[n-1]*3+2]<-.5)n-=3
  for(let i=0;i<n;i++)vertices=Math.max(vertices,index[i]+1)
  if(vertices>65535)throw new RangeError('16-bit stem index')
  return {position:position.slice(0,vertices*3),normal:normal.slice(0,vertices*3),index:Uint16Array.from(index.subarray(0,n))}
}
function save(file,results,compact=false){
  const bytes=gzipSync(pack(results,compact),{level:9})
  writeFileSync(new URL('../lab/'+file,import.meta.url),bytes)
  console.log(file,bytes.length,'bytes')
}

const seed=seedsOf.oak[0],oak=jobs.tree({kind:'oak',options:{seed,height:18,age:1}},()=>{})
save('start.bin',[[treeName('tree','oak',seed),oak],['sky',sky(oak)],['chart',chart('oak')]])

const models=new Map()
for(const {kind,seed,age,habit} of places({scene:'wood',kind:'beech'})){
  const key=treeName('tree',kind,seed,18,habit,age)
  if(models.has(key))continue
  const t=jobs.tree({kind,options:{seed,height:heightAt(age),age,habit}},()=>{})
  const {count,height,size,diameter,packets,shoots,volume,wood}=t
  models.set(key,{kind,seed,height,size,diameter,count,packets:packets.slice(0,12*count),sky:sky(t),
    shoots:{area:shoots.area},volume:{low:volume.low,size:volume.size,peak:volume.peak},
    wood:[null,null,stem(wood[2]),stem(wood[3])]})
}
save('wood.bin',[...models,['chart',chart('beech')]],true)
