import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {cpus} from 'node:os'
import {createClimbingPlant} from 'weedsjs/arches'
import {guides} from '../lab/arch-guides.js'

console.log(process.version,cpus()[0].model)
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,channel:process.env.CHROMIUM?undefined:'chrome',
  args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:420,height:320}})
  const path=new URL('../dist/arches.html',import.meta.url)
  await page.route('http://localhost/arches.html*',route=>route.fulfill({path:path.pathname,contentType:'text/html'}))
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  for(const lod of ['far','mid','near']){
    const curves=guides('tunnel'),times=[]
    let triangles
    for(let i=0;i<6;i++){
      const start=performance.now()
      const plant=createClimbingPlant({curves,lod,seed:42,fruit:true})
      if(i)times.push(performance.now()-start)
      triangles=plant.mesh.geometry.index.count/3
      plant.dispose()
    }
    await page.goto('http://localhost/arches.html?pause&site=tunnel&lod='+lod)
    const canvas=page.locator('canvas[data-ready]')
    await canvas.screenshot({timeout:60000})
    const stats=await canvas.evaluate(c=>({...c.dataset}))
    assert.deepEqual(errors,[])
    assert.equal(+stats.calls,3)
    assert.equal(+stats.triangles,triangles+60*64*8*2+2)
    console.log(lod,triangles,'plant triangles,',stats.calls,'scene calls,',times.sort((a,b)=>a-b)[2].toFixed(1),'ms')
  }
}finally{
  await browser.close()
}
