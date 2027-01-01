// Run manually on the graphics machine. One page, two native backends,
// no dev server, downloads or software rasterizer.
import {createRequire} from 'node:module'
import {specimens,captures,cuts,flight,nativeView} from './mature-distance.mjs'
import {chromium} from 'playwright'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const distance=process.argv.includes('--distance')
async function pageSource(){
  if(!distance){
    await import('./build.mjs')
    return (await readFile('dist/mature.html','utf8')).replace('<body>','<body style="--rail:0px"><style>#tour{display:none}</style>')
  }
  // Bundle just the comparison viewer, once for both backends.
  const {build}=await import('vite')
  const result=await build({configFile:false,logLevel:'error',
    build:{write:false,lib:{entry:'scripts/mature-distance.mjs',formats:['es']}}})
  const {output}=Array.isArray(result)?result[0]:result
  if(output.length!==1||!output[0].isEntry)throw Error('Expected one distance comparison bundle')
  const notices=await Promise.all(['LICENSE','node_modules/three/LICENSE','NOTICE'].map(path=>readFile(path,'utf8')))
  return '<!doctype html><meta charset="utf-8"><style>body{margin:0}output{position:absolute}</style><body><output></output><script type="module">'+
    output[0].code.replaceAll('</script','<\\/script')+'</script>\n<!--\n'+notices.join('\n')+'\n-->\n'
}
// Copy native crops without interpolation. The closer flight frames
// need room on both sides. A wider gutter separates the two cuts.
async function strips(page,tree,height,seed,destination){
  const {PNG}=createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
  const rows=[]
  for(const name of ['switches','flight']){
    const frames=[],images=[]
    for(const [index,pair] of cuts.entries()){
      const width=index?400:name==='flight'?1024:960,h=index?400:nativeView.height
      const clip={width,height:h,x:(nativeView.width-width)/2,y:(nativeView.height-h)/2}
      const steps=name==='flight'?flight.map(f=>[null,f]):pair.map(band=>[band,1])
      for(const [band,factor] of steps){
        const info=await page.evaluate(args=>window.comparison.capture(...args),[band,false,index,factor])
        const frame=PNG.sync.read(await page.screenshot({clip}))
        if(frame.width!==width||frame.height!==h)throw Error('Unexpected switch image size')
        frames.push({index,band,factor,clip,...info})
        images.push(frame)
      }
    }
    const gutter=i=>i===0?0:i===images.length/2?24:4
    const width=images.reduce((w,image,i)=>w+image.width+gutter(i),0)
    const sheet=new PNG({width,height:nativeView.height})
    sheet.data.fill(0)
    let x=0
    for(const [i,image] of images.entries()){
      x+=gutter(i)
      PNG.bitblt(image,sheet,0,0,image.width,image.height,x,(sheet.height-image.height)/2)
      x+=image.width
    }
    const id=[tree,height+'m','seed'+seed,'WebGPU',name].join('-')
    await writeFile(resolve(destination,id+'.png'),PNG.sync.write(sheet,{deflateLevel:2,filterType:0}))
    rows.push({id,tree,height,seed,name,frames})
    console.log(id)
  }
  return rows
}

const html=await pageSource()
const destination=resolve('test-results',(distance?'mature-distance-':'mature-')+new Date().toISOString().replaceAll(':','-'))
const views=['leaf','root','joint','bark1','bark3','bark10','sun','back','crown60']
const heroes=['oak','beech','linden','birch']
const shots=heroes.map(kind=>[kind,'summer',views])
for(const kind of heroes)shots.push([kind,'winter',kind==='beech'?['joint','bark10','sun']:['joint']])
shots.push(['oak','summer',['crown60'],15],['linden','summer',['crown60'],15],
  ['oak','autumn',['back']],
  ['plane','summer',['sun','crown60']],['horseChestnut','spring',['sun']])
const opts={headless:false,args:['--disable-software-rasterizer']}
const browser=await (process.env.CHROMIUM?
  chromium.launch({...opts,executablePath:process.env.CHROMIUM}):
  chromium.launch({...opts,channel:'chrome'}).catch(()=>chromium.launch({...opts,channel:'msedge'})))
try{
  await mkdir(destination,{recursive:true})
  const page=await browser.newPage({viewport:distance?{width:nativeView.width,height:nativeView.height}:{width:1600,height:900},deviceScaleFactor:1})
  page.setDefaultTimeout(90000)
  const errors=[],devices=new Map(),reports=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.route('**/*',route=>new URL(route.request().url()).pathname==='/mature.html'?
    route.fulfill({contentType:'text/html',body:html}):route.abort())
  const status=page.locator('output[data-ready]')
  const index=['<!doctype html><meta charset="utf-8"><title>Mature trees</title>',
    '<style>body{background:#161b17;color:#fbfbef;font:15px system-ui;margin:1.6em}section{display:flex;gap:8px}a{min-width:0;color:inherit}img{width:100%;display:block;margin-top:5px}.strip{overflow:auto}.strip img{width:auto;max-width:none}</style>',
    distance?'<h1>Mature trees · distance</h1>':'<h1>Mature trees · 1600 × 900</h1>',distance?
      '<p>Fixed camera at 1600 × 900. The fourth view mirrors the sun. The last uses WebGL2. Scroll the native WebGPU rows for both switches at 1920 × 1080. The first uses 86° vertical to fit the crowns, the second uses 54°. All crops are 1:1.</p>':
      '<p>Seed 42 unless marked. Select an image for full size.</p>']
  async function openLab(backend,options){
    const query=new URLSearchParams({backend,...options})
    await page.goto('http://localhost/mature.html?'+query)
    await status.waitFor({state:'attached'})
    if(await status.getAttribute('data-ready')!==backend)throw Error(backend+' unavailable: '+await status.textContent())
    if(!devices.has(backend)){
      const device=await page.evaluate(async backend=>{
        if(backend==='WebGL2'){
          const gl=document.querySelector('canvas').getContext('webgl2')
          const ext=gl.getExtension('WEBGL_debug_renderer_info')
          return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
        }
        const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'})
        if(!adapter||adapter.info?.isFallbackAdapter||adapter.isFallbackAdapter)return 'software adapter'
        const info=adapter.info
        return [info?.vendor,info?.architecture,info?.description].filter(Boolean).join(' ')||'WebGPU'
      },backend)
      if(/swiftshader|llvmpipe|lavapipe|software|basic render|\bwarp\b/i.test(device))throw Error('Hardware GPU required: '+device)
      console.log(backend,device)
      devices.set(backend,device)
    }
  }
  if(distance){
    const bakes=[],native=[]
    // Change backend only once. Reuse each bake for every level and light.
    for(const backend of new Set(captures.map(([api])=>api))){
      await openLab(backend)
      for(const specimen of specimens){
        const [tree,height,seed]=specimen
        const elapsed=await page.evaluate(args=>window.comparison.load(...args),specimen)
        bakes.push({tree,backend,ms:elapsed})
        for(const [api,band,mirror=false] of captures){
          if(api!==backend)continue
          const id=[tree,height+'m','seed'+seed,backend,band,mirror?'mirrored':'sun'].join('-')
          const check=await page.evaluate(args=>window.comparison.capture(...args),[band,mirror])
          if(errors.length)throw Error(id+' '+errors.join('\n'))
          await page.screenshot({path:resolve(destination,id+'.png'),clip:{x:0,y:0,width:1600,height:900}})
          reports.push({id,tree,height,seed,backend,band,mirror,...check})
          console.log(id)
        }
        if(backend==='WebGPU'){
          native.push(...await strips(page,tree,height,seed,destination))
          if(errors.length)throw Error(tree+' '+errors.join('\n'))
        }
      }
    }
    const durationMs=Math.round(process.uptime()*1000)
    for(const [tree,height,seed] of specimens){
      index.push('<h2>'+tree+' · '+height+' m · seed '+seed+'</h2><section>')
      for(const view of reports.filter(row=>row.tree===tree)){
        const file=view.id+'.png'
        index.push('<a href="'+file+'">'+view.backend+' · '+view.band+(view.mirror?' · mirrored':'')+'<img loading="lazy" src="'+file+'"></a>')
      }
      index.push('</section>')
      const [pair,strip]=native.filter(row=>row.tree===tree)
      const first=pair.frames[0],last=pair.frames[3]
      index.push('<h3>Near and middle at '+first.cut+' m · Middle and far at '+last.cut+' m · '+last.texel.toFixed(2)+' px per far texel</h3>',
        '<div class="strip"><a href="'+pair.id+'.png"><img loading="lazy" src="'+pair.id+'.png" alt="Isolated levels"></a></div>',
        '<h3>Flight through both switches · '+flight.map(f=>Math.round(f*100)+'%').join(' / ')+'</h3>',
        '<div class="strip"><a href="'+strip.id+'.png"><img loading="lazy" src="'+strip.id+'.png" alt="Actual transitions"></a></div>')
    }
    index.push('<p>'+(reports.length+native.length)+' images in '+(durationMs/1000).toFixed(1)+' seconds</p>')
    await writeFile(resolve(destination,'index.html'),index.join('\n'))
    await writeFile(resolve(destination,'capture.json'),JSON.stringify({durationMs,devices:Object.fromEntries(devices),bakes,reports,native},null,2))
    if(reports.length!==30||native.length!==2*specimens.length||durationMs>=100000)throw Error('Check distance capture in '+destination+' ('+(reports.length+native.length)+' images, '+durationMs+' ms)')
  }else for(const [tree,season,angles,seed=42] of shots){
    const panels=[]
    for(const view of angles){
      const orbit=heroes.includes(tree)&&(view.startsWith('bark')||['leaf','root','joint','crown60'].includes(view))
      for(let side=0;side<(orbit?3:1);side++){
        const name=[tree,season,view,side?'ABC'[side]:'',seed===42?'':'seed'+seed].filter(Boolean).join('-')
        panels.push({view,side:String(side),name})
      }
    }
    for(const backend of ['WebGL2','WebGPU']){
      await openLab(backend,{tree,season,seed,view:'sun'})
      for(const {view,side,name} of panels){
        const id=name+'-'+backend
        await page.locator('[name=side]').selectOption(side,{force:true})
        await page.locator('[name=view]').selectOption(view,{force:true})
        await page.waitForFunction(([view,side])=>{
          const data=document.querySelector('output').dataset
          return data.view===view&&data.side===side
        },[view,side])
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
        if(errors.length)throw Error(id+' '+errors.join('\n'))
        await page.screenshot({path:resolve(destination,id+'.png'),style:'form,output{visibility:hidden!important}'})
        reports.push([id,await status.textContent()])
        console.log(id)
      }
    }
    for(const {name} of panels){
      index.push('<h2>'+name+'</h2><section>')
      for(const backend of ['WebGL2','WebGPU']){
        const file=name+'-'+backend+'.png'
        index.push('<a href="'+file+'">'+backend+'<img loading="lazy" src="'+file+'"></a>')
      }
      index.push('</section>')
    }
    await writeFile(resolve(destination,'index.html'),index.join('\n'))
    await writeFile(resolve(destination,'capture.json'),JSON.stringify({devices:Object.fromEntries(devices),reports},null,2))
  }
  console.log(pathToFileURL(resolve(destination,'index.html')).href)
}finally{
  await browser.close()
}
