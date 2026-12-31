// Fixed framing isolates the cost and appearance of a level change from
// perspective, sky coverage and the changing footprint of the whole tree.
import {chromium} from 'playwright'
import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const browser=await chromium.launch({
  ...(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{channel:'chrome'}),
  args:['--enable-unsafe-swiftshader']
})
try{
  const page=await browser.newPage()
  await page.route('http://trees.test/**',route=>{
    const {pathname}=new URL(route.request().url())
    if(pathname==='/')return route.fulfill({contentType:'text/html',body:
      '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>'})
    if(!/^\/(src|lab|node_modules\/three\/build)\/[\w.-]+\.js$/.test(pathname))return route.abort()
    return route.fulfill({path:fileURLToPath(new URL('..'+pathname,import.meta.url)),contentType:'text/javascript'})
  })
  await page.goto('http://trees.test/')
  const dolly=process.argv.includes('--dolly')
  const flicker=process.argv.includes('--flicker')
  const capture=flicker&&!!process.env.FRAMES
  if(capture)await page.exposeFunction('saveFrame',(i,uri)=>
    writeFile(process.env.FRAMES+'/'+i+'.png',Buffer.from(uri.split(',')[1],'base64')))
  const results=await page.evaluate(async ({dolly,flicker,capture})=>{
    const T=await import('three')
    const {growTree,matureForms}=await import('/src/trees.js')
    const {createGrove}=await import('/src/grove.js')
    const renderer=new T.WebGLRenderer({antialias:flicker,alpha:true,preserveDrawingBuffer:true})
    const w=flicker?480:300,h=flicker?320:340,pixels=new Uint8Array(w*h*4)
    renderer.setSize(w,h)
    const scene=new T.Scene()
    const {lightGrove}=await import('/lab/mature-light.js')
    const {ground,sun}=lightGrove(T,renderer,scene)
    if(flicker){
      const tree=growTree('linden',{seed:42,height:18,age:70,season:'winter',detail:'mature'})
      const grove=createGrove([tree],[{at:[0,0,0]}])
      scene.add(grove.group)
      const camera=new T.PerspectiveCamera(54,16/9,.02,1200)
      camera.setViewOffset(1600,900,520,165,w,h)
      const rows=[],count=w*h,previous=new Float32Array(count),before=new Float32Array(count)
      const wind={x:0,z:0},gl=renderer.getContext()
      // The tree is still and stays in the near band. Reuse its shadow.
      renderer.shadowMap.autoUpdate=false
      renderer.shadowMap.needsUpdate=true
      for(let frame=0;frame<60;frame++){
        const d=20+.01*frame
        camera.position.set(0,1.65,d)
        camera.lookAt(0,8.05,0)
        grove.update(camera,0,wind)
        renderer.render(scene,camera)
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        let area=0,flickerEnergy=0,spikes=0
        for(let i=0;i<count;i++){
          const r=pixels[i*4],g=pixels[i*4+1],b=pixels[i*4+2]
          const y=.2126*r+.7152*g+.0722*b
          if((r-201)**2+(g-209)**2+(b-215)**2>65**2)area++
          if(frame>=2){
            const residual=previous[i]-.5*(before[i]+y)
            flickerEnergy+=residual**2
            if(Math.abs(residual)>32)spikes++
          }
          before[i]=previous[i]
          previous[i]=y
        }
        rows.push([frame,d,area,Math.sqrt(flickerEnergy/count),spikes*100/count])
        if(capture)await window.saveFrame(frame,renderer.domElement.toDataURL())
      }
      grove.dispose()
      renderer.dispose()
      return rows
    }
    scene.remove(ground)
    scene.background=null
    sun.shadow.mapSize.set(1024,1024)
    const camera=new T.PerspectiveCamera(360/Math.PI*Math.atan(21.5/100),w/h,.02,1200)
    camera.position.set(0,1.65,50)
    camera.lookAt(0,8.05,0)
    const selection=camera.clone(),gl=renderer.getContext(),rows=[]
    const distances=dolly?Array.from({length:81},(_,i)=>90+i*.5):[12,50,180]
    if(dolly){
      camera.fov=15
      camera.updateProjectionMatrix()
    }
    for(const kind of dolly?['linden']:Object.keys(matureForms)){
      const tree=growTree(kind,{seed:42,detail:'mature'})
      const grove=createGrove([tree],[{at:[0,0,0]}])
      scene.add(grove.group)
      const levels=[]
      for(const d of distances){
        selection.position.set(0,0,d)
        if(dolly){
          camera.position.set(.28*d,1.65,.96*d)
          camera.lookAt(0,8.05,0)
        }
        grove.update(dolly?camera:selection,0,{x:0,z:0})
        renderer.render(scene,camera)
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        let area=0,r=0,g=0,b=0
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]){
          area++
          r+=pixels[i];g+=pixels[i+1];b+=pixels[i+2]
        }
        if(!area)throw Error('Empty frame')
        levels.push([dolly?area*(d/110)**2:area,r/area,g/area,b/area,(.2126*r+.7152*g+.0722*b)/area])
      }
      grove.dispose()
      rows.push({kind,triangles:grove.triangles[0],levels})
    }
    renderer.dispose()
    return rows
  },{dolly,flicker,capture})
  if(flicker){
    console.log('Frame, distance, covered pixels, three-frame RMS and percent above 32 (last two centred one frame earlier)')
    for(const row of results)console.log(row.map(v=>v.toFixed(3)).join(' '))
    const samples=results.slice(2)
    console.log('RMS',Math.sqrt(samples.reduce((v,r)=>v+r[3]**2,0)/samples.length),
      'spikes',samples.reduce((v,r)=>v+r[4],0)/samples.length,
      'peak area step',Math.max(...results.slice(1).map((r,i)=>100*Math.abs(r[2]/results[i][2]-1))))
  }else for(const {kind,triangles,levels} of results){
    if(dolly){
      console.log('Distance (m), normalized area, red, green, blue, luma')
      for(const [i,row] of levels.entries())console.log(90+i*.5,row.map(v=>v.toFixed(2)).join(' '))
      const steps=levels[0].map((_,i)=>Math.max(...levels.slice(1).map((row,j)=>Math.abs(row[i]/levels[j][i]-1)))*100)
      console.log('Largest frame step',steps.map(v=>v.toFixed(2)+'%').join(' '))
      continue
    }
    const changes=levels[0].map((v,i)=>Math.max(...levels.map(row=>Math.abs(row[i]/v-1)))*100)
    console.log(kind,triangles.join('/'),changes.map(v=>v.toFixed(2)+'%').join(' '))
  }
}finally{
  await browser.close()
}
