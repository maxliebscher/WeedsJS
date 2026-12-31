export function aimSun(sun,view){
  sun.position.set(...(view==='back'?[-6,22,-50]:view.startsWith('bark')?[-50,10,6]:[-41.5,23,30]))
}

const floorTint=[.22,.235,.12]

// The lab hosts a single tree. Continue its contact samples into the
// same ground mesh, sharing vertices all the way to the flat surround.
export function groveFloor(T,{mound,earth}={}){
  if(!mound?.length)return new T.PlaneGeometry(2000,2000).rotateX(-Math.PI/2)
  const centre=mound.reduce((total,m)=>total+m.rise,0)/mound.length
  const geometry=new T.BufferGeometry(),positions=[0,centre,0],index=[]
  const n=mound.length,colors=[]
  function soil(t){
    // Mix toward neutral contact in linear space. Vertex colours
    // multiply the floor pigment, which is not itself neutral.
    const dark=Math.min(1,(earth?.amount??0)*t/.74)
    for(const channel of floorTint)colors.push(1-dark*(1-.04/channel))
  }
  soil(1)
  for(let row=0;row<=7;row++){
    // Resolve the contact line first, then spread out to meet the plane.
    const t=Math.min(1,(row/6)**1.62),weight=1-t*t*(3-2*t)
    for(let i=0;i<n;i++){
      const {at:[x,y,z],rise,run}=mound[i],r=Math.hypot(x,z)
      const scale=row===7?1000/r:1+run*t/r
      const level=centre+(rise-centre)*(1-t)**5
      positions.push(x*scale,(y+level)*weight,z*scale)
      soil(.36*weight**4+.64*(1-t)**12)
      const a=1+n*row+i,b=1+n*row+(i+1)%n
      if(row)index.push(a-n,a,b,b,b-n,a-n)
      else index.push(0,a,b)
    }
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// Linear scene colours, also used in the fixed-camera comparisons.
export function lightGrove(T,renderer,scene,view='sun',contact){
  renderer.toneMapping=T.AgXToneMapping
  renderer.toneMappingExposure=1
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  // A solid background bypasses the display transform. Sample the
  // approved sky after display conversion for the clear colour.
  scene.background=new T.Color(0xc9d1d7)
  const ground=new T.Mesh(groveFloor(T,contact),
    new T.MeshStandardMaterial({color:new T.Color(...floorTint),roughness:1,vertexColors:!!contact?.mound?.length}))
  ground.receiveShadow=true
  const sun=new T.DirectionalLight(new T.Color(1,.81,.56),6)
  aimSun(sun,view)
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
