// Fixed framing isolates the cost and appearance of a level change from
// perspective, sky coverage and the changing footprint of the whole tree.
import {chromium} from 'playwright'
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
    if(!/^\/(src|node_modules\/three\/build)\/[\w.-]+\.js$/.test(pathname))return route.abort()
    return route.fulfill({path:fileURLToPath(new URL('..'+pathname,import.meta.url)),contentType:'text/javascript'})
  })
  await page.goto('http://trees.test/')
  const dolly=process.argv.includes('--dolly')
  const results=await page.evaluate(async dolly=>{
    const T=await import('three')
    const {growTree,matureForms}=await import('/src/trees.js')
    const {createGrove}=await import('/src/grove.js')
    const renderer=new T.WebGLRenderer({alpha:true,preserveDrawingBuffer:true})
    const w=300,h=340,pixels=new Uint8Array(w*h*4)
    renderer.setSize(w,h)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    const scene=new T.Scene(),sun=new T.DirectionalLight(0xffdfad,6)
    sun.position.set(-41.5,23,30)
    sun.castShadow=true
    sun.shadow.mapSize.set(1024,1024)
    Object.assign(sun.shadow.camera,{left:-25,right:25,bottom:-25,top:25,near:.1,far:150})
    sun.shadow.normalBias=.035
    scene.add(sun,new T.HemisphereLight(0xf5fbff,0xd9d3be,3.25))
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
  },dolly)
  for(const {kind,triangles,levels} of results){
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
