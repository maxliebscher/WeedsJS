// node --max-old-space-size=2500 scripts/bake-ridge.mjs
// A handful of level views from our whole-tree renderer. Keep sky visibility,
// side lighting, bare wood and coverage so the lab can relight them.
import {writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {jobs} from '../src/canopy/prepare.js'
import {farTile,farSize,farBasis,farView,treePictures} from '../src/canopy/impostor.js'
import {cells} from '../src/canopy/volume.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {mantle,stand} from '../lab/stands.js'
import {pack} from '../lab/packed.js'

const models=[['oak',0],['oak',1],['beech',2],['beech',0,mantle],
  ['beech',0,stand[0]],['beech',1,stand[1]],['lime',0],['hornbeam',1]]
const columns=[0,2,4,6],tile=farTile,views=[],pixels=new Uint8Array(tile*tile*4*columns.length*models.length)
const clamp=x=>Math.max(0,Math.min(1,x))
let previous,sheet
for(const [kind,index,habit] of models){
  const seed=seedsOf[kind][index]
  if(previous!==kind){sheet=jobs.pictures({kind}).sheet;previous=kind}
  const tree=jobs.tree({kind,options:{seed,habit}},()=>{})
  const {low,size,data}=tree.volume
  const {radius,centre,cover,normal}=treePictures(tree,sheet,{rows:[0,1]})
  const bare=treePictures(tree,sheet,{rows:[0,1],woodOnly:true}).cover
  for(const column of columns){
    const D=farView(column,0),[R]=farBasis(D),start=views.length*tile*tile
    const right=centre[0]*R[0]+centre[2]*R[2]
    let x0=tile,y0=tile,x1=0,y1=0
    for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
      const i=((y*farSize+column*tile+x)*4),j=(start+y*tile+x)*4,a=cover[i+3]
      if(a||bare[i+3]){
        x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
      }
      pixels[j+2]=bare[i+3]
      if(!a)continue
      const u=((x+.5)/tile*2-1)*radius,v=((y+.5)/tile*2-1)*radius,d=(cover[i+1]/a*2-1)*radius
      const cell=k=>Math.min(cells-1,Math.max(0,Math.floor((centre[k]+R[k]*u+D[k]*d+(k===1?v:0)-low[k])*cells/size)))
      const sky=data[2*(cell(0)+cells*(cell(1)+cells*cell(2)))+1]/255
      const side=((normal[i]-127.5)*R[0]+(normal[i+2]-127.5)*R[2])*2/a
      const height=clamp(.5+v/tree.height)
      const exposure=(.12+.55*sky+.33*height)*(1-.66*cover[i]/a)
      pixels[j]=Math.round(a*clamp(exposure))
      pixels[j+1]=Math.round(a*clamp(.5+.32*side+.24*u/radius))
      pixels[j+3]=a
    }
    // Trim empty margins, especially beside the pole-like forest beeches.
    x0=Math.max(0,x0-2);x1=Math.min(tile,x1+3);y0=Math.max(0,y0-2);y1=Math.min(tile,y1+3)
    const cut=[x0,y0,x1-x0,y1-y0].map(k=>k/tile)
    views.push({kind,seed,stand:stand.includes(habit),low:habit===mantle,radius,right,up:centre[1],cut})
  }
  console.log(kind,seed,tree.count,'shoots')
}
const bytes=gzipSync(pack([['ridge',{views,tile,pixels}]]),{level:9})
writeFileSync(new URL('../lab/ridge.bin',import.meta.url),bytes)
console.log(views.length,'views',bytes.length,'bytes')
