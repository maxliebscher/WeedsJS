import {createSurfaceMaterial} from 'groundsjs'
import {footLayers,shade,lane} from './footprints.js'

// Run the host's unchanged map generation away from the render loop.
// The lab has no varying damp, compaction, wear or contact inputs. Only the
// painted layer and the coverage channels vary across this 122 m patch.
self.onmessage=({data:{places,where,span=122}})=>{
  const layers=footLayers(places,shade[where],where==='avenue'?lane:null)
  const base=createSurfaceMaterial({layers,textures:{},size:[span,span],quality:'high'})
  try{
    const {gBox,gMask,gBake1}=base.uniforms
    const {width,height,data}=gMask.value.image
    // Same UNORM8 samples as the library's filterable copy.
    const bytes=new Uint8Array(data.length)
    for(let i=0;i<bytes.length;i++)bytes[i]=Math.round(255*data[i])
    const image=gBake1.value.image
    self.postMessage({box:gBox.value.toArray(),mask:{width,height,data:bytes},image},[bytes.buffer,image.data.buffer])
  }finally{base.dispose()}
}
