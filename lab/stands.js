import {seedsOf} from '../src/canopy/oaks.js'

// How trees stand changes how they grow. These go into the habit of a place.

// A beech among its like, after Stefancik (Journal of Forest Science 63, 2017):
// at 93 years 38 to 44 cm thick, 32 to 34 m high, with a crown 6 to 8.5 m wide
// that takes up half of the height.
const beech=(stem,reach,girth,lean,full=.5,o={})=>({girth,burls:.3,taper:.24,full,sag:.02,lonely:.15,clearance:.05,sparse:2.5,shade:.035,plan:{stem,lower:0,forkSpan:0,bole:.14,reach,rim:-1.1,climb:1.3,middle:.48,leader:[.78,.88],limbs:[10,13],clumps:20,inner:5,cloud:.125,spread:.25,flat:.85,long:1.15,gap:.12,layers:.35,skirt:.03,lean,kink:.3,lopsided:.18,sweep:.4,fill:6,...o},forms:[null]})
// Two of the five stand one class lower, thin and with little light.
export const stand=[beech(.78,.20,.0125,.4),beech(.70,.23,.0150,.7,.6),beech(.84,.18,.0108,.3),beech(.74,.21,.0135,.6),beech(.62,.15,.0078,.9,.3,{limbs:[7,9],clumps:12,fill:2,leader:[.66,.76]})]

// Limes of an old avenue. They were planted together, but no two had the same
// luck: girth, lean, the height of the first fork and the shoots at the foot.
const lime=(girth,bole,lean,sprouts,o)=>({girth,burls:.25,taper:.14,sprouts,forms:[null],
  plan:{bole,lean,climb:.54,limbs:[10,12],forkSpan:.232,lower:3,lowerRange:bole>.23?[.3,.38]:[.255,.345],
    gap:.26,middle:.392,clumps:35,inner:7,flat:.93,long:1.04,along:.86,rim:-.83,skirt:.017,cloud:.115,spread:.25,...o}})
export const row=[lime(.0215,.20,.5,8,{fill:9,inner:5}),lime(.0265,.15,.9,0,{kink:.9}),
  lime(.0185,.29,.7,13,{reach:.38,kink:.5,lower:4,lowerRange:[.275,.39]}),
  lime(.0240,.18,1.1,4,{lopsided:.18}),lime(.0205,.25,.3,0,{leader:[.66,.76],fill:9,inner:5})]

// A leader in a gap, a leaning tree suppressed under its neighbours and a
// low fork. Flat side buds carry the two rows of leaves on each beech spray.
const young=(plan,extra)=>({girth:.016,taper:.2,full:.07,large:1.55,level:.07,flat:.7,lonely:.1,clearance:.05,sparse:3,
  plan:{stem:.06,lower:0,forkSpan:0,kink:.4,climb:.14,inner:1,cloud:.14,flat:.27,long:1.4,layers:.3,gap:.18,rim:-1.1,along:.8,fill:3,...plan},
  forms:[null],...extra})
export const waiting=young({stem:.03,bole:.13,reach:.27,limbs:[10,13],clumps:15,leader:[.92,.98],lean:.28})
export const regeneration=[waiting,
  young({bole:.23,reach:.4,limbs:[8,10],clumps:21,leader:[.8,.88],lean:3.8,lopsided:.32,flat:.24},{large:1.72,girth:.014}),
  young({stem:.035,bole:.09,reach:.34,limbs:[8,10],clumps:13,leader:[.52,.62],lean:1.28,kink:.8,climb:.52,rim:-1.25},{girth:.019,full:.083})]
export const seedling={...regeneration[2],full:.0025,large:6.8,girth:.014}
// The rim of a wood keeps its leaves down to the ground.
export const mantle={girth:.02,full:.7,plan:{bole:.03,middle:.29,rim:-1.35,reach:.38},forms:[null]}

// Light reaches a young tree at the edge from the side. It can keep even
// the branches just above the grass, long after an interior tree sheds them.
export const fringe={girth:.019,full:.195,large:1.55,base:.02,sag:.015,clearance:.085,lonely:.16,sparse:2.5,
  plan:{bole:.033,forkSpan:.23,limbs:[9,11],leader:[.5,.65],climb:.14,lower:6,lowerRange:[.085,.15],rim:-1.35,
    middle:.237,reach:.46,clumps:25,inner:4,cloud:.145,flat:.82,along:.8,gap:.26,skirt:.022},forms:[null]}

// Keep the fixed camera views and placements available to CPU checks too.
function stream(s){return ()=>(s=Math.imul(s,48271)%2147483647,(s&0x7fffffff)/2147483647)}
// Check the small disk in squared metres. Testing a new stem against
// every existing one with hypot accounts for most of the opening layout.
function occupied(list,x,z,apart,young=apart){
  for(const p of list){
    const dx=p.at[0]-x
    if(Math.abs(dx)>=apart)continue
    const dz=p.at[2]-z,r=p.habit===seedling?young:apart
    if(dx*dx+dz*dz<r*r)return true
  }
  return false
}

export function places({kind='oak',age=1,first=0,scene:where='one',turn=0}={}){
  const seeds=seedsOf[kind],seed=seeds[first],out=[],r=stream(7)
  // One form for each seed, or every pair of the two would have to grow.
  const forms={wood:stand,avenue:row}[where],form=(seed,age)=>forms&&age===1?{habit:forms[seeds.indexOf(seed)%forms.length]}:{}
  const add=(x,z,o={})=>{const at=seeds[(first+out.length)%5];out.push({...form(o.seed??at,o.age??age),...place(x,z,at,o)})}
  const place=(x,z,at,o)=>({at:[x,0,z],kind,seed:at,age,turn:r()*6.28,scale:.85+.3*r(),tall:.94+.12*r(),tone:.92+.16*r(),warm:r()*.9,...o})
  const spread=(count,wide,deep,apart,o)=>{for(let i=0,n=0;n<count&&i<9000;i++){const x=(r()-.5)*wide,z=(r()-.5)*deep;if(Math.abs(x)<apart*.32||occupied(out,x,z,apart))continue;add(x,z,o?.());n++}}
  if(where==='one')add(0,0,{seed,turn,scale:1.08,tall:1,tone:1,warm:.2})
  if(where==='ages')for(const [i,[x,age]] of [[-19,.3],[-5,.6],[15,1]].entries())add(x,0,{seed:seeds[(first+i)%5],age,scale:1,tall:1})
  if(where==='grove')spread(60,230,185,17)
  if(where==='avenue')for(let i=-9;i<10;i++)for(const s of [-1,1])add(s*(5.4+.3*r()),i*10.5+r(),{scale:.90+.16*r(),tall:.98+.14*r()})
  if(where==='wood'){
    spread(300,138,138,5.2,()=>({scale:.80+.32*r(),tall:.96+.1*r()}))
    for(let i=out.length-1;i>=0;i--)if(Math.hypot(out[i].at[0],out[i].at[2])>69)out.splice(i,1)
    if(kind==='beech'&&age===1){
      // A younger group on the sunward side. Its own random stream keeps
      // the rest of the wood fixed. The shorter beech at the centre lets
      // light through between two overhanging crowns.
      const glade=stream(55049820)
      for(const p of out){
        const [x,,z]=p.at
        if(Math.hypot(x+20,z-9)>=13)continue
        p.scale=.76+.31*glade();p.turn+=6.28*glade()
        if(Math.hypot(x+18,z-14)<2){p.scale=.71;p.turn=3.28}
      }
      // Close the largest openings without plugging the small gaps.
      for(const [x,z,i,scale,turn] of [[-9.5,15,2,.90,5.6],[-1.6,-45.9,1,1,4],[10.7,30.9,3,1,6],[29.8,34.1,0,1,2],[27.9,5,1,1,4]])
        out.push({at:[x,0,z],kind,age,seed:seeds[i],habit:stand[i],scale,tall:1,turn,tone:1,warm:.3})
    }
    // The next generation waits in their shade, in loose groups.
    for(let i=0,n=0;n<300&&i<2600;i++){
      const a=r()*6.283,d=66*Math.sqrt(r()),x=Math.sin(a)*d,z=Math.cos(a)*d
      if(Math.sin(x*.21+1)*Math.sin(z*.17+2)<-.15||Math.abs(x)<2.5&&z>0||occupied(out,x,z,1.3))continue
      const j=kind==='beech'?n%3:0
      add(x,z,{seed:kind==='beech'?seeds[[1,3,2][j]]:seed,age:.3,habit:regeneration[j],scale:.09+.50*r()**1.8});n++
    }
    if(kind==='beech'){
      const foot=stream(117)
      for(let i=0;i<32;i++){
        const x=foot()*32-14,z=foot()*29-7
        for(let k=0;k<2+i%4;k++){
          const a=foot()*6.283,d=foot()*1.25,u=x+Math.sin(a)*d,v=z+Math.cos(a)*d
          if(occupied(out,u,v,.86,.34))continue
          add(u,v,{seed:seeds[2],age:.3,habit:seedling,scale:.032+.056*foot(),tone:.91+.14*foot()})
        }
      }
    }
    // Leaves down to the ground close the rim.
    for(let i=0;i<74;i++){const a=(i+.6*r())*6.283/74,d=66+5*r();add(Math.sin(a)*d,Math.cos(a)*d,{seed:seeds[first],habit:mantle,scale:.45+.3*r(),sink:.5})}
  }
  if(where==='edge'){
    // The full beech domes need more space behind the front rank.
    const spacing=kind==='beech'&&age===1?9.5:5.5
    for(let i=0;i<46;i++)add(-52+i*2.35+r(),-11-(i%4)*spacing-3*r(),{scale:(i%4?.8:.62)+.3*r()})
    const front=out.filter((_,i)=>i%4===0)
    // A scalloped skirt of young trees. The shorter ones come forward.
    for(let i=0;i<64;i++){
      const x=-54+i*1.7+1.5*r(),back=r(),z=-6-5*back+1.25*Math.sin(i*.7)
      add(x,z,{seed:seeds[(first+i%2)%5],age:.3,habit:fringe,scale:.225+.235*back+.36*r()**1.5,tall:.8+.33*r(),sink:.61+.18*r()})
    }
    if(kind==='beech'&&age===1){
      // Some old trees stand proud of the edge. The youngest beeches
      // grow behind their stems or stay short beside the crowded roots.
      for(const p of front){
        p.at[0]+=1.1*Math.cos(p.turn)
        p.at[2]+=1.9+.68*Math.sin(1.7*p.turn)
      }
      for(const p of out){
        p.warm=Math.min(1,.08+1.05*p.warm)
        if(p.habit!==fringe)continue
        const x=p.at[0],nearest=front.reduce((a,b)=>Math.abs(a.at[0]-x)<Math.abs(b.at[0]-x)?a:b)
        const d=Math.abs(x-nearest.at[0]),gap=1.6+.7*nearest.scale
        if(d<gap)p.at[2]=nearest.at[2]-1.6-2*p.warm
        else{
          const k=Math.min(1,(d-gap)/2.3),f=k*k*(3-2*k)
          p.scale*=.48+.52*f
          p.tall*=.87+.13*f
        }
      }
    }
  }
  // Its rim is closed down to the ground.
  for(const p of out)if(p.sink)p.at[1]=-p.sink*p.scale/.6
  return out
}
// Three uneven ridges at different distances. Low trees break the fringe,
// taller neighbours behind them meet the sky. Each crown is a measured
// tree profile, long gaps and local changes in height run across the rows.
export function ridge(wood=false){
  const r=stream(11),out=[]
  for(let layer=0;layer<3;layer++){
    const n=(wood?[135,158,168]:[208,194,225])[layer]
    for(let i=0;i<n;i++){
      const a=(i+.85*r())*2*Math.PI/n
      const group=.5*Math.sin(5*a+1.3*Math.sin(3*a)+layer)+.32*Math.cos(13*a+layer*.6)+.18*Math.sin(31*a)
      if(layer<2&&group<-.35&&r()<.32)continue
      const d=(wood?[116,145,192]:[248,307,413])[layer]+(wood?.32:1)*(18*Math.sin(3*a+.6)+10*Math.sin(8*a)+16*r())
      const low=!layer&&r()<.53,tower=layer>0&&r()<(wood?.64:.12)
      const scale=([.66,1.02,1.36][layer]+.24*group+.49*(r()-.5))*(low?.86:tower?(wood?.86:.66):1)
      const y=(low?-4.1:tower?-3.8:layer===0?-3.5:-2.3)*scale
      out.push({at:[Math.sin(a)*d,y,Math.cos(a)*d],layer,shape:low?'low':tower?'stand':'open',
        view:r(),scale,tall:.86+.31*r(),tone:.76+.39*r(),warm:r(),flip:r()<.5?-1:1})
    }
  }
  return out
}
// The wood goes on behind its near part.
export function deeper(list){
  const r=stream(23),tall=list.filter(p=>!p.habit||stand.includes(p.habit)),out=[]
  for(let i=0;i<4000&&out.length<230;i++){
    const a=r()*6.2832,d=72+30*r(),x=Math.sin(a)*d,z=Math.cos(a)*d
    if(occupied(out,x,z,5.4))continue
    const {kind,seed,age,habit}=tall[out.length%Math.min(5,tall.length)]
    out.push({at:[x,0,z],kind,seed,age,habit,turn:r()*6.28,scale:.8+.32*r(),tall:.96+.1*r(),tone:.85+.2*r(),warm:r()*.9})
  }
  return out
}
export {shade,lane} from './footprints.js'
// Keep the same 34 m patch. The library's geometry ends at 6.45 local
// metres. In the wood view the floor first appears about 7 m from the eye.
export function woodLitter(kind){
  return {size:[24,24],scale:34/24,bedType:'forest',quality:'high',seed:42,season:'winter',decay:.35,density:48,
    species:[kind==='lime'?'birch':kind]}
}
// Dense plantings share a shoot budget. The distant ring is already hazy
// and its trees overlap, so a chart may cover a little over one pixel per texel.
export function detail(scene,background=false){
  if(background)return {castShadow:false,budget:scene==='wood'?90000:60000,shootPixels:34,farAt:scene==='wood'?.82:.55}
  if(scene==='wood')return {shadowLayer:1,budget:270000,shootPixels:30}
  if(scene==='avenue'||scene==='grove'||scene==='edge')return {shadowLayer:1,budget:190000,shootPixels:27,autumnSpread:scene==='edge'?1:0}
  return {shadowLayer:1,budget:900000}
}
export const views={one:[3,1.7,33,0,7.8,0],ages:[-4,1.7,44,-6,7,0],grove:[0,1.7,70,0,7,0],avenue:[.5,1.7,44,0,5.2,0],wood:[1,1.7,20,3,4.8,0],edge:[6,1.7,27,-3,5.2,-8]}
