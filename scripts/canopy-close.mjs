// Run with node --max-old-space-size=2500 scripts/canopy-close.mjs [output.png] [--context]
// A shoot at 0.3 and 1 m, a limb at 3 m, then the back of the spray
// from below. Distances are in world metres.
import {Vector3,Quaternion,PerspectiveCamera,Scene,Frustum,Matrix4} from 'three'
import {createParkland} from '../lab/parkland.js'
import {countCanopy} from './canopy-budget.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import {detailView} from '../lab/close-view.js'
import {barkCharts} from '../src/canopy/bark.js'
import {growCanopy} from '../src/canopy/tree.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {foliage} from '../src/canopy/habits.js'
import {leafSlots,slots,shootPoint,spurBlades,spurLeaves} from '../src/canopy/shoots.js'
import {hullShape,outlineAt,twigShape,sinus} from '../src/canopy/blades.js'
import {leafFinish,meanTissue,margin,fringe,bladePoint,veinChart,leafWidth,leafHeight} from '../src/canopy/lamina.js'
import {shootDetail,organ,shootColour,twigRatio} from '../src/canopy/buds.js'
import {tubeSides,twigWeight,nearbySpurs} from '../src/canopy/twigs.js'
import {cells} from '../src/canopy/volume.js'
import {placeSpray,fitAmount,socketSize} from '../src/canopy/sprays.js'
import {png,raster} from './shoot-raster.mjs'

// Sample the lab's actual midday sun and hemisphere without a renderer.
const daylight=createParkland({renderer:{},scene:new Scene(),camera:new PerspectiveCamera()}).setLight('day')
const sun=daylight.sun.position.clone().normalize()
const clamp=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,t)=>a+(b-a)*t
const xyz=(a,k=0)=>new Vector3().fromArray(a,k)
const rgb=(light,key='color')=>light[key].toArray().map(c=>c*light.intensity)
const colours={sky:rgb(daylight.sky),ground:rgb(daylight.sky,'groundColor'),sun:rgb(daylight.sun)}
const shape=new Map(),templates=new Map(),barks=new Map()

// Same sky channel, density lattice and seven intervals as the tree material.
function exposure(tree,p){
  const {volume:{low,size,data,peak},kind}=tree,f=foliage[kind],q=p.clone().sub(xyz(low)).divideScalar(size),step=size/20
  const at=(t,c=0)=>{
    const x=q.x+sun.x*t,y=q.y+sun.y*t,z=q.z+sun.z*t
    if(t&&Math.min(x,y,z,1-x,1-y,1-z)<=0)return 0
    const cell=a=>Math.min(cells-1,Math.max(0,a*cells-.5))
    const u=cell(x),v=cell(y),w=cell(z),i=Math.floor(u),j=Math.floor(v),k=Math.floor(w)
    const row=(y,z)=>{
      const a=2*(i+cells*(y+cells*z))+c
      return mix(data[a],data[i<cells-1?a+2:a],u-i)
    }
    const layer=z=>mix(row(j,z),row(Math.min(j+1,cells-1),z),v-j)
    return mix(layer(k),layer(Math.min(k+1,cells-1)),w-k)/255
  }
  let depth=0,from=.06
  for(const to of [.35,.8,1.5,2.6,4.3,6.8,10]){
    const t=(from+to)/40
    depth+=(to-from)*at(t)
    from=to
  }
  return {sky:at(0,1),direct:Math.exp(-depth*step*peak*1.25*mix(f.beside,f.above,sun.y*sun.y))}
}

const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
const fract=x=>x-Math.floor(x)
const mix3=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t))
const half=new Vector3()

function twigPaint(m,P){
  const [fresh,aged,bud,stalk]=shootColour[m.kind]
  const red=m.kind==='lime'?.77*smooth(.33,.86,m.sky):0
  let c=mix3(mix3(fresh,bud,red),aged,.11+.85*smooth(.0008,.0038,m.radius))
  if(m.type===organ.stalk)c=stalk
  if(m.type===organ.bud)c=bud
  if(m.type===organ.scale)c=[bud[0]*1.34,bud[1]*1.58,bud[2]*1.35]
  if(m.type===organ.scar)c=mix3(bud,aged,.54).map(x=>x*.73)
  const grain=.99+.13*Math.sin(119*P.x+57*P.z)*Math.cos(98*P.y)
  const x=255*(P.x+.67*P.z),y=385*(P.y-.51*P.z)
  const noise=fract(Math.sin(7.7*Math.floor(x)+37.61*Math.floor(y))*43758)
  const l=Math.hypot((fract(x)-.27-.46*noise)*5.2,(fract(y)-.27-.46*fract(noise*8))*8.5)
  const dot=m.type<1.5?(1-smooth(.4,1,l))*.82:0
  return mix3(c.map(x=>x*grain),[.62,.54,.35],dot)
}
function read(map,u,v,k){
  const x=clamp(u)*(leafWidth-1),y=clamp(v)*(leafHeight-1)
  const a=Math.min(leafWidth-2,Math.floor(x)),b=Math.min(leafHeight-2,Math.floor(y))
  const i=4*(b*leafWidth+a)+k,j=i+4*leafWidth
  return mix(mix(map[i],map[i+4],x-a),mix(map[j],map[j+4],x-a),y-b)/255
}
const X=new Vector3(),Y=new Vector3()
// Mirror the material's distance fade and dielectric response. The
// rasterizer supplies triangle winding independently of normal relief.
export function bladeFinish(d,up,facing,gloss,stain,number=1,grain=0){
  const blur=smooth(.48,1.42,d)
  const wax=mix(gloss,.31+.118*stain+blur*leafFinish.softRough,1-smooth(2.4,4,d))
  const peak=mix(leafFinish.faceSpec,leafFinish.softSpec,blur)
  const glint=mix(leafFinish.baseSpec,peak,smooth(leafFinish.glintStart,1,number))
  return {back:leafFinish.backMix,rough:Math.min(1,(up?wax:leafFinish.backRough)+leafFinish.blur*smooth(.004,.05,grain)),
    strength:clamp(facing)*(up?glint:leafFinish.backSpec)}
}

const crown=new Vector3(0,1,0)
export function shade(m,P,N,V,x,y,shadow,front,L=sun){
  const {f,sky,direct,tint}=m,leaf=!m.wood&&!m.stem
  const mean=leaf?meanTissue(f,m.kind):null
  let rib=mean?.rib,stain=mean?.stain,shine=0,green
  if(m.near>0){
    const t=y+Math.sin(y*11+m.h*6.2832)*x*.017,u=x*.5+.5,chart=m.chart
    const a=read(chart,u,t,0),b=read(chart,u,t,1)
    rib=mix(rib,read(chart,u,t,2),m.near)
    const marks=read(chart,x*.344+.354+m.h*.289,y*.72+fract(m.h*3.127)*.28,3)
    stain=mix(stain,mix(Math.max(.27,Math.min(.71,marks)),marks,smooth(.66,.93,fract(9.3*m.h))),m.near)
    Y.crossVectors(N,m.across).normalize();X.crossVectors(Y,N)
    N.addScaledVector(X,(a*2-1)*.64*m.near).addScaledVector(Y,(b*2-1)*.64*m.near).normalize()
  }
  const c=N.dot(V),up=m.near>0?front:c>0
  if(leaf&&up)shine=((1-clamp(c))**4*leafFinish.rim+leafFinish.sky)*clamp(2*clamp(c)*N.y-V.y)**3
  if(!up)N.negate()
  if(leaf)N.lerp(crown,leafFinish.crown).normalize()
  const finish=leaf?bladeFinish(m.distance,up,N.dot(V),f.gloss,stain,m.number,m.grain):null
  let pigment=m.snapped?[.21,.194,.166]:m.wood?f.bark:m.stem?f.stem:up?f.face:mix3(f.face,f.back,finish.back)
  let ao=m.wood?Math.max(.32,.17+.83*sky**.9):.14+.86*sky**1.05
  let rough=finish?.rough??.9
  let tone=m.wood?.57:m.stem?1:tint,through=m.wood||m.stem?0:1
  if(m.stem&&m.type!==undefined){
    pigment=twigPaint(m,P)
    ao=.48+.52*sky
    rough=m.type===organ.bud||m.type===organ.scale?.39:.66
  }
  if(m.wood&&!m.snapped){
    const t=(1-smooth(.005,.025,m.radius))*(1-smooth(3.5,5,m.from))
    const {width,height,colour,surface}=m.chart,i=4*(Math.floor(fract(x)*width)+Math.floor(fract(y)*height)*width)
    const age=smooth(.015,.22,m.radius)
    pigment=mix3(f.bark.map((v,k)=>v*mix(.62,2*(colour[i+k]/255)**2,age)),shootColour[m.kind][1],t)
    const bump=.3+.7*age
    N.addScaledVector(m.u,bump*(surface[i]/127.5-1)).addScaledVector(m.v,bump*(surface[i+1]/127.5-1)).normalize()
    ao=Math.max(ao*mix(1,surface[i+2]/255,age),t*.51);tone=1
    rough=surface[i+3]/255
  }
  if(leaf){
    const g=Math.min(.78,Math.max(.22,stain))-.5
    const fresh=leafFinish.fresh.map((v,i)=>v*(1+[.79,0,.55][i]*g)*(1+.82*g))
    const spots=mix3(mix3(fresh,[2.42,1.63,.43],smooth(.73,.97,stain)),[.89,.38,.28],1-smooth(.10,.25,stain))
    const folds=mix(up?leafFinish.filtered:leafFinish.backFiltered,1,m.near)
    const overlap=1-leafFinish.overlap*smooth(.004,.05,m.grain??0)
    green=mix3(spots,[1.76,1.62,.76],rib*.85).map(v=>v*folds*overlap)
    pigment=pigment.map((v,i)=>v*green[i])
    if(m.hairs){
      const hair=fringe(x,y,m.h)*m.hairs
      if(hair) pigment=mix3(pigment,[.38,.43,.22],clamp(86*hair)*(1-smooth(-.003,.009,margin(f,m.kind,x,y,m.h))))
    }
    ao+=(1-ao)*.22
    through=1-rib*.78
  }
  const facing=N.dot(L),light=Math.max(0,facing),skySide=N.y*.5+.5
  half.copy(V).add(L).normalize()
  // GGX highlight with a Schlick dielectric Fresnel term.
  const a2=rough**4,noH=clamp(N.dot(half)),noV=clamp(N.dot(V))
  const D=a2/(1+(a2-1)*noH*noH)**2,voH=clamp(V.dot(half))
  const F=.04+((leaf?leafFinish.f90:1)-.04)*2**((-5.55473*voH-6.98316)*voH)
  const G=.5/Math.max(.0001,noV*Math.hypot(light*Math.sqrt(1-a2),rough*rough)+light*Math.hypot(noV*Math.sqrt(1-a2),rough*rough))
  const gloss=light*D*G*F*(finish?.strength??1)
  const bounce=.08+.92*Math.pow(direct,.3)*(1-.8*direct)
  const rgb=[]
  for(let j=0;j<3;j++){
    const above=colours.sky[j],below=colours.ground[j],key=colours.sun[j]
    const lit=key*direct*shadow,ambient=mix(below,above,skySide)
    if(leaf){
      const dye=green[j]*tone,body=(f.face[j]+f.through[j])*dye
      const back=through*f.through[j]*dye*(lit*(Math.max(0,-facing)+.35*clamp(-V.dot(L))**5)+.55*ao*mix(above,below,skySide))
      const scatter=body*(key*bounce*ao*.45+below*(.26*Math.exp(-2.5)+sky*.06))
      const diffuse=(ambient*ao+light*lit*(1-F*finish.strength))*pigment[j]*tone
      rgb.push((diffuse+scatter+back+gloss*lit+ambient*ao*shine)/Math.PI)
    }else{
      const scatter=key*bounce*ao*(m.wood?.16:[.32,.43,.22][j])+(m.stem?below*((1-N.y)*.16+.08):0)
      rgb.push(((ambient*ao+light*lit+scatter)*pigment[j]*tone+gloss*lit)/Math.PI)
    }
  }
  return rgb
}

function packetSeed(i){
  const x=fract((i%61)*.1031),y=fract(Math.trunc(i/61)*.103),z=fract((i%61)*.0973)
  const d=x*(y+33.33)+y*(z+33.33)+z*(x+33.33)
  return fract((x+y+2*d)*(z+d))
}

// Follow the same screen budget as the lab. Read the actual weights for
// each type of organ. A crowded limb can exhaust its bud allowance early.
function selected(tree,shot,aspect){
  const stand=countCanopy([tree],[{at:[0,0,0],scale:1.08}],{far:false,shadowLayer:1})
  const camera=new PerspectiveCamera(shot.fov,aspect,.009,4000),weights=new Map()
  try{
    camera.position.copy(shot.eye);camera.lookAt(shot.target)
    stand.update(camera,0,{},1440)
    const g=stand.group.children.find(m=>m.geometry.attributes.baseEnd).geometry
    const {growth,link}=g.attributes
    for(let i=0;i<g.instanceCount;i++){
      const packet=link.getY(i)
      if(packet<0)continue
      if(!weights.has(packet))weights.set(packet,[])
      weights.get(packet)[growth.getW(i)]=link.getZ(i)
    }
    const frustum=new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const row={scale:1.08,tall:1,root:new Vector3(),cos:1,sin:0,bounds:{wind:0}}
    weights.near=stand.near
    weights.spurs=nearbySpurs(tree.wood[0].spurs,row,camera.position,frustum,0)
    return weights
  }finally{stand.dispose()}
}

function spray(draw,tree,i,range=0,lateral=false,amount=1){
  const {kind}=tree,p=lateral?tree.wood[0].spurs:tree.packets,k=12*i,Q=new Quaternion().fromArray(p,k+4)
  const f=foliage[kind],data=lateral?spurBlades(f):tree.shoots.data,start=lateral?0:slots*p[k+8]
  const scale=p[k+3],anchor=xyz(p,k)
  if(!shape.has(f))shape.set(f,[hullShape([kind],0),hullShape([kind],8)])
  const distant=range>5?exposure(tree,anchor):null
  range=draw.level??range
  const arched=range<1.7||lateral,rise=1-smooth(.72,1,range/1.7),seed=packetSeed(lateral?-i-1:i)
  if(!templates.has(kind))templates.set(kind,[])
  const v=p[k+8],detail=templates.get(kind)[v]??=shootDetail(kind,v)
  const weights=draw.weights.get(i),width=twigRatio(kind,v)
  const axis=lateral?amount:weights?.[organ.shoot]??0,stalk=lateral?amount:weights?.[organ.stalk]??0
  let cut=0
  const s=tree.wood[0].sockets
  if(!lateral&&s){
    const record=new Float32Array(12)
    cut=placeSpray(p,i,s,fitAmount(range,draw.weights.near,s[i*socketSize+9]),record,0)
    anchor.fromArray(record);Q.fromArray(record,4)
  }
  function parts(list,w){
    if(w===0)return
    const turn=u=>u.multiplyScalar(scale).applyQuaternion(Q).add(anchor)
    for(let j=0;j<list.length;j+=12){
      const a=turn(shootPoint(xyz(list,j),cut)),b=turn(shootPoint(xyz(list,j+4),cut).addScaledVector(xyz(list,j+8),w)),type=list[j+11]
      tube(draw,tree,a,b,list[j+3]*scale*w,list[j+7]*scale*w,{stem:true,type,f,...exposure(tree,a)})
    }
  }
  parts(detail.axes,axis);parts(detail.stalks,stalk);parts(detail.buds,lateral?amount*clamp(2.1-range):weights?.[organ.bud]??0)
  for(let slot=0;slot<(lateral?spurLeaves:axis===1?leafSlots:slots);slot++){
    const j=12*(start+slot),stem=slot>=leafSlots,L=data[j+8]*scale,W=data[j+9]*scale*(stem?width*(1-axis):1)
    if(!L||!W)continue
    const centre=shootPoint(xyz(data,j),cut).applyQuaternion(Q).multiplyScalar(scale).add(anchor)
    const q=Q.clone().multiply(new Quaternion().fromArray(data,j+4))
    if(!stem)centre.add(new Vector3(0,L*detail.extension*stalk,0).applyQuaternion(q))
    const curl=stem?0:data[j+10],h=fract(data[j+11]+seed),d=draw.level??centre.distanceTo(draw.eye)*1.08
    const near=stem?0:1-smooth(2.4,4,d),refine=1-smooth(.72,1.48,d)
    const growth=amount*(1+.18*near*(h-.5))
    const m={f,kind,stem,h,number:data[j+11],near,distance:stem?undefined:d,ratio:W/L,tint:.8+.4*h,...(distant??exposure(tree,centre))}
    if(near){
      if(kind==='beech')m.hairs=1-smooth(.36,.68,d)
      m.chart=veinChart(kind)
      m.across=new Vector3(1,0,0).applyQuaternion(q)
    }
    if(!stem)m.cut=(x,y)=>{
      if(near===1||f.cordate)return margin(f,kind,x,y,h,refine)+(m.hairs?fringe(x,y,h)*m.hairs:0)<0
      const old=outlineAt(f.outline,y+(.09*x-.36*Math.abs(x))*y*(1-y))-Math.abs(x)
      return (near?mix(old,margin(f,kind,x,y,h,refine),near):old)<0
    }
    const g=stem?twigShape:shape.get(f)[+arched],v=[]
    for(let n=0;n<g.p.length;n+=3){
      const x=g.p[n],t=g.p[n+1]-(f.cordate&&!stem?sinus:0),z=g.p[n+2]
      const point=new Vector3(x*W*.5,t*L,z*W*.18-t*t*L*.32*curl),normal=new Vector3(-leafFinish.slope*x,.64*t*curl,1)
      if(near>0){
        const p=bladePoint(x,t,L,W,curl,h,rise)
        point.x=mix(point.x,p.x,near);point.z=mix(point.z,p.z,near)
        if(arched){normal.x=mix(normal.x,p.dx,rise);normal.y=mix(normal.y,p.dy,rise)}
      }
      if(stem&&cut){
        const local=point.divideScalar(scale).applyQuaternion(new Quaternion().fromArray(data,j+4)).add(xyz(data,j))
        point.copy(shootPoint(local,cut)).multiplyScalar(scale).applyQuaternion(Q).add(anchor)
      }else point.multiplyScalar(growth).applyQuaternion(q).add(centre)
      normal.applyQuaternion(q).normalize()
      v.push(draw.vertex(point,normal,x,g.p[n+1]))
    }
    for(let n=0;n<g.index.length;n+=3)draw.face(v[g.index[n]],v[g.index[n+1]],v[g.index[n+2]],m)
  }
}

function tube(draw,tree,a,b,ra,rb,m){
  m.radius=(ra+rb)*.5;m.kind=tree.kind;m.type??=organ.wood
  const axis=b.clone().sub(a).normalize()
  const x=new Vector3(0,Math.abs(axis.y)>.9?0:1,Math.abs(axis.y)>.9?1:0).cross(axis).normalize(),z=x.clone().cross(axis)
  let last
  for(let i=0;i<=tubeSides;i++){
    const angle=Math.PI*2*i/tubeSides,N=x.clone().multiplyScalar(Math.cos(angle)).addScaledVector(z,Math.sin(angle))
    const normal=N.clone().addScaledVector(axis,(ra-rb)/Math.max(.0001,a.distanceTo(b))).normalize()
    const pair=[draw.vertex(a.clone().addScaledVector(N,ra).addScaledVector(axis,-ra*.5),normal),
      draw.vertex(b.clone().addScaledVector(N,rb).addScaledVector(axis,rb*.5),normal)]
    if(i){
      draw.face(last[0],last[1],pair[0],m)
      draw.face(pair[0],last[1],pair[1],m)
    }
    last=pair
  }
}

function support(draw,tree,camera){
  const s=tree.wood[0].twigs,f=foliage[tree.kind]
  if(!s)return
  for(const {i,d,weight} of draw.weights.spurs)if(weight)spray(draw,tree,i/12,d,true,weight)
  for(let j=0;j<s.length;){
    const end=j+12*Math.max(1,-s[j+11]),w=twigWeight(s,j,end,camera.eye,1.08,1)
    if(w)for(let i=j;i<end;i+=12){
      const a=xyz(s,i),b=xyz(s,i+4),p=a.clone().lerp(b,.5)
      tube(draw,tree,a,b,s[i+3]*w,s[i+7]*w,{stem:true,f,...exposure(tree,p)})
    }
    j=end
  }
}

function bough(draw,tree,camera,aspect){
  support(draw,tree,camera)
  const {position,normal,index,bough,graft,uv}=tree.wood[0],cache=new Map(),f=foliage[tree.kind]
  if(!barks.has(tree.kind))barks.set(tree.kind,barkCharts(tree.kind,256))
  const chart=barks.get(tree.kind),slope=Math.tan(camera.fov*Math.PI/360)
  const dir=camera.target.clone().sub(camera.eye).normalize(),right=dir.clone().cross(new Vector3(0,1,0)).normalize(),up=right.clone().cross(dir)
  const inView=(v,r)=>{
    const h=v.dot(dir)*slope
    return h>=-r&&Math.abs(v.dot(right))<aspect*h+r&&Math.abs(v.dot(up))<h+r
  }
  const at=i=>{
    if(!cache.has(i))cache.set(i,draw.vertex(xyz(position,3*i),xyz(normal,3*i),uv[2*i],uv[2*i+1]))
    return cache.get(i)
  }
  for(let k=0;k<index.length;k+=3){
    const i=index[k],p=xyz(position,3*i)
    if(graft[3*i+2]<-.5||!inView(p.clone().sub(camera.eye),.8))continue
    const a=at(i),b=at(index[k+1]),c=at(index[k+2])
    if(!a.surface){
      const U=b.p.clone().sub(a.p),V=c.p.clone().sub(a.p),sign=Math.sign((b.u-a.u)*(c.v-a.v)-(c.u-a.u)*(b.v-a.v))
      const u=U.clone().multiplyScalar(c.v-a.v).addScaledVector(V,a.v-b.v).normalize().multiplyScalar(sign)
      const v=V.clone().multiplyScalar(b.u-a.u).addScaledVector(U,a.u-c.u).normalize().multiplyScalar(sign)
      a.surface={f,kind:tree.kind,from:p.distanceTo(camera.eye)*1.08,wood:true,chart,u,v,snapped:graft[3*i+2]<0,radius:bough[4*i+2],...exposure(tree,p)}
    }
    draw.face(a,b,c,a.surface)
  }
  for(let i=0;i<tree.count;i++){
    const v=xyz(tree.packets,i*12).sub(camera.eye)
    if(inView(v,1.1*tree.packets[12*i+3]))spray(draw,tree,i,v.length()*1.08)
  }
}

export function preview(tree,distance,w,h,aa=2,context=false){
  // An explicit level holds the lens and shoot still across the handover.
  const level=distance.level
  distance=distance.distance??distance
  const limb=distance===3,below=distance==='below'
  const camera=detailView(tree,limb?'limb':'twig',{},below?.75:distance)
  if(below){
    const q=new Quaternion().fromArray(tree.packets,camera.packet*12+4)
    camera.eye.set(.21,.32,-1).applyQuaternion(q).setLength(.75).add(camera.target)
  }
  const weights=selected(tree,camera,w/h)
  camera.target.divideScalar(1.08);camera.eye.divideScalar(1.08)
  const draw=raster(w,h,camera,sun,shade,aa)
  draw.level=level;draw.weights=weights;draw.eye=camera.eye
  if(limb||context)bough(draw,tree,camera,w/h)
  else spray(draw,tree,camera.packet,xyz(tree.packets,camera.packet*12).distanceTo(camera.eye)*1.08)
  return draw.finish()
}

export function sheet(file,read,options={}){
  const {width:w=768,height:h=432,aa=2}=options
  const views=options.views??[.3,1,3,'below']
  const W=views.length*(w+4)-4,H=4*(h+4)-4,out=new Uint8Array(3*W*H).fill(28)
  for(const [row,kind] of ['oak','beech','lime','hornbeam'].entries()){
    const tree=read(kind)
    for(const [column,d] of views.entries()){
      const pixels=preview(tree,d,w,h,aa,options.context)
      for(let y=0;y<h;y++)out.set(pixels.subarray(3*y*w,3*(y+1)*w),3*((row*(h+4)+y)*W+column*(w+4)))
    }
    console.log(kind,tree.seed,'packet',detailView(tree,'twig').packet)
  }
  mkdirSync(dirname(file),{recursive:true})
  png(file,W,H,out)
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const args=process.argv.slice(2),file=args.find(a=>!a.startsWith('--'))??'test-results/shoots.png'
  const pair=args.includes('--levels')?{width:456,height:252,views:[.3,2,5].map(level=>({distance:.52,level}))}:{}
  sheet(file,kind=>growCanopy(kind,{seed:seedsOf[kind][0]}),{...pair,context:args.includes('--context')})
}
