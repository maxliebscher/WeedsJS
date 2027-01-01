// The same linear colours feed the live parkland and the small WebGL studies.
export const day={hour:14.6,day:190,preset:{clouds:.27,speed:3.2},sun:[1,.93,.80],power:5.6,sky:[.66,.78,1.0],fill:1.55,exposure:1.15,near:[.50,.62,.78],glow:[.80,.84,.86],zenith:[.13,.29,.62],haze:2600}
export const turfDark=[.056,.072,.027],turfLight=[.098,.110,.046]

// Tileable value noise. Bake the broad patches and fine grain once rather
// than importing the weather, grass, terrain and litter workers on each page.
function noise(u,v,n){
  const x=u*n,y=v*n,i=Math.floor(x),j=Math.floor(y)
  const a=x-i,b=y-j,s=a*a*(3-2*a),t=b*b*(3-2*b)
  return mix(mix(sample(i,j,n),sample(i+1,j,n),s),mix(sample(i,j+1,n),sample(i+1,j+1,n),s),t)
}
function sample(i,j,n){
  let k=Math.imul((i&(n-1))+3,1597334677)^Math.imul(j&(n-1),3812015801)
  k=Math.imul(k^(k>>>16),2246822519)
  return (k>>>0)/4294967296
}
const mix=(a,b,t)=>a+(b-a)*t
const clamp=x=>Math.min(1,Math.max(0,x))
function map(T,width,height,paint){
  const bytes=new Uint8ClampedArray(4*width*height)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const offset=4*(y*width+x)
    paint(bytes,offset,x/width,y/height)
    bytes[offset+3]=255
  }
  const texture=new T.DataTexture(new Uint8Array(bytes.buffer),width,height)
  texture.wrapS=T.RepeatWrapping
  texture.generateMipmaps=true;texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}
export function studyPark(T,scene,ground,sun,camera){
  sun.color.setRGB(...day.sun);sun.intensity=day.power
  const fill=scene.children.find(o=>o.isHemisphereLight)
  fill.color.setRGB(...day.sky);fill.intensity=day.fill
  // Retain the existing floor (especially the root flare and its vertex
  // colours). Project in metres, independent of plane size and UV seams.
  const g=ground.geometry,p=g.attributes.position,uv=new Float32Array(2*p.count)
  ground.updateMatrix()
  const point=new T.Vector3()
  for(let i=0;i<p.count;i++){
    point.fromBufferAttribute(p,i).applyMatrix4(ground.matrix)
    uv[i*2]=point.x/19;uv[i*2+1]=point.z/19
  }
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  const lawn=map(T,256,256,(data,i,u,v)=>{
    const patches=.62*noise(u,v,2)+.38*noise(u,v,8)
    const fine=.55+.36*noise(u,v,64)+.54*noise(u,v,256)
    for(let c=0;c<3;c++)data[i+c]=255*mix(turfDark[c],turfLight[c],patches)*fine
  })
  lawn.wrapT=T.RepeatWrapping;lawn.anisotropy=4
  ground.material.color.setScalar(1);ground.material.map=lawn
  const sky=map(T,512,128,(data,i,u,v)=>{
    const up=Math.max(0,Math.sin((v-.5)*Math.PI)),h=Math.sqrt(up)
    const cloud=.54*noise(u,v*.5,16)+.26*noise(u,v*.5,32)+.13*noise(u,v*.5,64)+.07*noise(u,v*.5,128)
    const veil=clamp((cloud-.55)*6)*clamp(up*12)*(1-up*up)
    for(let c=0;c<3;c++)data[i+c]=255*mix(mix(day.near[c],day.zenith[c],h),.96,veil)
  })
  const dome=new T.Mesh(new T.SphereGeometry(camera.far*.85,48,24),
    new T.MeshBasicMaterial({map:sky,side:T.BackSide,depthWrite:false,fog:false}))
  dome.renderOrder=-1;dome.frustumCulled=false
  dome.onBeforeRender=()=>{dome.position.copy(camera.position);dome.updateMatrixWorld()}
  scene.add(dome)
  return dome
}
