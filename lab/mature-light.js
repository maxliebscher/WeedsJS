// Linear scene colours, also used in the fixed-camera comparisons.
export function lightGrove(T,renderer,scene,view='sun'){
  renderer.toneMapping=T.AgXToneMapping
  renderer.toneMappingExposure=1
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  // A solid background bypasses the display transform. Sample the
  // approved sky after display conversion for the clear colour.
  scene.background=new T.Color(0xc9d1d7)
  const ground=new T.Mesh(new T.PlaneGeometry(2000,2000),
    new T.MeshStandardMaterial({color:new T.Color(.22,.235,.12),roughness:1}))
  ground.rotation.x=-Math.PI/2
  ground.receiveShadow=true
  const sun=new T.DirectionalLight(new T.Color(1,.81,.56),6)
  sun.position.set(...(view==='back'?[-6,22,-50]:view.startsWith('bark')?[-50,10,6]:[-41.5,23,30]))
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  Object.assign(sun.shadow.camera,{left:-25,right:25,bottom:-25,top:25,near:.1,far:150})
  // Approximate a 0.07 rad disc at a 3 m blocker distance with PCF.
  sun.shadow.radius=Math.tan(.035)*3*2048/50
  sun.shadow.normalBias=.035
  const sky=new T.HemisphereLight(new T.Color(1.12,1.42,1.86),new T.Color(.42,.46,.28),Math.PI)
  scene.add(ground,sun,sky)
  return {ground,sun}
}
