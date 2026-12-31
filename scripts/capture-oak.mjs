// Run from the checkout on the graphics machine. Git is only read.
// It compares the working tree with HEAD or the commit in OAK_BEFORE.
// Both share the installed Three.js and the same scene.
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {posix,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {shoot,blade,foot,secondSeed,distances,azimuth,elevations,width,height} from './oak-study.mjs'

const revision=process.env.OAK_BEFORE||'HEAD'
const prefix='oak-before/'
const frames=150
const fromGit=file=>execFileSync('git',['show',revision+':'+file],{encoding:'utf8',windowsHide:true})

// The setting comes from two pinned dev dependencies. Say which of them
// are missing here and leave their part to the plain setting.
function installed(){
  const found={},{resolve:find}=createRequire(import.meta.url)
  for(const [key,name,entry] of [['ground','groundsjs','groundsjs/nodes'],['weather','allweatherjs','allweatherjs']]){
    try{find(name+'/package.json');found[key]=entry}catch(error){
      // A package may hide its manifest and still be there.
      if(error.code==='ERR_PACKAGE_PATH_NOT_EXPORTED')found[key]=entry
      else console.warn(name+' is not installed. Using the plain setting.')
    }
  }
  return found
}

export async function bundleOak(read=fromGit){
  const {build}=await import('vite'),host=installed()
  const seen=new Set()
  const plugin={
    name:'oak-comparison',enforce:'pre',
    resolveId(source,importer){
      if(source.startsWith(prefix))return '\0'+source
      if(importer?.startsWith('\0'+prefix)&&source.startsWith('.')){
        return posix.join(posix.dirname(importer),source)
      }
    },
    load(id){
      if(!id.startsWith('\0'+prefix))return
      const name=id.slice(prefix.length+1)
      if(!/^(src|lab)\/[\w-]+\.js$/.test(name))throw Error('Unexpected reference module '+name)
      seen.add(name)
      return read(name)
    },
    transform(code,id){
      if(!id.replaceAll('\\','/').endsWith('/scripts/oak-study.mjs'))return
      return code+`
        import { growMatureTree as grow, leafyFrame as loaded } from 'oak-before/src/mature.js'
        import { createMatureGrove as grove } from 'oak-before/src/mature-grove.js'
        import { matureMaterial as nodes } from 'oak-before/src/grove-nodes.js'
        ${Object.entries(host).map(([key,entry])=>`import * as ${key} from '${entry}'`).join('\n')}
        launch({growMatureTree:grow,leafyFrame:loaded,createMatureGrove:grove,matureMaterial:nodes},{${Object.keys(host).join(',')}})
      `
    }
  }
  const built=await build({configFile:false,plugins:[plugin],logLevel:'error',
    build:{write:false,assetsInlineLimit:1e8,lib:{entry:'scripts/oak-study.mjs',formats:['es']},
      rollupOptions:{output:{codeSplitting:false}}}})
  const {output}=Array.isArray(built)?built[0]:built
  if(output.filter(part=>part.type==='chunk').length!==1||!output[0].isEntry||!seen.has('src/mature-close.js')||!seen.has('src/crown-light.js'))
    throw Error('Incomplete comparison bundle')
  const notices=await Promise.all(['LICENSE','node_modules/three/LICENSE','NOTICE'].map(p=>readFile(p,'utf8')))
  return '<!doctype html><meta charset="utf-8"><title>Common oak</title><style>body{margin:0}output{position:absolute}canvas{display:block}</style><body><output></output><script type="module">'+
    output[0].code.replaceAll('</script','<\\/script')+'</script>\n<!--\n'+notices.join('\n')+'\n-->\n'
}

// Mux the browser's opaque, independently encoded frames. Their exact
// durations add up to five seconds even on a slow capture machine.
function chunk(type,payload){
  const header=Buffer.alloc(8)
  header.write(type);header.writeUInt32LE(payload.length,4)
  return Buffer.concat([header,payload,Buffer.alloc(payload.length%2)])
}
export function animation(images){
  const flags=Buffer.alloc(10)
  flags[0]=2
  flags.writeUIntLE(2*width-1,4,3);flags.writeUIntLE(height-1,7,3)
  const sequence=[Buffer.from('WEBP'),chunk('VP8X',flags),chunk('ANIM',Buffer.alloc(6))]
  const stamp=i=>Math.round(i*5000/images.length)
  for(const [i,frame] of images.entries()){
    if(frame.toString('ascii',8,12)!=='WEBP')throw Error('WebP encoding unavailable')
    let p=12
    while(p<frame.length&&!['VP8 ','VP8L'].includes(frame.toString('ascii',p,p+4))){
      const size=frame.readUInt32LE(p+4)
      p+=8+size+(size&1)
    }
    if(p>=frame.length)throw Error('Missing WebP image')
    const info=Buffer.alloc(16)
    info.writeUIntLE(2*width-1,6,3);info.writeUIntLE(height-1,9,3)
    info.writeUIntLE(stamp(i+1)-stamp(i),12,3);info[15]=2
    const n=frame.readUInt32LE(p+4)
    sequence.push(chunk('ANMF',Buffer.concat([info,frame.subarray(p,p+8+n+(n&1))])))
  }
  return chunk('RIFF',Buffer.concat(sequence))
}

export function timings(distance,series,limit=25){
  const stats=series.map(values=>{
    const sorted=values.slice().sort((a,b)=>a-b)
    const median=sorted[Math.floor(sorted.length/2)]
    if(!(median>0))throw Error('Unusable timing samples')
    return {median,p90:sorted[Math.ceil(.9*sorted.length)-1],values}
  })
  const change=stats[1].median/stats[0].median-1
  return {distance,before:stats[0],after:stats[1],change,limit,pass:stats[1].median*100<=stats[0].median*(100+limit)}
}

function gallery(rows){
  const html=['<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Summer oak</title>',
    '<style>body{font:16px/1.5 system-ui;color:#e4e6dc;background:#151813;margin:auto;padding:3vw;max-width:1760px}a{color:inherit}img{width:100%;display:block}figure{margin:1em 0 2em}table{border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{text-align:right;border-bottom:1px solid #474d43;padding:.5em 1em}h2{border-top:1px solid #858a79;padding-top:1em}.slow{color:#ffb679}</style>',
    '<h1>Common oak in summer</h1><p>18 m Â· 70 years Â· seed 42 Â· 1920 Ã— 1080 per panel. Unless labelled otherwise, left is round 14 (47363e4) and right is the working tree. The first row has a 25Â° sun, the second a 55Â° sun. Select any sheet for native pixels.</p>']
  for(const row of rows){
    html.push('<h2>'+row.backend+'</h2><p>WebGPURenderer Â· '+row.setting+' Â· '+row.device.replaceAll('&','&amp;').replaceAll('<','&lt;')+
      ' Â· Tree and shadow pass Â· 25 completed frames after warm-up Â· median and p90 in ms · +10% limit at 8 and 25 m</p>',
      '<table><tr><th>m</th><th>Before</th><th>After</th><th>Change</th></tr>')
    for(const {distance,before,after,change,pass} of row.times){
      const format=t=>t.median.toFixed(2)+' / '+t.p90.toFixed(2)
      html.push('<tr class="'+(pass?'':'slow')+'"><td>'+distance+'</td><td>'+format(before)+
        '</td><td>'+format(after)+'</td><td>'+(change*100).toFixed(1)+'%</td></tr>')
    }
    html.push('</table>')
    for(const {name,label} of row.sheets){
      const file=row.backend+'/'+name
      html.push('<figure><figcaption>'+label+'</figcaption><a href="'+file+'"><img loading="lazy" src="'+file+'" alt="'+label+'"></a></figure>')
    }
  }
  return html.join('\n')
}

async function capture(browser,backend,html,destination){
  const {PNG}=createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
  const dir=resolve(destination,backend)
  await mkdir(dir,{recursive:true})
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const errors=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  const check=()=>{if(errors.length)throw Error(errors.join('\n'))}
  await page.route('**/*',route=>new URL(route.request().url()).pathname==='/oak.html'?
    route.fulfill({contentType:'text/html',body:html}):route.fulfill({status:204}))
  await page.goto('http://localhost/oak.html?'+backend)
  const status=page.locator('output[data-ready]')
  await status.waitFor({state:'attached'})
  if(await status.getAttribute('data-ready')!=='yes')throw Error(await status.textContent())
  const device=await page.evaluate(()=>window.oak.device)
  const setting=await page.evaluate(()=>window.oak.setting)
  console.log(backend,device,setting)
  const sheets=[],times=[]
  async function sheet(name,label,views,mode='photo',versions=[0,1]){
    const png=new PNG({width:2*width,height:height*views.length}),panels=[]
    for(const [row,[d,angle,alt,below=false]] of views.entries())for(let v=0;v<2;v++){
      const state=await page.evaluate(args=>window.oak.still(...args),[versions[v],d,angle,alt,mode,below])
      check()
      const shot=PNG.sync.read(await page.screenshot())
      if(shot.width!==width||shot.height!==height)throw Error('Incorrect capture size')
      PNG.bitblt(shot,png,0,0,width,height,v*width,row*height)
      panels.push({revision:versions[v]?'working':revision,distance:d,bearing:angle,altitude:alt,below,...state})
    }
    await writeFile(resolve(dir,name),PNG.sync.write(png,{deflateLevel:2,filterType:0}))
    sheets.push({name,label,panels})
    console.log(backend,name)
  }
  for(const d of distances)for(const [direction,angle] of Object.entries(azimuth)){
    await sheet(d+'m-'+direction+'.png',d+' m Â· '+direction,elevations.map(alt=>[d,angle,alt]))
  }
  await sheet('foot.png','Root flare Â· low camera at '+foot+' m Â· side and front light',
    [[foot,azimuth.side,25],[foot,azimuth.front,55]])
  await sheet('leaf.png','0.3 m Â· shoot '+shoot+', blade '+blade+' Â· upper and lower surfaces under the same 25Â° sun',
    [[.3,azimuth.front,25],[.3,azimuth.front,25,true]])
  await sheet('silhouette.png','Silhouette Â· 25 m in the upper row, 60 m in the lower row',
    [[25,azimuth.side,25],[60,azimuth.side,25]],'silhouette')
  for(const d of [...distances,foot,.3]){
    const result=timings(d,await page.evaluate(d=>window.oak.timing(d),d),d===8||d===25?10:25)
    check()
    times.push(result)
    console.log(backend,d+'m',result.before.median.toFixed(2),'â†’',result.after.median.toFixed(2),
      'ms',Math.round(100*result.change)+'%',result.pass?'':'over budget')
  }
  const images=[]
  for(let k=0;k<frames;k++){
    const data=await page.evaluate(args=>window.oak.sweep(...args),[k,frames])
    check()
    images.push(Buffer.from(data,'base64'))
  }
  await writeFile(resolve(dir,'sun.webp'),animation(images))
  sheets.unshift({name:'sun.webp',label:'Five seconds of moving sun Â· 30 fps Â· 25 m Â· full 1080p panels'})
  const seeds='Working tree only Â· seed 42 on the left and '+secondSeed+' on the right'
  await sheet('habit.png',seeds+' Â· 25 m and 60 m',
    [[25,azimuth.front,25],[60,azimuth.front,55]],'photo',[1,2])
  await sheet('outlines.png',seeds+' Â· silhouette at 25 m',
    [[25,azimuth.side,25]],'silhouette',[1,2])
  const bakeMs=await page.evaluate(()=>window.oak.bakeMs)
  await page.evaluate(()=>window.oak.dispose())
  await page.close()
  return {backend,device,setting,bakeMs,sheets,times}
}

async function main(){
  const html=await bundleOak()
  const {chromium}=await import('playwright')
  const destination=resolve('test-results','oak-'+new Date().toISOString().replaceAll(':','-'))
  const opts={headless:false,args:['--disable-software-rasterizer']}
  const browser=await (process.env.CHROMIUM?chromium.launch({...opts,executablePath:process.env.CHROMIUM}):
    chromium.launch({...opts,channel:'chrome'}).catch(()=>chromium.launch({...opts,channel:'msedge'})))
  const rows=[]
  try{
    for(const backend of ['WebGPU','WebGL2']){
      const row=await capture(browser,backend,html,destination)
      rows.push(row)
      await writeFile(resolve(destination,'report.json'),JSON.stringify({revision,rows},null,2))
      const report=resolve(destination,'index.html')
      await writeFile(report,gallery(rows))
      console.log(pathToFileURL(report).href)
      if(row.times.some(result=>!result.pass))process.exitCode=1
    }
  }finally{await browser.close()}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)await main()
