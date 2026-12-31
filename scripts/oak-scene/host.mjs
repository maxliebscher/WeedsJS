// Ground and weather for the oak photographs, taken from the pinned
// GroundsJS and AllWeatherJS. The caller passes the modules in, so a
// checkout without them still builds and keeps the plain setting.
import {ease} from '../../src/branching.js'

const clamp=x=>Math.max(0,Math.min(1,x))
const luminance=(r,g,b)=>.2126*r+.7152*g+.0722*b
// Radiance of the lower sky in the plain setting. Both keep one exposure.
const level=luminance(1.035,1.26,1.468)

// Find the afternoon hour with the sun at this height in degrees.
export function afternoon({createWeather,presets},altitude){
  const weather=createWeather({preset:{...presets.fair,clouds:.31},seed:58,timeScale:0,transition:0})
  let low=12,high=20
  for(let i=0;i<24;i++){
    const hour=.5*(low+high)
    weather.setHour(hour)
    if(weather.update(0).sun.y>Math.sin(altitude*Math.PI/180))low=hour
    else high=hour
  }
  // At this latitude the summer noon stands above both test heights.
  const state=weather.update(0)
  if(Math.abs(state.sun.y-Math.sin(altitude*Math.PI/180))>.002)throw Error('Sun never reaches '+altitude+'°')
  return state
}

// Views of a cube seen from its centre, given as yaw and pitch of a
// camera with a square 90° lens. The ground hides the sixth.
export const faces=[[0,0],[Math.PI/2,0],[Math.PI,0],[-Math.PI/2,0],[0,Math.PI/2]]

// Join the faces to one linear panorama. Turn it about the vertical so
// that the light in the picture stands where the sun lamp does.
export function panorama(images,size,{width=2048,turn=0,earth=[.22,.18,.094]}={}){
  const height=width/2,data=new Float32Array(width*height*4)
  const axes=faces.map(([yaw,pitch])=>{
    const c=Math.cos(yaw),s=Math.sin(yaw),C=Math.cos(pitch),S=Math.sin(pitch)
    return {right:[c,0,-s],up:[s*S,C,c*S],view:[-s*C,S,-c*C]}
  })
  const dot=(a,x,y,z)=>a[0]*x+a[1]*y+a[2]*z
  for(let j=height/2;j<height;j++)for(let i=0;i<width;i++){
    // The longitude of three's equirectangular lookup.
    const lat=Math.PI*((j+.5)/height-.5),lon=2*Math.PI*((i+.5)/width-.5)+turn
    const x=Math.cos(lat)*Math.cos(lon),y=Math.sin(lat),z=Math.cos(lat)*Math.sin(lon)
    let best=0,depth=-1
    axes.forEach((a,k)=>{const d=dot(a.view,x,y,z);if(d>depth){depth=d;best=k}})
    const u=(dot(axes[best].right,x,y,z)/depth*.5+.5)*size-.5,v=(dot(axes[best].up,x,y,z)/depth*.5+.5)*size-.5
    const a=Math.max(0,Math.min(size-2,Math.floor(u))),b=Math.max(0,Math.min(size-2,Math.floor(v)))
    const s=clamp(u-a),t=clamp(v-b),p=4*(b*size+a),q=p+4*size,k=4*(j*width+i),image=images[best]
    for(let c=0;c<3;c++)data[k+c]=(1-t)*((1-s)*image[p+c]+s*image[p+4+c])+t*((1-s)*image[q+c]+s*image[q+4+c])
    data[k+3]=1
  }
  // The band just above the horizon gives the haze and the exposure.
  const haze=[0,0,0],from=height/2+Math.round(height*.012),to=height/2+Math.round(height*.03)
  for(let j=from;j<to;j++)for(let i=0;i<width;i++)for(let c=0;c<3;c++)haze[c]+=data[4*(j*width+i)+c]
  for(let c=0;c<3;c++)haze[c]/=width*(to-from)
  const gain=level/luminance(...haze)
  if(!(gain>0&&Number.isFinite(gain)))throw Error('Empty sky')
  for(let c=0;c<3;c++)haze[c]*=gain
  for(let j=0;j<height;j++){
    const up=Math.sin(Math.PI*((j+.5)/height-.5)),mix=clamp((-up-.013)/.987)**.32
    // Let the far wood dissolve in the same tone all round.
    const veil=1-ease(clamp((up-.004)/.05))
    for(let i=0;i<width;i++)for(let c=0;c<3;c++){
      const k=4*(j*width+i)+c
      data[k]=up<0?haze[c]+(earth[c]-haze[c])*mix:data[k]*gain*(1-veil)+haze[c]*veil
      data[4*(j*width+i)+3]=1
    }
  }
  return {data,width,height,haze}
}

// AllWeatherJS has no pass for the WebGL backend of WebGPURenderer. Draw
// the sky once with a WebGLRenderer and hand the same linear picture to
// both, so neither the clouds nor the exposure can differ.
export async function bakeSkies(GL,weather,bearings,altitudes,size=768){
  const renderer=new GL.WebGLRenderer(),target=new GL.WebGLRenderTarget(size,size,{type:GL.HalfFloatType})
  const scene=new GL.Scene(),camera=new GL.PerspectiveCamera(90,1,.1,2000),skies=new Map()
  camera.rotation.order='YXZ'
  camera.position.y=1.65
  renderer.toneMapping=GL.NoToneMapping
  let sky
  try{
    sky=await weather.createWeatherSky({renderer,scene,camera,quality:'high',fields:await weather.prepareSky({worker:false})})
    for(const altitude of altitudes){
      const state=afternoon(weather,altitude)
      const images=faces.map(([yaw,pitch])=>{
        camera.rotation.set(pitch,yaw,0)
        camera.updateMatrixWorld()
        sky.invalidateHistory()
        sky.update(state,'high')
        renderer.setRenderTarget(target)
        renderer.clear()
        renderer.render(scene,camera)
        const half=new Uint16Array(4*size*size)
        renderer.readRenderTargetPixels(target,0,0,size,size,half)
        return Float32Array.from(half,GL.DataUtils.fromHalfFloat)
      })
      const {tint}=state,most=Math.max(tint.r,tint.g,tint.b)
      const lon=Math.atan2(state.sun.z,state.sun.x)
      for(const bearing of bearings){
        const view=panorama(images,size,{turn:lon-(Math.PI/2-bearing)})
        const texture=new GL.DataTexture(Uint16Array.from(view.data,GL.DataUtils.toHalfFloat),view.width,view.height,
          GL.RGBAFormat,GL.HalfFloatType)
        texture.mapping=GL.EquirectangularReflectionMapping
        texture.magFilter=texture.minFilter=GL.LinearFilter
        texture.wrapS=GL.RepeatWrapping
        texture.needsUpdate=true
        skies.set(bearing+','+altitude,{sky:texture,haze:new GL.Fog(new GL.Color(...view.haze),51,372),
          sun:new GL.Color(tint.r/most,tint.g/most,tint.b/most)})
      }
    }
  }finally{
    sky?.dispose()
    target.dispose()
    renderer.dispose()
  }
  return skies
}

// Sample the grove's own floor, including the swell between the roots.
export function floorHeight({position},index,span=10,n=320){
  const field=new Float32Array(n*n),step=span/(n-1)
  for(let j=0;j<index.count;j+=3){
    const [a,b,c]=[0,1,2].map(k=>index.getX(j+k)),x=position.getX(a),z=position.getZ(a)
    const bx=position.getX(b)-x,bz=position.getZ(b)-z,cx=position.getX(c)-x,cz=position.getZ(c)-z
    const det=bx*cz-cx*bz
    if(Math.abs(det)<1e-12)continue
    const cell=v=>Math.max(0,Math.min(n-1,(v+span/2)/step))
    const x1=cell(x+Math.max(0,bx,cx)),z1=cell(z+Math.max(0,bz,cz))
    for(let v=Math.ceil(cell(z+Math.min(0,bz,cz)));v<=z1;v++)for(let u=Math.ceil(cell(x+Math.min(0,bx,cx)));u<=x1;u++){
      const X=u*step-span/2-x,Z=v*step-span/2-z,s=(X*cz-Z*cx)/det,t=(bx*Z-bz*X)/det
      if(s<-1e-6||t<-1e-6||s+t>1+1e-6)continue
      field[v*n+u]=position.getY(a)*(1-s-t)+position.getY(b)*s+position.getY(c)*t
    }
  }
  return (x,z)=>{
    const u=(x+span/2)/step,v=(z+span/2)/step
    if(u<0||v<0||u>=n-1||v>=n-1)return 0
    const a=Math.floor(u),b=Math.floor(v),s=u-a,t=v-b,i=b*n+a
    return (1-t)*((1-s)*field[i]+s*field[i+1])+t*((1-s)*field[i+n]+s*field[i+n+1])
  }
}

// Bare, trodden soil at the foot runs out into turf. Old oak leaves
// collect in its shelter. The contact shade follows the root outline.
export function oakFloor(ground,floor,{mound,earth}){
  const height=floorHeight(floor.geometry.attributes,floor.geometry.index)
  const apart=ground.polygon(mound.map(({at:[x,,z]})=>[x,z]))
  const site=ground.createLitter({size:[22,22],cell:.1,seed:41,quality:'high',
    grounds:ground.createGrounds({height}),
    layers:[{surface:'rammedEarth',tint:[.60,.55,.49]}],wear:.14,looseness:.8,
    contacts:[{shape:apart,reach:.34}],
    bedType:'autumn',species:['oak'],decay:.62,density:74,
    deposit:(x,z)=>ease(clamp(1.1-apart(x,z)/1.5))*.94+.05*ease(clamp(1.8-apart(x,z)/4)),
    weather:{moisture:.52,moss:.12,weeds:0,litter:0,shade:(x,z)=>ease(clamp(1.4-apart(x,z)/3))}})
  site.setCover({near:3.6,far:9,colour(x,z,rgba){
    const grass=ease(clamp((apart(x,z)-.2)/(1.3+earth.radius)))
    rgba[0]=.088;rgba[1]=.1;rgba[2]=.036;rgba[3]=grass
  }})
  return site
}
