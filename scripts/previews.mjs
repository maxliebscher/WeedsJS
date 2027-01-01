// Run on the GPU host. One page at a time, no external image utilities.
import {writeFile,rename} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import config from '../lab/vite.config.js'
import {previews,slots} from '../lab/bar.js'

const path=name=>fileURLToPath(new URL('../'+name,import.meta.url))
const server=await createServer({...config,configFile:false,root:path('lab'),
  cacheDir:path('test-results/.vite-previews'),server:{...config.server,host:'127.0.0.1',port:0}})
let browser
try{
  await server.listen()
  const base=`http://127.0.0.1:${server.httpServer.address().port}/`
  browser=await chromium.launch({headless:false})
  const context=await browser.newContext({viewport:{width:1120,height:788},deviceScaleFactor:1})
  const shots=[]
  for(const [key,tiles] of Object.entries(previews)){
    const page=await context.newPage()
    page.setDefaultTimeout(120000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`)})
    await page.goto(base+key+'.html#manual',{waitUntil:'domcontentloaded'})
    const choices=page.locator('#tour .tour-choice')
    await choices.first().waitFor()
    if(await choices.count()!==tiles.length)throw Error('Check preview order for '+key)
    for(let i=0;i<tiles.length;i++){
      const choice=choices.nth(i)
      console.log(key,await choice.getAttribute('aria-label'))
      if(await choice.getAttribute('aria-pressed')!=='true'){
        await page.evaluate(()=>performance.clearMarks('tour:first-frame'))
        await choice.evaluate(el=>el.click())
      }
      await page.waitForFunction(key=>performance.getEntriesByName('tour:first-frame').length>0&&
        (key!=='broadleaves'||document.body.dataset.ready==='1'),key)
      await page.waitForFunction(i=>document.querySelectorAll('.tour-choice')[i].getAttribute('aria-pressed')==='true',i)
      // Let temporal clouds and shadows settle. Capture the composited sky
      // as well as the canvas, but never capture the navigation rail.
      await page.evaluate(async()=>{for(let n=0;n<12;n++)await new Promise(requestAnimationFrame)})
      const height=await page.evaluate(()=>document.body.clientHeight)
      const shot=await page.screenshot({clip:{x:0,y:0,width:1120,height}})
      if(errors.length)throw Error(key+': '+errors.join('\n'))
      shots.push(await page.evaluate(async png=>{
        const image=new Image(),tile=document.createElement('canvas')
        image.src='data:image/png;base64,'+png
        await image.decode()
        tile.width=160;tile.height=100
        const ctx=tile.getContext('2d')
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(image,0,0,160,100)
        return tile.toDataURL()
      },shot.toString('base64')))
    }
    await page.close()
  }
  if(shots.length!==slots.length)throw Error('Incomplete sprite')
  const sheet=await context.newPage()
  const data=await sheet.evaluate(async images=>{
    const canvas=document.createElement('canvas')
    canvas.width=800;canvas.height=100*Math.ceil(images.length/5)
    const ctx=canvas.getContext('2d')
    for(const [i,png] of images.entries()){
      const image=new Image()
      image.src=png
      await image.decode()
      ctx.drawImage(image,160*(i%5),100*Math.floor(i/5),160,100)
    }
    return canvas.toDataURL('image/webp',.91)
  },shots)
  if(!data.startsWith('data:image/webp;base64,'))throw Error('WebP encoder unavailable')
  const file=path('lab/previews.webp')
  await writeFile(file+'.tmp',Buffer.from(data.split(',')[1],'base64'))
  await rename(file+'.tmp',file)
}finally{
  await browser?.close()
  await server.close()
}
