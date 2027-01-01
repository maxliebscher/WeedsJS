import {output,renderOutput,vec4} from 'three/tsl'
import {AgXToneMapping,SRGBColorSpace,NoToneMapping,LinearSRGBColorSpace,MeshStandardNodeMaterial,MeshBasicNodeMaterial} from 'three/webgpu'

// For this opaque demo we can convert at the fragment instead of
// spending a full-screen draw on the renderer's default output pass.
export function inlineDisplay(renderer,scene,ground,grove,dome){
  renderer.toneMapping=NoToneMapping
  renderer.outputColorSpace=LinearSRGBColorSpace
  scene.background.convertLinearToSRGB()
  const soil=ground.material
  ground.material=new MeshStandardNodeMaterial({roughness:1,color:soil.color,map:soil.map,vertexColors:soil.vertexColors})
  soil.dispose()
  // Alpha controls the MSAA sample mask. Each covered sample carries
  // full radiance, not RGB multiplied by the fraction of samples.
  // Older renderOutput versions always undo and restore premultiplication.
  const rgb=renderOutput(vec4(output.rgb,1),AgXToneMapping,SRGBColorSpace)
  const display=vec4(rgb.rgb,output.a)
  ground.material.outputNode=display
  if(dome){
    const sky=dome.material
    dome.material=new MeshBasicNodeMaterial({map:sky.map,side:sky.side,depthWrite:false,fog:false})
    dome.material.outputNode=display
    sky.dispose()
  }
  for(const mesh of grove.group.children)mesh.material.outputNode=display
}
