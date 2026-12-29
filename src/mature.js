import {Color, Vector3} from 'three'
import {stream, skeleton, limbs} from './branching.js'

// Widths sampled along one side of the midrib. Lengths in metres.
const oval = [0,.62,.91,1,.95,.75,.45,0]
export const matureForms = {
  linden: {spread:.34, leader:.42, rise:.09, crook:.23, girth:.023, leaf:[.07,.10,.9], outline:[0,.95,1,.94,.79,.55,.29,0], green:0x709539, bark:0x716352, skin:'furrows'},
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
    points:1550, up:poll?.23:f.rise, tip:.012,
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
  const run=wave(23*a+wave(4*y+a)+.5*wave(7*a-3*y)), wet=wave(a*11+wave(2*y))>.83
  const patch=wave(9*a+3*y)+wave(15*y+5*a)+.45*wave(19*a-21*y)
  let relief=0, k=.94+.09*patch
  switch(f.skin){
    case 'smooth': if(wave(105*y+q)>.9&&patch>1)k*=.6; break
    case 'plates': k=patch>.7?1.52:patch<-.7?.55:1;relief=.003*k;break
    case 'diamonds': if(Math.abs(wave(7*a))+Math.abs(wave(y*6+q))<.32+Math.exp(-y))k=.046;relief=.004*k;break
    default: relief=.008*(f.skin==='scales'?patch:run);k*=.85+relief*36
  }
  p.addScaledVector(o,relief*Math.min(1,n.radius*6))
  const color=new Color(f.bark).multiplyScalar(k*(wet?.74:1))
  color.lerp(new Color(0x596125),Math.min(.86,Math.max(0,-o.x+.18*patch-y*.38)))
  return {p,o,u,color:color.toArray()}
}
