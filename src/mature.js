import {Color, Vector3} from 'three'
import {stream, skeleton, limbs} from './branching.js'

// Widths sampled along one side of the midrib. Lengths in metres.
const oval = [0,.62,.91,1,.95,.75,.45,0]
export const matureForms = {
  linden: {spread:.34, leader:.42, rise:.09, crook:.23, girth:.023, leaf:[.07,.10,.9], outline:[0,.95,1,.94,.79,.55,.29,0], green:0x82aa40, bark:0x716352, skin:'furrows'},
  horseChestnut: {spread:.39, leader:.34, rise:.06, crook:.19, girth:.026, leaf:[.12,.19,.38], outline:[0,.28,.59,.9,1,.91,.65,0], fingers:5, green:0x548134, bark:0x746357, skin:'scales'},
  plane: {spread:.41, leader:.37, rise:.07, crook:.31, girth:.028, leaf:[.13,.19,1.08], outline:[0,.96,.58,1,.38,.49,.21,0], green:0x779340, bark:0xab9e81, skin:'plates'},
  oak: {spread:.47, leader:.28, rise:.03, crook:.43, girth:.032, leaf:[.085,.135,.58], outline:[0,.55,.3,.81,.47,1,.61,.92,.54,.73,.32,.4,0], green:0x617c32, bark:0x665848, skin:'furrows'},
  birch: {spread:.23, leader:.78, rise:.13, crook:.22, girth:.014, drop:.92, leaf:[.04,.07,.8], outline:[0,.77,1,.87,.61,.42,.25,0], green:0x86a73f, bark:0xd9d6c9, skin:'diamonds'},
  beech: {spread:.4, leader:.55, rise:.06, crook:.21, girth:.025, leaf:[.065,.10,.67], outline:oval, green:0x658734, bark:0x8b8880, skin:'smooth'}
}

const V = Vector3, tau = Math.PI*2
function framework(f,h,r,shape,wind,neighbours) {
  const clipped=shape==='clipped', poll=shape==='pollard'
  const width=h*(poll?.29:clipped?.26:f.spread), centre=h*(poll?.76:.59)
  const depth=h*(poll?.21:.38), lean=r.range(-.08,.08)
  const form={...f, crown:[width,depth,width], centre, trunk:h*.21,
    leader:h*(poll?.52:f.leader), step:h*.028, reach:h*.14, kill:h*.043,
    firstFork:shape==="pollard"?17:7, points:1550, up:poll?.23:f.rise, tip:.012,
    target(u,lump) {
      const t=centre+depth*u.y*(u.y<0?.91:1)
      const w=width*(clipped?1/Math.max(.7,Math.abs(u.x),Math.abs(u.z),Math.abs(u.y)):lump*(1-.18*u.y))
      const p=new V(u.x*w,t,u.z*w)
      if(clipped)p.y=centre+depth*Math.max(-1,Math.min(1,u.y*1.35))
      for(const [x,z,radius] of neighbours){
        const d=Math.hypot(p.x-x,p.z-z)||.001, overlap=Math.max(0,radius-d)
        p.x+=(p.x-x)*overlap/d;p.z+=(p.z-z)*overlap/d
      }
      return p.addScaledVector(new V(wind[0]+lean,0,wind[1]),t*t/h)
    }}
  const nodes=skeleton(form,r), tips=[]
  const scale=h*f.girth/nodes[0].radius
  if(poll){
    // Repeated cutting leaves a swollen head under the new rods.
    for(let i=16;i<=19;i++)nodes[i].radius*=i===17||i===18?1.52:1.16
  }
  for(const n of nodes){
    n.radius*=scale
    if(!n.kids.length && n.p.y>h*.21 && (!poll||n.p.y>h*.54)) tips.push(n)
  }
  // Buttresses and shaded, spent shoots do not feed the live pipes.
  function extend(parent,dir,length,radius){
    const p=nodes[parent].p.clone().addScaledVector(dir,length)
    return nodes.push({parent,p,dir,radius,kids:[]})-1
  }
  for(let i=0;i<8;i++){
    const a=i*.785+r.range(-.24,.24), dir=new V(Math.cos(a),-.4,Math.sin(a)).normalize()
    const base=extend(1,dir,h*.033,h*.011)
    extend(base,dir,h*r.range(.04,.08),.018)
  }
  nodes.slice(0,350).forEach((n,i)=>{
    if(n.p.y<h*.22||r()>.19)return
    const d=new V(r()-.5,-r()*.5,r()-.5).normalize()
    const fork=extend(i,d,.46,.017)
    extend(fork,d,.32,.003)
    extend(fork,d.clone().add(new V(.3,.4,0)),.19,.002)
  })
  return {nodes,tips,centre,width,depth}
}

function bark(f,n,o,u,flare){
  const a=tau*u,y=n.p.y, wave=Math.sin, q=wave(7*a+y)+.42*wave(13*a-2*y)
  const fork=n.kids.length>1?.09:0
  const p=n.p.clone().addScaledVector(o,n.radius*flare*(1+q*(.019+.1*Math.exp(-4*Math.max(y,0))+fork)))
  const drift=a+.042*wave(4*y+3*a)+.019*wave(9*y+13*a)+.006*wave(23*y-4*a)
  const run=.42*wave(33*drift+1.9*wave(8*a+2*y))+.22*wave(34*y+57*a+wave(77*a))+.34*wave(56*drift+3*y)+.26*wave(83*drift-8*y)+.15*wave(121*a+16*y)
  const wet=wave(a*11+.4*wave(2*y))>.83
  const patch=wave(9*a+3*y)+wave(15*y+5*a)+.45*wave(19*a-21*y)
  let relief=0, k=.94+.09*patch
  switch(f.skin){
    case 'smooth': if(wave(105*y+q)>.9&&patch>1)k*=.6; break
    case 'plates': k=patch>.7?1.52:patch<-.7?.55:1;relief=.003*k;break
    case 'diamonds': if(Math.abs(wave(7*a))+Math.abs(wave(y*6+q))<.32+Math.exp(-y))k=.046;relief=.004*k;break
    default: relief=.009*(f.skin==='scales'?patch:run);k*=Math.max(.18,.85+relief*48)
  }
  p.addScaledVector(o,relief*Math.min(1,n.radius*6))
  const color=new Color(f.bark).multiplyScalar(k*(wet?.74:1))
  color.lerp(new Color(0x596125),Math.min(.86,Math.max(0,-o.x+.18*patch-y*.38)))
  return {p,o,u,color:color.toArray()}
}

function spray(f,r,season){
  const position=[],color=[],index=[],blades=[],wood=new Color(f.bark), fingers=f.fingers??1
  function vertex(p,c){
    position.push(...p.toArray());color.push(...c.toArray())
    return position.length/3-1
  }
  function rod(a,b,w){
    const x=new V().subVectors(b,a).normalize(),z=new V(0,0,1).cross(x).normalize()
    x.cross(z)
    const start=position.length/3
    for(let i=0;i<3;i++){
      const d=x.clone().multiplyScalar(Math.cos(i*tau/3)).addScaledVector(z,Math.sin(i*tau/3))
      const j=vertex(a.clone().addScaledVector(d,w),wood), k=start+2*((i+1)%3)
      vertex(b.clone().addScaledVector(d,w*.66),wood)
      index.push(j,k,k+1,j,k+1,j+1)
    }
  }
  const tip=new V(.04,.86,0)
  rod(new V(),tip,.005)
  const woodIndices=18*5
  const arms=[]
  for(let i=0;i<4;i++){
    const a=1.58*i+r()*.6, base=tip.clone().multiplyScalar(.18*i+.1)
    const end=base.clone().add(new V(.43*Math.cos(a),r.range(.22,.46),.43*Math.sin(a)))
    rod(base,end,.003)
    arms.push([base,end])
  }
  if(season!=='winter')for(const [base,end] of arms)for(let i=0;i<8;i++){
    const p=base.clone().lerp(end,(i+1)/8), a=i*2.52+r()*.5
    const L=r.range(f.leaf[0],f.leaf[1])*(season==='spring'?.78:1)
    const origin=p.clone().add(new V(Math.cos(a),.3,Math.sin(a)).multiplyScalar(L*(fingers>1?.58:.24)))
    rod(p,origin,.0008)
    const c=new Color(r()<.012?0xd4b63f:0xffffff).multiplyScalar(r.range(.76,1.19))
    for(let j=0;j<fingers;j++){
      const angle=a+(j-(fingers-1)/2)*.61
      const d=new V(Math.cos(angle),r.range(-.36,.74),Math.sin(angle)).normalize()
      const x=new V(-Math.sin(angle),0,Math.cos(angle)), up=x.clone().cross(d)
      let last
      for(let k=0;k<f.outline.length;k++){
        const t=k/(f.outline.length-1)
        if(k===Math.floor(f.outline.length/2))blades.push(position.length/3)
        const m=origin.clone().addScaledVector(d,L*t).addScaledVector(up,L*t*(.24-.38*t))
        const b=vertex(m,c)
        for(const s of [-1,1]){
          const w=f.outline[k]*f.leaf[2]*L*.5*(r()<.006?.42:1)
          const edge=vertex(m.clone().addScaledVector(x,s*w).addScaledVector(up,w*.22),c)
          if(k){
            const prev=last+(s<0?1:2)
            if(k>1)index.push(...(s>0?[last,prev,b]:[last,b,prev]))
            if(t<1)index.push(...(s>0?[prev,edge,b]:[prev,b,edge]))
          }
        }
        last=b
      }
    }
  }
  return {position,color,index,woodIndices,blades}
}

export function growMatureTree(kind='linden',{seed=1,age=70,height=18*Math.sqrt(age/70),season='summer',shape='natural',wind=[0,0],neighbours=[],form={}}={}){
  const f={...matureForms[kind],...form}, r=stream(seed)
  if(!['natural','pollard','clipped'].includes(shape)||!['spring','summer','autumn','winter'].includes(season))
    throw new RangeError('Unknown shape or season')
  if(!(height>0&&Number.isFinite(height)&&age>0&&Number.isFinite(age)))throw new RangeError('Check height and age')
  if(![f.spread,f.girth,f.leader,f.rise,f.crook,...(f.leaf??[]),...wind].every(Number.isFinite)
    ||!Number.isInteger(f.fingers??1)||(f.fingers??1)<1)throw new RangeError('Invalid mature form')
  if(!(f.spread>0&&f.girth>0&&f.leaf?.[1]>0&&f.leader>=.21&&f.outline?.length>=3))
    throw new RangeError('Incomplete mature form')
  f.girth*=Math.pow(age/70,.18)
  const frame=framework(f,height,r,shape,wind,neighbours)
  const {nodes,tips,centre,width,depth}=frame
  if(!tips.length)throw new RangeError("No accessible buds in the crown")
  const twigs=Array.from({length:8},()=>spray(f,stream(seed+100+Math.floor(r()*1e6)),season))
  const instances=[], litter=[], count=Math.max(tips.length,Math.round(7420*(height/18)**2*(width/(height*.34))**1.3*(.085/f.leaf[1])**1.35/(f.fingers??1)))
  for(let i=0;i<count;i++){
    const n=tips[i%tips.length], p=n.p
    const d=new V(r()-.5,r()-.48,r()-.5).addScaledVector(n.dir,.34)
    d.y-=f.drop??0
    d.normalize()
    const outside=Math.hypot(p.x/width,(p.y-centre)/depth,p.z/width)
    const tint=new Color(season==='spring'?0x9fbe50:f.green)
    const t=outside*.77+p.y/height*.35+r.range(-.19,.19)
    if(season==='autumn')tint.lerp(new Color(0xe4ae29),Math.min(1,Math.max(0,3*t-1.42))).lerp(new Color(0xb44516),Math.min(1,Math.max(0,3*t-2.7)))
    tint.multiplyScalar((.58+.67*p.y/height)*r.range(.78,1.3))
    instances.push([i%8,p.x,p.y,p.z,Math.atan2(d.x,d.z),Math.acos(d.y),...tint.toArray()])
    if(i%12===0)litter.push({at:[p.x+d.x,0,p.z+d.z],kind,amount:season==='autumn'?90:season==='winter'?30:2})
  }
  const woodForm={...f,branchRatio:1.35,ridge:(...args)=>bark(f,...args),sides:n=>n.radius>.22?136:n.radius>.08?24:5}
  // Subdivide only the lower stem for centimetre-scale relief.
  const dense=subdivideStem(nodes,17)
  const g=limbs(dense,woodForm)
  const wood={position:Array.from(g.attributes.position.array),color:Array.from(g.attributes.color.array)}
  const tree={kind,height,season,wood,twigs,instances,leafCount:season==='winter'?0:32*count,
    surface:{thickness:.00022,roughness:.43,translucency:.32,back:[1.18,1.12,1.4]},
    ground:{earth:{at:[0,0,0],radius:height*f.girth*3,amount:.74},litter}}
  // Keep the JSON export independent of Three and the distance renderer.
  frames.set(tree,{nodes,woodForm,tips})
  return tree
}

export const frames=new WeakMap()

export function subdivideStem(nodes,steps){
  const dense=nodes.slice()
  for(let i=1;i<=7;i++){
    const a=nodes[i-1], b=nodes[i]
    let parent=i-1
    for(let j=1;j<steps;j++){
      const t=j/steps
      parent=dense.push({parent,p:a.p.clone().lerp(b.p,t),dir:a.dir.clone().lerp(b.dir,t).normalize(),
        radius:a.radius+(b.radius-a.radius)*t,kids:[]})-1
    }
    dense[i]={...b,parent}
  }
  return dense
}
