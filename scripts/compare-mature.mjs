// Measure the files readers actually download, including compression.
// Usage: CHROMIUM=/path/to/chromium node scripts/compare-mature.mjs
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'

const frames={
  sun:[460,0,680,620],back:[460,0,680,620],autumn:[460,0,680,620],winter:[460,0,680,620],
  avenue:[0,0,1600,540],below:[0,0,1600,900],individuals:[0,0,1600,490],
  mixed:[0,0,1600,490],strip:[0,0,1600,450],
  trunk:[580,80,440,740],bark1:[580,80,440,740],bark3:[700,80,200,740],
  bark10:[770,80,60,650],foot:[400,240,800,550],fork:[320,60,960,720]
}
const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{channel:'chrome'})
try{
  const page=await browser.newPage()
  for(const [name,rect] of Object.entries(frames)){
    const crown=!/^(bark|trunk|foot|fork)/.test(name)
    const pair=[]
    for(const renderer of ['cycles','rt']){
      const file=new URL('../docs/media/mature/'+renderer+'-'+name+'.webp',import.meta.url)
      const bytes=await readFile(file,'base64')
      pair.push(await page.evaluate(async ({bytes,rect,crown})=>{
        const image=new Image()
        image.src='data:image/webp;base64,'+bytes
        await image.decode()
        if(image.width!==1600||image.height!==900)throw Error('Unexpected image size')
        const [x,y,w,h]=rect,ctx=new OffscreenCanvas(w,h).getContext('2d')
        ctx.drawImage(image,-x,-y)
        const {data}=ctx.getImageData(0,0,w,h)
        const luma=new Float32Array(w*h),sum=[0,0,0]
        const linear=Float64Array.from({length:256},(_,i)=>{
          const c=i/255
          return c<=.04045?c/12.92:((c+.055)/1.055)**2.4
        })
        const mask=new Uint8Array(w*h)
        let n=0
        for(let i=0;i<luma.length;i++){
          const r=data[4*i],g=data[4*i+1],b=data[4*i+2]
          luma[i]=.2126*r+.7152*g+.0722*b
          if(crown&&(r-201)**2+(g-209)**2+(b-215)**2<=65**2)continue
          n++
          const dim=.2126*linear[r]+.7152*linear[g]+.0722*linear[b]<.1
          mask[i]=1+(dim?2:0)+(luma[i]<25.5?4:0)
          sum[0]+=r
          sum[1]+=g
          sum[2]+=b
        }
        // Exclude the silhouette and gaps by requiring at least 90%
        // local coverage. Thin winter crowns can have no interior here.
        let interior=0,dark=0,deep=0
        if(crown){
          const stride=w+1,area=new Uint32Array(stride*(h+1))
          for(let y=0;y<h;y++){
            let row=0
            for(let x=0;x<w;x++){
              row+=mask[y*w+x]&1
              area[(y+1)*stride+x+1]=row+area[y*stride+x+1]
            }
          }
          for(let y=8;y<h-8;y++)for(let x=8;x<w-8;x++){
            const start=(y-8)*stride+x-8,end=start+17*stride
            const hits=area[end+17]-area[end]-area[start+17]+area[start]
            const m=mask[y*w+x]
            if(!m||hits<.9*17**2)continue
            interior++
            if(m&2)dark++
            if(m&4)deep++
          }
        }
        // RMS luma difference at horizontal and vertical offsets.
        const contrast=[1,8,32].map(d=>{
          let energy=0,count=0
          for(let i=0;i<w*h;i++){
            if(i%w>=d){energy+=(luma[i]-luma[i-d])**2;count++}
            if(i>=w*d){energy+=(luma[i]-luma[i-w*d])**2;count++}
          }
          return Math.sqrt(energy/count)
        })
        return [...sum.map(v=>v/n),100*n/(w*h),...contrast,100*dark/interior,100*deep/interior,interior]
      },{bytes,rect,crown}))
    }
    const [a,b]=pair
    const format=v=>v.map(x=>x.toFixed(1)).join(' / ')
    const delta=b.map((v,i)=>v-a[i])
    const inside=crown&&a[9]>0&&b[9]>0
    console.log('|',name,'|',format(a.slice(0,3)),'|',format(delta.slice(0,3)),'|',
      crown?format([a[3],delta[3]]):'—','|',format(a.slice(4,7)),'|',format(delta.slice(4,7)),'|',
      inside?format([a[7],b[7]]):'—','|',inside?format([a[8],b[8]]):'—','|')
  }
}finally{
  await browser.close()
}
