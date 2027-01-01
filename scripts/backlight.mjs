// CPU reference. Columns: front, side, back. Rows: one leaf, a tuft.
// node --max-old-space-size=2500 scripts/backlight.mjs
import {mkdirSync,writeFileSync} from 'node:fs'
import {crc32,deflateSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {leafTransmittance} from '../src/leaf-optics.js'
import {random} from '../src/seed.js'

const sat=x=>Math.max(0,Math.min(1,x))
const smooth=x=>sat(x)**2*(3-2*sat(x))

// Unit directions point towards the viewer and light. The input beam
// already includes visibility, just like a renderer's direct light.
export function projectedTransmission(nl,nv,vl,vein){
  const back=sat(nv<0?nl:-nl),forward=sat(-vl)**4
  return back*(.38+.62*forward)*(1-.82*sat(vein))/Math.PI
}
export function transmitted(nl,nv,vl,albedo,pass,vein,beam){
  const projected=projectedTransmission(nl,nv,vl,vein)
  const fit=Math.min(1,...pass.map((t,i)=>sat(1-albedo[i])/Math.max(1e-4,t)))
  return pass.map((t,i)=>Math.max(0,t)*fit*projected*beam[i])
}

function png(width,height,bytes){
  const uint=v=>{const b=Buffer.alloc(4);b.writeUInt32BE(v);return b}
  const chunk=(type,data)=>{
    const part=Buffer.concat([Buffer.from(type),data])
    return Buffer.concat([uint(data.length),part,uint(crc32(part))])
  }
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR',Buffer.concat([uint(width),uint(height),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))])
}

function broadleaf(x,y){
  const t=(y-.14)/.79
  if(t>1||y<.045)return
  const axis=.14*Math.sin(t*2.7)-.09+.18*t
  const edge=Math.abs(x-axis)
  if(t<=0||edge<.009*(1-t))return edge<.018*(1-t)?[.18,.06,.98,1,.75]:null
  const w=.535*Math.pow(Math.sin(Math.PI*t),.73)*(1.36-.78*t)*(1+.018*Math.sin(140*t+.6*Math.sign(x-axis)))
  const u=(x-axis)/w,a=Math.abs(u)
  if(a>=1)return
  const rib=1-smooth((edge-.004)/(.016*(1-t)+.003))
  const line=t*10-edge*(3.25+1.6*t)-.55*edge*edge+(u>0?.42:0)
  const d=Math.abs(line-Math.round(line))
  const vein=Math.max(rib,(1-smooth((d-.014)/.041))*(1-a*.74)*.86)
  const ripple=Math.cos(line*2*Math.PI)
  const nx=.43*u+.12*Math.sign(u)+.045*ripple,ny=.18*Math.sin(t*6)+.06*ripple
  const k=1/Math.hypot(nx,ny,1)
  const shade=.91+.06*Math.sin(7*t+3*u)+.038*ripple+.055*Math.sin(x*531+Math.sin(275*y)*6)
  return [nx*k,ny*k,k,vein,shade]
}

const rng=random(7831)
const blades=Array.from({length:42},(_,i)=>{
  const lean=(rng()-.5)*1.51,h=.56+.38*rng()-.22*Math.abs(lean)
  const x0=(rng()-.5)*.49,bend=(rng()-.5)*.22
  const z=(i/42-.5)*.54,base=.07-.09*z+.27*x0*x0
  return {z,base,h,w:.014+.026*rng(),lean,roll:(rng()-.5)*2.65,
    x:t=>x0+lean*t*t+bend*t*(1-t),shade:.64+.41*rng()}
})
function tuft(x,y,L){
  for(let i=blades.length-1;i>=0;i--){
    const b=blades[i],t=(y-b.base)/b.h
    if(t<0||t>=1)continue
    const u=(x-b.x(t))/(b.w*(1-t*t))
    if(Math.abs(u)>1)continue
    // Intersect the other ribbons at their depths along the light ray.
    let shadow=1
    for(let j=0;j<blades.length&&Math.abs(L[2])>.01;j++){
      const c=blades[j],r=(c.z-b.z)/L[2],v=(y+r*L[1]-c.base)/c.h
      if(r>0&&v>0&&v<1&&Math.abs(x+r*L[0]-c.x(v))<c.w*(1-v*v)){shadow=0;break}
    }
    const nx=b.roll+u*.36,ny=-nx*b.lean*t+.18*t,k=1/Math.hypot(nx,ny,1)
    return [nx*k,ny*k,k,.58*(1-smooth(Math.abs(u)*5)),b.shade*(.38+.62*t),shadow,t]
  }
}

const size=320,width=size*3,height=2*size
function render(on){
  const data=Buffer.alloc((3*width+1)*height),suns=[[0,.22,.9755],[.9755,.22,0],[0,.22,-.9755]]
  const passes=['broad','grass'].map(name=>leafTransmittance(name,Number(on)))
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const row=Math.floor(j/size),L=suns[Math.floor(i/size)]
    const rgb=[0,0,0]
    for(const dx of [.25,.75])for(const dy of [.25,.75]){
      const x=2*((i%size+dx)/size-.5),y=1-(j%size+dy)/size
      const surface=row?tuft(x,y,L):broadleaf(x,y)
      if(!surface){
        const contact=row?1-.69*Math.exp(-10*x*x-603*(y-.06)**2):1
        const sky=(.04+.082*y)*contact
        rgb[0]+=sky*.87;rgb[1]+=sky;rgb[2]+=sky*1.08
        continue
      }
      const [nx,ny,nz,vein,shade,shadow=1,t=1]=surface
      const nl=nx*L[0]+ny*L[1]+nz*L[2]
      const R=[.062,.156,.036].map(c=>c*shade*(1+.38*vein))
      const T=passes[row].map(c=>c*shade*(.18+.82*t))
      const beam=[8,7.36,5.83].map(c=>c*shadow)
      const glow=transmitted(nl,nz,L[2],R,T,vein,beam)
      for(let k=0;k<3;k++)rgb[k]+=R[k]*(.32+sat(nl)*beam[k]/Math.PI)+glow[k]
    }
    const offset=j*(width*3+1)+1+3*i
    for(let k=0;k<3;k++)data[offset+k]=Math.round(255*sat(1.055*(rgb[k]/4)**(1/2.4)-.055))
  }
  return png(width,height,data)
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  mkdirSync('test-results',{recursive:true})
  for(const on of [false,true])writeFileSync('test-results/backlight-'+(on?'after':'before')+'.png',render(on))
}
