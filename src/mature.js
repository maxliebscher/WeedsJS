import {Color, Euler, Vector3} from 'three'
import {treeSkin} from './tree-skin.js'
import {stream, skeleton} from './branching.js'

// Median visible-band means of directional hemispherical reflectance
// and transmittance. Sample selection and proxies are listed in MATURE.md.
const optics={
  linden:[[.0596,.0979,.0466],[.0404,.0801,.0096]],
  oak:[[.047,.0685,.0422],[.0636,.1182,.0271]],
  beech:[[.0577,.0917,.0482],[.0679,.1266,.0231]],
  birch:[[.0617,.084,.0561],[.0331,.0635,.0119]],
  plane:[[.0684,.1176,.0499],[.0707,.1332,.0192]],
  horseChestnut:[[.0627,.0935,.053],[.0479,.0923,.0152]]
}

// Widths sampled along one side of the midrib. Lengths in metres.
const oval = [0,.62,.91,1,.95,.75,.45,0]
export const matureForms = {
  linden: {profile:'linden',cluster:2.23, layers:4.6, middleTint:[0.99, 0.96, 0.96], coverage:0.78, farTint:[1.03, 1.1, 1.29],
    floor:.19, scaffoldRise:1.26, relief:.016, spread:.34, leader:.42, rise:.09, crook:.23, girth:.023, leaf:[.07,.10,.9], outline:[0,.95,1,.94,.79,.55,.29,0], green:0x82aa40, bark:0x716352, skin:'furrows'},
  horseChestnut: {profile:'horseChestnut',candles:true,mass:1.55,cluster:2, layers:4.5, middleTint:[1.23, 1.12, 1.2], coverage:0.735, farTint:[1.27, 1.31, 1.57],
    floor:.15, scaffoldRise:.74, spread:.37, leader:.34, rise:.06, crook:.19, girth:.026, leaf:[.12,.19,.38], outline:[0,.28,.59,.9,1,.91,.65,0], fingers:5, green:0x548134, bark:0x746357, skin:'scales'},
  plane: {profile:'plane',seedBalls:true,arms:6,cluster:2.08, layers:6, middleTint:[1.19, 1.15, 1.21], coverage:0.82, farTint:[1.18, 1.23, 1.46],
    floor:.26, scaffoldRise:.69, mass:.46, spread:.48, leader:.37, rise:.07, crook:.31, girth:.028, leaf:[.12,.155,.98], outline:[0,.96,.58,1,.38,.49,.21,0], green:0x83954b, bark:0xab9e81, skin:'plates'},
  oak: {profile:'oak',mantle:true,cluster:1.87, layers:4, middleTint:[0.96, 0.93, 0.95], coverage:0.766, farTint:[0.95, 1.02, 1.19],
    floor:.16, scaffoldRise:.24, relief:.032, spread:.53, leader:.28, rise:.03, crook:.43, girth:.032, leaf:[.085,.135,.58], outline:[0,.55,.3,.81,.47,1,.61,.92,.54,.73,.32,.4,0], green:0x617c32, bark:0x665848, skin:'furrows'},
  birch: {profile:'birch',strand:1.54,cluster:2.29, layers:2.45, middleTint:[1.12, 1.08, 1.18], coverage:0.68, farTint:[1.26, 1.38, 1.82],
    floor:.23, scaffoldRise:.86, mass:1.04, spread:.215, leader:.78, rise:.13, crook:.22, girth:.014, drop:.92, leaf:[.04,.07,.8], outline:[0,.77,1,.87,.61,.42,.25,0], green:0x92b336, bark:0xd9d6c9, skin:'diamonds'},
  beech: {profile:'beech',tiers:.82,cluster:1.84, layers:3, middleTint:[1.11, 1.06, 1.15], coverage:0.713, farTint:[1.16, 1.22, 1.56],
    floor:.058, scaffoldRise:.88, mass:1.18, spread:.43, leader:.55, rise:.11, crook:.15, girth:.025, leaf:[.065,.10,.67], outline:oval, green:0x42692c, bark:0x8b8880, skin:'smooth'}
}

const V = Vector3, tau = Math.PI*2
// A scaffold can travel through empty space before it finds light.
// Break dormant buds along long runs, then size each section for both
// its terminal load and the longest lever downstream of its insertion.
function support(nodes,form,h){
  const step=form.step,leader=Math.ceil(form.leader/step)
  // Shed unsupported, shaded laterals below the live crown. Compact
  // once in growth order so both mesh builders see identical parents.
  const remap=new Int32Array(nodes.length)
  for(let i=nodes.length-1;i>leader;i--){
    const n=nodes[i]
    if(n.p.y<form.centre-form.crown[1]&&!n.kids.length&&n.radius<2*form.tip){
      const siblings=nodes[n.parent].kids
      siblings.splice(siblings.indexOf(i),1)
      n.shed=true
    }
  }
  let original=0
  for(let i=0;i<nodes.length;i++){
    const n=nodes[i]
    if(n.shed)continue
    remap[i]=original
    if(i)n.parent=remap[n.parent]
    nodes[original++]=n
  }
  nodes.length=original
  for(const n of nodes)n.kids=n.kids.map(k=>remap[k])
  for(let i=form.firstFork+1;i<original;i++){
    const n=nodes[i],parent=nodes[n.parent]
    n.span=parent.kids.length===1?(parent.span??0)+1:1
    const low=(n.p.y<h*.32||form.candles)&&!form.drop
    if(n.span<(low||form.mantle?2:3)||n.kids.length!==1)continue
    const next=nodes[n.kids[0]]
    if(!next.kids.length)continue
    const side=i%2?1:-1
    const dir=new V(-side*n.dir.z,low?1.18:.42-(form.drop??0)*.35,side*n.dir.x)
    dir.addScaledVector(n.dir,.36).normalize()
    const p=n.p.clone().addScaledVector(dir,step*(low?1.9:1.35))
    n.kids.push(nodes.push({parent:i,p,dir,kids:[],spent:n.spent,lateral:low})-1)
  }
  // Each living tip receives an equal share of the leaf cohorts.
  const pipe=new Float64Array(nodes.length)
  for(let i=nodes.length-1;i>=0;i--){
    const n=nodes[i]
    n.reach=0
    for(const k of n.kids){
      pipe[i]+=pipe[k]*1.02
      n.reach=Math.max(n.reach,nodes[k].reach)
    }
    if(!n.kids.length)pipe[i]=n.spent?.18:1
    if(i)n.reach+=n.p.distanceTo(nodes[n.parent].p)
  }
  const base=h*form.girth
  for(let i=nodes.length-1;i>=0;i--){
    const n=nodes[i],flow=base*(pipe[i]/pipe[0])**(1/2.3)
    const lever=i>form.firstFork?n.reach*(n.lateral?.044:form.drop?.013:.0145):0
    n.radius=Math.hypot(flow,lever)
    for(const k of n.kids)n.radius=Math.max(n.radius,nodes[k].radius*1.002)
  }
}

function framework(f,h,r,shape,wind,neighbours) {
  const clipped=shape==='clipped', poll=shape==='pollard'
  // One history per tree. Consume the same stream for every season.
  const trained=f.lift>=.22*h
  const history=shape==='natural'&&!trained?f.history:-1
  const floor=poll?.52:Math.max((f.floor??.18)*(history===1?.59:1),f.lift/h)
  const width=h*(poll?.29:clipped?.26:f.spread), centre=h*(poll?.76:(1+floor)*.5)
  const depth=h*(poll?.21:(1-floor)*.49), lean=r.range(-.08,.08)*(trained?.25:1)
  const gap=r()*tau, openness=r.range(.04,.31)
  const sign=Math.cos(gap)<0?-1:1
  const split=history===1,broken=history===3,slender=history===0
  const form={...f, crown:[width,depth,width], centre, trunk:h*.21,
    leader:h*(poll?.52:Math.max(slender?.68:broken?.32:f.leader,floor+.12)), step:h*.028, reach:h*.14, kill:h*.043,
    firstFork:poll?17:Math.max(2,Math.round(floor/.028)), scaffoldRise:poll?2.3:f.scaffoldRise, points:1550, up:poll?.23:f.rise, tip:.012,
    scaffold(dir,i){
      if(split&&i>=7)dir.set(i===7?-.65:.65,1,dir.z*.2).normalize()
    },
    target(u,lump) {
      const t=centre+depth*u.y*(u.y<0?.91:1)
      const w=width*(clipped?1/Math.max(.7,Math.abs(u.x),Math.abs(u.z),Math.abs(u.y)):lump*(1-.18*u.y))
      const gapScale=1-(f.drop?.45:1)*openness*Math.pow(Math.max(0,Math.cos(Math.atan2(u.z,u.x)-gap)),8)
      const p=new V(u.x*w*gapScale,t,u.z*w*gapScale)
      if(history>=0){
        const side=u.x*sign,top=(u.y+1)*.5
        // A missing lateral wedge, a leader lost above the scaffold,
        // two competing leaders or a narrow dominant axis.
        const notch=Math.exp(-((u.y+.1)**2)*13)*Math.max(0,side)
        p.x*=slender?.61:split?.9:1
        if(slender)p.z*=.78
        if(broken){
          p.y-=depth*Math.max(0,u.y)*(.63-.39*side)
          p.x+=sign*width*top*.34
        }else if(split){
          p.x+=Math.tanh(u.x*8)*width*top*.27
          p.y-=depth*.56*Math.exp(-32*u.x*u.x)*top
        }else if(history===4){
          p.x+=sign*width*(.72*top-.4*side)
          p.y-=depth*.46*Math.max(0,-side)
        }else{
          p.x*=1-(f.drop?.18:.88)*notch
          p.y+=depth*.24*side
        }
      }
      if(clipped)p.y=centre+depth*Math.max(-1,Math.min(1,u.y*1.35))
      for(const [x,z,radius] of neighbours){
        const d=Math.hypot(p.x-x,p.z-z)||.001, overlap=Math.max(0,radius-d)
        p.x+=(p.x-x)*overlap/d;p.z+=(p.z-z)*overlap/d
      }
      return p.addScaledVector(new V(wind[0]+lean,0,wind[1]),t*t/h)
    }}
  // Guide the extension before competing for the next light target.
  // Bending an entire chain afterwards would lift the crown past its
  // intended height and pull shoots out of neighbouring foliage.
  if(f.tiers)form.guide=(dir,parent)=>{
    dir.addScaledVector(parent.dir,.25)
    const outward=new V(parent.p.x,0,parent.p.z).normalize()
    const radial=dir.dot(outward)
    if(radial<-.12)dir.addScaledVector(outward,-.12-radial)
    dir.y=Math.max(.12,dir.y)
    dir.normalize()
  }
  const nodes=skeleton(form,r,h*f.girth*.69), tips=[]
  const raised=nodes[0].p.y>-.1
  if(trained){
    // Training favours a vertical stem. Translate each section of the
    // scaffold with its parent and retain the original wind bias above.
    const delta=nodes[form.firstFork].p.clone().setY(0).multiplyScalar(-.79)
    for(const [i,n] of nodes.entries()){
      n.p.addScaledVector(delta,Math.min(1,i/form.firstFork))
      if(i)n.dir.subVectors(n.p,nodes[n.parent].p).normalize()
    }
  }
  if(f.strand){
    for(let i=form.firstFork+1;i<nodes.length;i++){
      const n=nodes[i]
      if(n.dir.y<.08){
        n.dir.y=.06+.31*Math.abs(n.dir.y)
        n.dir.normalize()
      }
      n.p.copy(nodes[n.parent].p).addScaledVector(n.dir,form.step)
    }
  }
  if(broken){
    // Leave the snapped axis and its laterals as bare wood.
    const tip=nodes[Math.ceil(form.leader/form.step)]
    tip.spent=true
    for(const n of nodes)if(nodes[n.parent]?.spent)n.spent=true
  }
  support(nodes,form,h)
  if(poll){
    // Repeated cutting leaves a swollen head under the new rods.
    for(let i=16;i<=19;i++)nodes[i].radius*=i===17||i===18?1.52:1.16
  }
  for(const n of nodes){
    if(!n.spent && !n.kids.length && (f.mantle||n.p.y>h*(floor-.045) && (!poll||n.p.y>h*.54))) tips.push(n)
  }
  // Retain attachment sites along living limbs before adding roots
  // and dead wood. Young pendulous shoots grow behind the tip too.
  const bearers=nodes.filter((n,i)=>i>form.firstFork&&!n.spent&&
    n.p.y>h*floor&&n.radius<h*f.girth*.43)
  // Buttresses and shaded, spent shoots do not feed the live pipes.
  function extend(parent,dir,length,radius){
    const p=nodes[parent].p.clone().addScaledVector(dir,length)
    return nodes.push({parent,p,dir,radius,kids:[]})-1
  }
  const roots=f.rootOffsets?.length??Math.floor(r.range(4,8)),phase=r()*tau
  const foot=nodes[1].p,base=h*f.girth
  nodes[0].p.y=-base*.7
  foot.y=base*.69
  if(raised)for(const i of [1,2])nodes[i].dir.subVectors(nodes[i].p,nodes[i-1].p).normalize()
  f.buttresses=[]
  for(let i=0;i<roots;i++){
    const a=phase+i*tau/roots+r.range(-.16,.16)
    const length=base*r.range(3.35,5.75),offset=f.rootOffsets?.[i]??0
    const bend=r.range(-.48,.48),shoulder=r.range(.6,1.2)
    f.buttresses.push({a,shoulder,length,offset})
    let at=1
    const sink=r.range(-.23,-.08)
    for(const [t,y,w] of [[.36,shoulder*.24,.44],[.57,-.024,.265],[.79,sink,.17],[1,-.28,.07]]){
      const theta=a+bend*Math.sin((t-.35)*4)
      const target=new V(foot.x+Math.cos(theta)*length*t,base*y+offset*t,foot.z+Math.sin(theta)*length*t)
      const d=target.sub(nodes[at].p)
      const distance=d.length()
      at=extend(at,d.normalize(),distance,w*base)
      nodes[at].root=true
    }
    const turn=a-Math.sign(bend)*r.range(.48,1.14)
    for(let j=0,from=at-2;j<3;j++){
      const d=new V(Math.cos(turn+j*bend),0,Math.sin(turn+j*bend))
      const step=length*r.range(.12,.21)
      d.y=(offset-base*(.035+.09*j)-nodes[from].p.y)/step
      from=extend(from,d.normalize(),step/Math.hypot(d.x,d.z),base*(.16-.058*j))
      nodes[from].rootBranch=true
    }
  }
  nodes.slice(0,350).forEach((n,i)=>{
    if(n.p.y<h*.22||r()>.19)return
    const d=new V(r()-.5,-r()*.5,r()-.5).normalize()
    const fork=extend(i,d,.46,.017)
    extend(fork,d,.32,.003)
    extend(fork,d.clone().add(new V(.3,.4,0)).normalize(),.19,.002)
  })
  return {nodes,tips,bearers,centre,width,depth}
}

function spray(f,r,season,variant){
  const position=[],color=[],index=[],blades=[],wood=new Color(f.drop?0x6a5436:f.bark), fingers=f.fingers??1
  function vertex(p,c){
    position.push(...p.toArray());color.push(...c.toArray())
    return position.length/3-1
  }
  function rod(a,b,w){
    const x=new V().subVectors(b,a).normalize(),z=new V(0,0,1).cross(x).normalize()
    // Seat both ends inside the adjoining wood or blade.
    a=a.clone().addScaledVector(x,-w)
    b=b.clone().addScaledVector(x,w)
    x.cross(z)
    const start=position.length/3
    for(let i=0;i<3;i++){
      const d=x.clone().multiplyScalar(Math.cos(i*tau/3)).addScaledVector(z,Math.sin(i*tau/3))
      const j=vertex(a.clone().addScaledVector(d,w),wood), k=start+2*((i+1)%3)
      vertex(b.clone().addScaledVector(d,w*.66),wood)
      index.push(j,k,k+1,j,k+1,j+1)
    }
  }
  // Every internode ends at a bud. The same ordered segments supply
  // winter ribbons, woody cylinders and the summer petiole pivots.
  const paired=f.fingers>1,axis=[new V()],buds=[]
  const vigour=Math.min(1,55/f.age),phase=r()*tau
  const sag=(f.drop??0)*.32+(1-vigour)*.15
  if(f.strand){
    // Alternating buds on one slender whip. The initial deflection
    // decays as the shoot turns under its own weight.
    const length=f.strand*(.32+.68*variant/7)
    for(let i=0;i<32;i++){
      const t=i/32,a=phase+i*2.52
      const step=length*(1.3-.6*t)/32
      const bend=(.46+.18*variant)*Math.exp(-(3+variant%4)*t)+.19*Math.sin(t*8+phase)
      const dir=new V(bend+.12*Math.cos(a),1,.16*Math.sin(a)).normalize()
      const next=axis[i].clone().addScaledVector(dir,step)
      rod(axis[i],next,.0036-.0026*t)
      axis.push(next)
      buds.push([next,a])
    }
    // Small forks turn down independently on either side of the whip.
    for(let arm=0;arm<3;arm++){
      let p=axis[4+arm*7]
      for(let j=0;j<6;j++){
        const d=new V((arm%2?1:-1)*(.87-.12*j),.65+.1*j,.21*Math.cos(phase+j))
        const next=p.clone().addScaledVector(d,length*(.054-.004*j))
        rod(p,next,.002-.00024*j)
        p=next
      }
    }
  }else{
    for(let i=0;i<6;i++){
      const a=phase+i*(paired?Math.PI/2:2.55),step=.177-.012*i
      const next=axis[i].clone().add(new V(.024*Math.cos(a)+sag*i*.021+(f.drop??0)*.018*i,step,.025*Math.sin(a)))
      rod(axis[i],next,.0065-i*.00081)
      axis.push(next)
    }
    for(let arm=0;arm<(f.arms??4);arm++){
      const a=phase+(paired?(arm%2)*Math.PI+Math.floor(arm/2)*Math.PI/2:arm*2.52+(f.arms?r.range(-.39,.39):0))
      let p=axis[paired?2+2*Math.floor(arm/2):arm+1]
      const count=paired?4:8
      for(let i=0;i<count;i++){
        const bend=a+(i%2?-.22:.22)+r.range(-.17,.17)
        const length=(.68-.038*arm)*(1.32-.64*i/(count-1))/count
        const dir=new V(Math.cos(bend),.39+vigour*.4+(.76-sag)*i/count,Math.sin(bend)).normalize()
        const next=p.clone().addScaledVector(dir,length)
        rod(p,next,.004-.0027*i/count)
        const az=a+(paired?i*Math.PI/2:(i%2?1:-1)*1.12)+r.range(-.22,.22)
        buds.push([next,az])
        if(paired)buds.push([next,az+Math.PI])
        p=next
      }
    }
  }
  const armIndices=index.length,petioles=[]
  if(season!=='winter')for(const [p,a] of buds){
    const L=r.range(f.leaf[0],f.leaf[1])*(season==='spring'?.78:1)
    const origin=p.clone().add(new V(Math.cos(a),.3,Math.sin(a)).multiplyScalar(L*(fingers>1?.58:.24)))
    rod(p,origin,.00155)
    petioles.push(...index.splice(-18))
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
  index.splice(armIndices,0,...petioles)
  return {position,color,index,woodIndices:armIndices+petioles.length,blades}
}

export function growMatureTree(kind='linden',{seed=1,age=70,height=18*Math.sqrt(age/70),season='summer',shape='natural',wind=[0,0],neighbours=[],rootOffsets,moss=1,lift=0,form={}}={}){
  const history=stream(seed)
  history() // independent of the first draw used for lean
  const profile=form.profile??matureForms[kind]?.profile
  if(profile!==undefined&&!Object.hasOwn(optics,profile))throw new RangeError('Unknown mature profile')
  const f={history:Math.floor(5*history()),...matureForms[kind],...form,profile,optics:optics[profile],height,age,moss:Number(moss),rootOffsets,lift}, r=stream(seed)
  if(!(lift>=0&&lift<=height*.44&&f.moss>=0&&f.moss<=1)||rootOffsets&&(
    rootOffsets.length<3||rootOffsets.length>8||!rootOffsets.every(Number.isFinite)))throw new RangeError('Check root offsets, moss and crown lift')
  if(!['natural','pollard','clipped'].includes(shape)||!['spring','summer','autumn','winter'].includes(season))
    throw new RangeError('Unknown shape or season')
  if(!(height>0&&Number.isFinite(height)&&age>0&&Number.isFinite(age)))throw new RangeError('Check height and age')
  if(![f.spread,f.girth,f.leader,f.rise,f.crook,...(f.leaf??[]),...wind].every(Number.isFinite)
    ||!Number.isInteger(f.fingers??1)||(f.fingers??1)<1)throw new RangeError('Invalid mature form')
  if(!(f.spread>0&&f.girth>0&&f.leaf?.[1]>0&&f.leader>=.21&&f.outline?.length>=3))
    throw new RangeError('Incomplete mature form')
  const tuple=(a,n)=>Array.isArray(a)&&a.length===n&&Array.from(a).every(Number.isFinite)
  if(!Number.isFinite(seed)||!tuple(wind,2)||!Array.isArray(neighbours)||
    !neighbours.every(a=>tuple(a,3)&&a[2]>=0)||!tuple(f.leaf,3)||f.leaf.some(v=>v<=0)||f.leaf[0]>f.leaf[1]||
    !Array.from(f.outline).every(v=>Number.isFinite(v)&&v>=0)||
    ![f.green,f.bark,f.floor??0,f.drop??0,f.scaffoldRise??0,f.relief??0,f.tiers??0,f.strand??0,lift].every(Number.isFinite)||
    ![f.coverage??1,f.mass??1,f.cluster??1,f.layers??1].every(v=>Number.isFinite(v)&&v>0)||
    ![f.middleTint,f.farTint].every(a=>a===undefined||tuple(a,3))||
    (f.strand!==undefined&&(f.strand<.35||f.strand>3))||f.tiers<0||f.tiers>1||
    f.floor<0||f.floor>=1||f.leader>1)throw new RangeError('Invalid growth parameters')
  if(form.green!==undefined)f.optics=undefined
  f.girth*=Math.pow(age/70,.18)
  if(f.arms!==undefined&&(!Number.isInteger(f.arms)||f.arms<1||f.arms>6||f.fingers>1||f.strand))throw new RangeError("Invalid spray arms")
  const frame=framework(f,height,r,shape,wind,neighbours)
  const {nodes,tips,centre,width,depth}=frame
  if(!tips.length)throw new RangeError("No accessible buds in the crown")
  const twigs=Array.from({length:8},(_,i)=>spray(f,stream(seed+100+Math.floor(r()*1e6)),season,i))
  const instances=[], litter=[], count=Math.max(tips.length,Math.round(6950*(f.mass??1)*(height/18)**2*(width/(height*.34))**1.3*(.085/f.leaf[1])**1.35/(f.fingers??1)))
  const sites=frame.bearers,habit=stream(seed+842)
  for(let i=0;i<count;i++){
    const along=sites.length&&(f.strand||f.mantle&&i>=tips.length&&i%3!==0||f.candles&&i%3===1||f.tiers&&i%4===1)
    const n=along?sites[Math.floor((i*.61803398875%1)*sites.length)]:tips[i%tips.length]
    // Successive cohorts break bud along the terminal internode.
    const rank=Math.floor(i/tips.length),cohorts=Math.ceil(count/tips.length)
    const p=n.p.clone().lerp(nodes[n.parent].p,along?(i+.5)*.41421356237%1:.84*rank/cohorts)
    const d=new V(r()-.5,r()-.48,r()-.5).addScaledVector(n.dir,.48)
    if(f.drop)d.multiplyScalar(.75)
    d.y+=.14*Math.min(1,55/age)-(f.drop??0)-.12*rank/cohorts
    let variant=i%8
    if(f.strand){
      // A light terminal shoot rises. Older, longer whips hang more
      // steeply, with independent variation even on the same limb.
      const top=(p.y-centre)/depth
      variant=Math.floor(habit()*(top>.73?3:top>.54?6:8))
      const pitch=top>.73?habit.range(.12,1.19):
        Math.PI*.5+habit.range(.025,.96)+variant*.073
      d.y=Math.hypot(d.x,d.z)/Math.tan(pitch)
    }else if(f.tiers){
      d.y=d.y*(1-f.tiers)+.06
    }else if(f.candles){
      d.y=Math.abs(d.y)+.17
    }
    d.normalize()
    const outside=Math.hypot(p.x/width,(p.y-centre)/depth,p.z/width)
    const tint=new Color(season==='spring'?0x9fbe50:f.green)
    if(f.optics&&season!=='spring'){
      // Add the two scattering lobes before the material splits them.
      const [reflect,transmit]=f.optics
      tint.fromArray(reflect).add(new Color().fromArray(transmit))
    }
    const t=outside*.77+p.y/height*.35+r.range(-.19,.19)
    if(season==='autumn')tint.lerp(new Color(0xe4ae29),Math.min(1,Math.max(f.drop?.78:0,3*t-1.42))).lerp(new Color(0xb44516),Math.min(1,Math.max(0,3*t-2.7)))
    tint.multiplyScalar((.58+.67*p.y/height)*r.range(.78,1.3))
    instances.push([variant,p.x,p.y,p.z,Math.atan2(d.x,d.z),Math.acos(d.y),...tint.toArray()])
    if(i%12===0)litter.push({at:[p.x+d.x,0,p.z+d.z],kind,amount:season==='autumn'?90:season==='winter'?30:2})
  }
  // Sheltered pockets between adjacent buttresses, in local metres.
  const pockets=f.buttresses.map(({a,length,offset},i,roots)=>{
    const next=roots[(i+1)%roots.length],angle=(a+next.a+(i===roots.length-1?tau:0))*.5
    const radius=.37*Math.min(length,next.length)
    const at=[radius*Math.cos(angle),(offset+next.offset)*.18,radius*Math.sin(angle)]
    litter.push({at,kind,amount:season==='autumn'?36:9})
    return {at,radius:height*f.girth*.82,amount:.045}
  })
  // Spring panicles stand vertically above exposed terminal buds.
  // Position them after the seasonal growth stream so the frame stays
  // identical through leaf fall.
  const flowers=[]
  if(f.candles&&season==='spring'){
    const flower=stream(seed+319)
    for(let i=0;i<tips.length;i++){
      const [id,x,y,z,yaw,pitch]=instances[i]
      // The sixth internode ends at the terminal bud. Use its actual
      // endpoint, including the tilt of the supporting shoot.
      const p=new V().fromArray(twigs[id].position,5*18+3)
        .applyEuler(new Euler(pitch,yaw,0,'YXZ')).add(new V(x,y,z))
      if(Math.hypot(p.x/width,(p.y-centre)/depth,p.z/width)<.6||flower()>.87)continue
      flowers.push({p,length:flower.range(.22,.34),turn:tau*flower()})
    }
  }
  const fruit=[]
  if(f.seedBalls&&season!=='spring'){
    const set=stream(seed+591)
    for(const n of tips){
      if(set()>.43)continue
      fruit.push({p:n.p,length:set.range(.12,.24),radius:set.range(.015,.021)})
    }
  }
  const woodForm=f
  // Real-time groves never need to expand the high resolution skin.
  let wood
  function offlineWood(){
    if(wood)return wood
    const {points,normals,colors,faces}=treeSkin(nodes,f)
    wood={position:new Array(faces.length*3),color:new Array(faces.length*3),normal:new Array(faces.length*3)}
    faces.forEach((v,i)=>{
      points[v].toArray(wood.position,3*i)
      colors[v].toArray(wood.color,3*i)
      normals[v].toArray(wood.normal,3*i)
    })
    function ornament(p,n,c){
      wood.position.push(p.x,p.y,p.z)
      wood.normal.push(n.x,n.y,n.z)
      wood.color.push(c.r,c.g,c.b)
    }
    for(const flower of flowers)panicle(flower,4,ornament)
    for(const head of fruit)seedBall(head,8,ornament)
    return wood
  }
  const tree={kind,height,season,get wood(){return offlineWood()},twigs,instances,leafCount:season==='winter'?0:twigs[0].blades.length*count/(f.fingers??1),
    surface:{thickness:.00022,roughness:.49,translucency:f.optics?f.optics[1][1]/(f.optics[0][1]+f.optics[1][1]):.32,
      back:[1.18,1.12,1.4]},
    ground:{pockets,earth:{at:[0,0,0],radius:height*f.girth*3,amount:.74},litter}}
  // Keep the JSON export independent of Three and the distance renderer.
  frames.set(tree,{nodes,woodForm,tips,flowers,fruit})
  return tree
}

// Persistent spherical fruit heads on a thin stalk. One equatorial
// ring with radial normals keeps the silhouette small at tree scale.
export function seedBall({p,length,radius},sides,emit){
  const centre=p.clone().add(new V(0,-length,0)),brown=new Color(0x916437)
  const up=new V(0,1,0),down=new V(0,-1,0)
  const top=centre.clone().addScaledVector(up,radius),base=centre.clone().addScaledVector(down,radius)
  for(const axis of [new V(1,0,0),new V(0,0,1)]){
    const normal=axis.clone().cross(up)
    for(const [a,s] of [[p,1],[p,-1],[centre,1],[centre,1],[p,-1],[centre,-1]])
      emit(a.clone().addScaledVector(axis,s*.0016),normal,brown)
  }
  for(let i=0;i<sides;i++){
    const a=tau*i/sides,b=tau*(i+1)/sides
    const u=new V(Math.cos(a),0,Math.sin(a)),v=new V(Math.cos(b),0,Math.sin(b))
    const x=centre.clone().addScaledVector(u,radius),y=centre.clone().addScaledVector(v,radius)
    emit(x,u,brown);emit(top,up,brown);emit(y,v,brown)
    emit(x,u,brown);emit(y,v,brown);emit(base,down,brown)
  }
}

// Overlapping whorls narrow from the basal flowers to the terminal bud.
// The same triangles enter the offline export and the batched grove.
export function panicle({p,length,turn},whorls,emit){
  const n=new V(),c=new Color()
  for(let i=0;i<whorls;i++){
    const t=i/whorls,radius=length*(.215-.13*t)
    const apex=p.clone().setY(p.y+length*Math.min(1,t+1.6/whorls))
    const ring=[]
    for(let j=0;j<5;j++){
      const a=turn+j*tau/5+i*2.4
      ring.push(new V(p.x+radius*Math.cos(a),p.y+length*(t+.047*(j%2)),p.z+radius*Math.sin(a)))
    }
    for(let j=0;j<5;j++){
      const a=ring[j],b=ring[(j+1)%5]
      n.subVectors(a,p).setY(radius*.66).normalize()
      c.set(j===2?0xf9bd93:0xfff8de)
      emit(a,n,c);emit(apex,n,c);emit(b,n,c)
    }
  }
}

export const frames=new WeakMap()
