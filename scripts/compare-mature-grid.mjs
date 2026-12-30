// Count changed pixels in each 64 x 64 view, independent of PNG encoding.
import {createRequire} from 'node:module'
import {readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
const {PNG}=createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
const [before,after]=process.argv.slice(2)
console.log('species,season,age,height_m,renderer,level,changed_pixels,max_channel_delta,mean_abs_channel_delta')
for(const name of readdirSync(after).filter(n=>n.endsWith('.png')).sort()){
  const [kind,season]=name.slice(0,-4).split('-')
  const [a,b]=[before,after].map(dir=>PNG.sync.read(readFileSync(join(dir,name))))
  if([a,b].some(p=>p.width!==384||p.height!==512))throw Error(name)
  for(const [row,age] of [1,5,20,70,1,1,5,20].entries()){
    const height=[,,,,.05,.5,1.5,2][row]??18*Math.sqrt(age/70)
    for(let i=0;i<6;i++){
      const start=(row*64*a.width+i*64)*4
      const missing=a.data[start]===255&&a.data[start+1]===0&&a.data[start+2]===255
      let count=0,max=0,sum=0,visible=false
      for(let y=0;y<64;y++)for(let x=0;x<64;x++){
        const k=start+(y*a.width+x)*4
        let peak=0
        for(let c=k;c<k+3;c++){
          const delta=Math.abs(a.data[c]-b.data[c])
          sum+=delta
          peak=Math.max(peak,delta)
          if(b.data[c]!==b.data[start+c-k])visible=true
        }
        if(peak)count++
        max=Math.max(max,peak)
      }
      if(!visible)throw Error('Empty view '+[name,row,i])
      console.log([kind,season,age,height.toFixed(4),i<3?'WebGL2':'WebGPU',['near','middle','far'][i%3],
        ...(missing?['NA','NA','NA']:[count,max,(sum/(64*64*3)).toFixed(4)])].join(','))
    }
  }
}
