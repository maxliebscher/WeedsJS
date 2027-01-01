import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {GLSLNodeBuilder,PerspectiveCamera,Scene,WebGPURenderer,WGSLNodeBuilder} from 'three/webgpu'
import {ridgeProfiles,createRidge} from '../lab/ridge.js'
import {unpack} from '../lab/packed.js'
import {land,createParkland} from '../lab/parkland.js'

const packed=readFileSync(new URL('../lab/ridge.bin',import.meta.url))
const atlas=unpack(Uint8Array.from(gunzipSync(packed)).buffer).get('ridge')
const {views,tile,pixels}=atlas

test('each skyline picture has a cropped, porous crown and registered winter wood',()=>{
  assert.ok(packed.length<520000&&views.length===32&&pixels.length===views.length*tile*tile*4)
  for(const [id,v] of views.entries()){
    const [u,b,w,h]=v.cut
    let summer=0,winter=0,both=0
    for(let i=0;i<tile*tile;i++){
      const j=4*(id*tile*tile+i),a=pixels[j+3],bare=pixels[j+2]
      if(a||bare){
        const x=i%tile/tile,y=Math.floor(i/tile)/tile
        assert.ok(x>=u&&x<u+w&&y>=b&&y<b+h)
      }
      summer+=a;winter+=bare;both+=Math.min(a,bare)
    }
    const fill=summer/(255*w*h*tile*tile)
    assert.ok(fill>.1&&fill<.82&&winter>1000&&winter<summer*.62&&both>winter*.72,v.kind+' '+fill+' '+both/winter)
  }
})

// Look along a full circle of rays at the uppermost covered texel, not
// the bounding boxes. The two sides of the wrap must join as well.
test('three bands of individual crowns make a broken, continuous horizon',()=>{
  for(const wood of [false,true]){
    const rows=ridgeProfiles(views,wood,land)
    const top=new Float32Array(4096),band=new Int8Array(top.length)
    for(const {root:[x,y,z],width,height,offset,id,cut,layer,flip} of rows){
      const d=Math.hypot(x,z),a=Math.atan2(x,z),n=top.length/(2*Math.PI)
      const [u,v,w,h]=cut,r=Math.ceil((width+Math.abs(offset))*n/d)
      for(let i=Math.floor(a*n)-r;i<=Math.ceil(a*n)+r;i++){
        const s=(Math.tan(a-i/n)*d*flip-offset)/width
        if(Math.abs(s)>=1)continue
        const k=(i+top.length)%top.length,col=Math.floor((u+w*(.5+.5*s))*tile)
        for(let j=(v+h)*tile-1;j>=v*tile;j--){
          if(pixels[4*((id*tile+j)*tile+col)+3]<128)continue
          const t=(y+height*(2*((j+.5)/tile-v)/h-1)-1.7)/d
          if(t>top[k]){top[k]=t;band[k]=layer}
          break
        }
      }
    }
    const gaps=top.filter(v=>v===0).length
    const sorted=top.slice().sort(),span=sorted[3900]-sorted[196]
    assert.ok(gaps<16&&span>.023,'gaps '+gaps+' vertical range '+span)
    assert.ok(new Set(band).size===3&&new Set(rows.map(p=>p.id)).size>=30)
  }
})

test('the ridge uses one unshadowed draw and builds with both shader backends',()=>{
  for(const Builder of [WGSLNodeBuilder,GLSLNodeBuilder]){
    const gl=Builder===GLSLNodeBuilder,camera=new PerspectiveCamera(),scene=new Scene()
    const renderer=new WebGPURenderer({canvas:{width:1,height:1},antialias:true,forceWebGL:gl})
    renderer.hasFeature=()=>false;renderer.hasCompatibility=()=>true
    renderer._bindings={getSharedBindGroup:group=>group}
    const park=createParkland({renderer,scene,camera})
    const strip=createRidge(atlas,gl,land)
    strip.season=gl?2:1;strip.light(park.setLight(gl?'day':'haze'))
    scene.add(strip.mesh)
    const {mesh,info}=strip,builder=new Builder(mesh,renderer)
    assert.ok(!mesh.castShadow&&info.draws===1&&info.triangles<=1200&&mesh.geometry.instanceCount*2===info.triangles)
    builder.scene=scene;builder.material=builder.context.material=mesh.material;builder.camera=camera
    builder.build()
    const code=builder.vertexShader+builder.fragmentShader
    assert.ok(!/undefined|NaN/.test(code)&&code.includes('discard;')&&code.includes('ridgeRoot'))
    strip.dispose()
    assert.ok(!mesh.parent)
  }
})
