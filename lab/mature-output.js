import {output,renderOutput} from 'three/tsl'
import {AgXToneMapping,SRGBColorSpace,NoToneMapping,LinearSRGBColorSpace,MeshStandardNodeMaterial} from 'three/webgpu'

// For this opaque demo we can convert at the fragment instead of
// spending a full-screen draw on the renderer's default output pass.
export function inlineDisplay(renderer,scene,ground,grove){
  renderer.toneMapping=NoToneMapping
  renderer.outputColorSpace=LinearSRGBColorSpace
  scene.background.convertLinearToSRGB()
  const soil=ground.material
  ground.material=new MeshStandardNodeMaterial({roughness:1,color:soil.color})
  soil.dispose()
  const display=renderOutput(output,AgXToneMapping,SRGBColorSpace)
  ground.material.outputNode=display
  for(const mesh of grove.group.children)mesh.material.outputNode=display
}
