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
  const results=await page.evaluate(async()=>{
    const T=await import('three')
    const {growTree,matureForms}=await import('/src/trees.js')
    const {createGrove}=await import('/src/grove.js')
    const renderer=new T.WebGLRenderer({alpha:true,preserveDrawingBuffer:true})
    const w=300,h=340,pixels=new Uint8Array(w*h*4)
    renderer.setSize(w,h)
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    const scene=new T.Scene(),sun=new T.DirectionalLight(0xffdfad,3.8)
    sun.position.set(-41.5,23,30)
    sun.castShadow=true
    sun.shadow.mapSize.set(1024,1024)
    Object.assign(sun.shadow.camera,{left:-25,right:25,bottom:-25,top:25,near:.1,far:150})
    sun.shadow.normalBias=.035
    scene.add(sun,new T.HemisphereLight(0xf5fbff,0xd9d3be,1.9))
    const camera=new T.PerspectiveCamera(360/Math.PI*Math.atan(21.5/100),w/h,.02,1200)
    camera.position.set(0,1.65,50)
    camera.lookAt(0,8.05,0)
    const selection=camera.clone(),gl=renderer.getContext(),rows=[]
    for(const kind of Object.keys(matureForms)){
      const tree=growTree(kind,{seed:42,detail:'mature'})
      const grove=createGrove([tree],[{at:[0,0,0]}])
      scene.add(grove.group)
      const levels=[]
      for(const d of [12,50,180]){
        selection.position.set(0,0,d)
        grove.update(selection,0,{x:0,z:0})
        renderer.render(scene,camera)
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
        let area=0,r=0,g=0,b=0
        for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]){
          area++
          r+=pixels[i];g+=pixels[i+1];b+=pixels[i+2]
        }
        if(!area)throw Error('Empty frame')
        levels.push([area,r/area,g/area,b/area,(.2126*r+.7152*g+.0722*b)/area])
      }
      grove.dispose()
      rows.push({kind,triangles:grove.triangles[0],levels})
    }
    renderer.dispose()
    return rows
  })
  for(const {kind,triangles,levels} of results){
    const changes=levels[0].map((v,i)=>Math.max(...levels.map(row=>Math.abs(row[i]/v-1)))*100)
    console.log(kind,triangles.join('/'),changes.map(v=>v.toFixed(2)+'%').join(' '))
  }
}finally{
  await browser.close()
}
