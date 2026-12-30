// Run from the repository root. Optional second argument points at an earlier src directory.
import {chromium} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'

const [out,source='src']=process.argv.slice(2)
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,
  args:['--enable-unsafe-webgpu','--enable-unsafe-swiftshader','--disable-gpu-watchdog','--disable-gpu-compositing']})
try{
  const page=await browser.newPage()
  page.on('console',m=>console.log(m.text().slice(0,1500)))
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({contentType:'text/html',body:
      '<script type="importmap">{"imports":{"three":"/three.module.js","three/webgpu":"/three.webgpu.js","three/tsl":"/three.tsl.js"}}</script>'})
    if(!/^\/[\w.-]+\.js$/.test(path))return route.abort()
    return route.fulfill({path:resolve(path.startsWith('/three.')?'node_modules/three/build':source,path.slice(1)),contentType:'text/javascript'})
  })
  await page.goto('http://localhost/')
  await page.exposeFunction('save',(name,url)=>writeFile(out+'/'+name+'.png',Buffer.from(url.split(',')[1],'base64')))
  await page.evaluate(async ({probe,baseline})=>{
    const T=await import('three'),G=await import('three/webgpu')
    const {growMatureTree,matureForms}=await import('/trees.js')
    const {createMatureGrove}=await import('/grove.js')
    const {matureMaterial}=await import('/grove-nodes.js')
    const gl=new T.WebGLRenderer({antialias:true,alpha:probe,preserveDrawingBuffer:true})
    const gpu=new G.WebGPURenderer({antialias:true,alpha:probe})
    await gpu.init()
    gl.debug.onShaderError=(gl,p,v,f)=>{throw Error([gl.getProgramInfoLog(p),gl.getShaderInfoLog(v),gl.getShaderInfoLog(f)].join(' / '))}
    if(!gpu.backend.isWebGPUBackend)throw Error('WebGPU unavailable')
    const size=64,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
    const target=new G.RenderTarget(size,size,{samples:4})
    if(!probe)target.texture.colorSpace=G.SRGBColorSpace
    gpu.setRenderTarget(target)
    canvas.width=size*6;canvas.height=size*8
    for(const renderer of [gl,gpu])renderer.setSize(size,size)
    const scene=new T.Scene(),sun=new T.DirectionalLight(0xfff4dd,2.4)
    sun.position.set(3,5,4)
    scene.background=new T.Color(0xc8def0)
    scene.add(sun,new T.HemisphereLight(0xffffff,0x948465,1.6))
    if(probe){
      // Isolate surface response from atlas layout and crown geometry.
      const grove=createMatureGrove([growMatureTree()],[{at:[0,0,0]}])
      const [near,,far]=grove.group.children
      const camera=new T.OrthographicCamera(-1,1,1,-1,.1,300)
      scene.background=null
      scene.clear()
      scene.add(grove.group,new T.HemisphereLight(0xffffff,0xffffff,5))
      const results={}
      for(const [name,renderer] of Object.entries({gl,gpu})){
        renderer.setClearColor(0,0)
        async function render(mesh,d,opacity,back=false){
          camera.position.z=d
          grove.update(camera,0,{x:0,z:0})
          const geo=new T.PlaneGeometry(2,2)
          const attr=(key,...v)=>geo.setAttribute(key,new T.Float32BufferAttribute(Array(4).fill(v).flat(),v.length))
          if(back)geo.rotateY(Math.PI)
          const tone=opacity===255?.32:1
          attr('color',tone,tone,tone)
          attr('base',0,0,0,1)
          attr('rind',0,0,0,1)
          attr('loose',mesh===far?-1:0)
          attr('detail',0,0,0,0)
          const atlas=new T.DataTexture(new Uint8Array([180,180,180,opacity]),1,1)
          atlas.needsUpdate=true
          atlas.userData={stride:1024,baked:atlas}
          const original=mesh.material,geometry=mesh.geometry
          const s={uniforms:{},vertexShader:'',fragmentShader:''}
          original.onBeforeCompile(s)
          const {gust,observer,limits}=s.uniforms
          if(renderer===gpu)mesh.material=matureMaterial(atlas,gust.value,observer.value,limits.value)
          else{
            mesh.material=original.clone()
            mesh.material.map=atlas
            mesh.material.customProgramCacheKey=()=>String(mesh.material.id)
            mesh.material.onBeforeCompile=original.onBeforeCompile
            mesh.material.transparentTarget=original.transparentTarget
          }
          mesh.geometry=geo
          mesh.castShadow=false
          renderer.render(scene,camera)
          const bytes=renderer===gl?new Uint8Array(size*size*4):await gpu.readRenderTargetPixelsAsync(target,0,0,size,size)
          if(renderer===gl){
            const context=gl.getContext()
            context.readPixels(0,0,size,size,context.RGBA,context.UNSIGNED_BYTE,bytes)
          }
          let r=0,a=0,invalid=0
          for(let i=0;i<bytes.length;i+=4){
            r+=bytes[i];a+=bytes[i+3]
            if(bytes[i]>bytes[i+3]+1)invalid++
          }
          mesh.material.dispose();atlas.dispose();geo.dispose()
          mesh.geometry=geometry;mesh.material=original
          return {red:r/(size*size),alpha:a/(size*size),invalid}
        }
        const partial=await render(near,24,128)
        scene.add(sun)
        const front=await render(near,24,255),back=await render(near,24,255,true)
        scene.remove(sun)
        const off=await render(far,150,255)
        renderer.shadowMap.enabled=true
        const hemi=await render(far,150,255)
        const spot=new T.SpotLight(0xffffff,0)
        spot.castShadow=true;spot.position.set(1,2,3);spot.shadow.mapSize.set(32,32)
        scene.add(spot)
        const shadow=await render(far,150,255)
        scene.remove(spot);spot.dispose()
        results[name]={partial,front,back,off,hemi,shadow}
      }
      console.log(JSON.stringify(results))
      grove.dispose()
      for(const v of Object.values(results)){
        if(v.partial.invalid||v.partial.alpha<90||v.partial.alpha>170)throw Error('transparent coverage')
        if(!v.front.red||Math.abs(v.front.red-v.back.red)>1)throw Error('fixed backface')
        if(!v.off.red||v.off.red!==v.hemi.red||v.shadow.red>=v.off.red)throw Error('shadow compensation')
      }
      return
    }
    for(const kind of Object.keys(matureForms))for(const season of ['spring','summer','autumn','winter']){
      ctx.fillStyle='#ff00ff';ctx.fillRect(0,0,canvas.width,canvas.height)
      for(const [i,age] of [1,5,20,70,1,1,5,20].entries()){
        const height=[,,,,.05,.5,1.5,2][i]
        let tree
        try{tree=growMatureTree(kind,{age,height,season,seed:42})}
        catch(e){if(!baseline||height!==.05)throw e;console.log(kind,season,e.message);continue}
        const grove=createMatureGrove([tree],[{at:[0,0,0]}])
        scene.add(grove.group)
        const h=tree.height,r=Math.max(1.7,.7*h+.65),cam=new T.OrthographicCamera(-r,r,r,-r,.01,300)
        const classic=grove.group.children.map(m=>m.material)
        for(const [j,renderer] of [gl,gpu].entries()){
          cam.zoom=1;cam.updateProjectionMatrix()
          if(j)for(const m of grove.group.children){
            const s={uniforms:{},vertexShader:'',fragmentShader:''}
            m.material.onBeforeCompile(s)
            const {gust,observer,limits}=s.uniforms
            m.material=matureMaterial(m.material.map,gust.value,observer.value,limits.value)
          }
          for(const [k,d] of [24,65,150].entries()){
            // The 5 cm far quad is barely one pixel at the spray scale.
            if(k===2&&height===.05){
              cam.zoom=r/(.75*h)
              cam.updateProjectionMatrix()
            }
            cam.position.set(.28*d,h/2,d)
            cam.lookAt(0,h/2,0)
            grove.update(cam,0,{x:0,z:0})
            renderer.render(scene,cam)
            if(j){
              const data=await gpu.readRenderTargetPixelsAsync(target,0,0,size,size)
              ctx.putImageData(new ImageData(new Uint8ClampedArray(data),size,size),(3+k)*size,i*size)
            }else ctx.drawImage(renderer.domElement,(3*j+k)*size,i*size)
          }
        }
        classic.forEach(m=>m.dispose())
        grove.dispose()
      }
      console.log(kind,season)
      await window.save(kind+'-'+season,canvas.toDataURL())
    }
    target.dispose();gl.dispose();gpu.dispose()
  },{probe:process.argv.includes('--probe'),baseline:source!=='src'})
}finally{await browser.close()}
