// All visible axes, in growth metres. Run with
// node --max-old-space-size=2500 scripts/canopy-branches.mjs [oak|beech|lime|hornbeam] [--lab]
import {pathToFileURL} from 'node:url'
import {seedsOf} from '../src/canopy/oaks.js'
import {growCanopy,heightAt} from '../src/canopy/tree.js'
import {branches} from '../src/canopy/wood.js'
import {bendSpan,contact,solidWood} from '../src/canopy/clearance.js'
import {habits} from '../src/canopy/habits.js'
import {shootFrames,solidsNear,shootsClear,socketSize,clearReturn} from '../src/canopy/sprays.js'
const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const degrees=(a,b,c,d)=>{
  const dot=(b.x-a.x)*(d.x-c.x)+(b.y-a.y)*(d.y-c.y)+(b.z-a.z)*(d.z-c.z)
  return Math.acos(Math.max(-1,Math.min(1,dot/(length(a,b)*length(c,d)))))*180/Math.PI
}
// The finest supports have extra bud rings between growth nodes. Check
// their actual drawn segments, in addition to the growth skeleton.
function supports(data,wood){
  let tubeTurn=0,tubeK=0,tubeHits=0,longRuns=0,straight=0,span=0
  let root,previous
  for(let i=0;i<data.length;i+=12){
    const a={x:data[i],y:data[i+1],z:data[i+2]},r=data[i+7]
    const b={x:data[i+4],y:data[i+5],z:data[i+6]}
    const first=data[i+11]<0
    if(first){
      root=a
      span=0
    }else{
      const angle=degrees(previous,a,a,b)
      tubeTurn=Math.max(tubeTurn,angle)
      tubeK=Math.max(tubeK,angle*Math.PI/180*data[i+3]*2/(length(previous,a)+length(a,b)))
    }
    for(const v of wood.nearby(a,b,r)){
      if(!contact(a,b,v,r))continue
      if(first&&contact(a,a,v,r)&&!contact(b,b,v,r))continue
      tubeHits++
      break
    }
    previous=a
    span+=length(a,b)
    if((i+12===data.length||data[i+23]<0)&&span>.32){
      longRuns++
      if(span<1.002*length(root,b))straight++
    }
  }
  return {tubeTurn,tubeK,tubeHits,longRuns,straight}
}

export function branchMeasures({kind,nodes:N,wood:levels}){
  let live=0,joints=0,turn=0,curvature=0,fold=0,ratio=1,forks=0,bearing=0,reach=0
  let long=0,longest=0,crossings=0
  const wood=solidWood(N)
  const support=new Float32Array(N.length),axes=branches(N)
  // Accumulate the longest path still carried by each living joint.
  for(let i=axes.length-1;i>=0;i--){
    const {line,parent}=axes[i],end=N[line.at(-1)]
    if(end.dead)continue
    live++
    if(line.length<2)continue
    const first=N[line[1]]
    // The first segment approximates the insertion tangent.
    if(parent&&!parent.order&&parent.parent>=0&&!first.sprout){
      const theta=degrees(N[parent.parent],parent,parent,first)
      bearing+=theta
      forks++
    }
    for(let k=line.length-1;k>=1;k--){
      const n=N[line[k]],p=N[n.parent],l=length(p,n)
      support[n.parent]=Math.max(support[n.parent],support[line[k]]+l)
      if(!n.order)continue
      if(n.radius>habits[kind].tip+.0115*support[line[k]]**1.5+1e-5)reach++
      if(n.radius<.012&&l>.48){long++;longest=Math.max(longest,l)}
      // Begin after the lateral insertion. A basal shoot first travels
      // along a root, then emerges above ground at the next node.
      if(n.sprout&&k===1)continue
      if(!wood.fixed[line[k]])for(const v of wood.nearby(p,n,n.radius)){
        if(!contact(p,n,v,n.radius))continue
        if(wood.fixed[n.parent]&&contact(p,p,v,n.radius)&&!contact(n,n,v,n.radius))continue
        crossings++
        break
      }
      let arc=l
      const limit=bendSpan(n.radius)
      for(let j=k+1;j<line.length;j++){
        const a=N[line[j-1]],b=N[line[j]],v=length(a,b)
        arc+=v
        if(j===k+1){
          joints++
          const t=degrees(p,n,a,b)
          const s=t*Math.PI/180*n.radius*2/(l+v)
          curvature=Math.max(curvature,s)
          turn=Math.max(turn,t)
        }
        if(arc>limit)break
        const theta=degrees(p,n,a,b)
        fold=Math.max(fold,theta)
        ratio=Math.max(ratio,arc/length(p,b))
      }
    }
  }
  return {live,joints,turn,curvature,fold,ratio,forks,angle:bearing/Math.max(1,forks),reach,long,longest,crossings,...supports(levels[0].twigs,wood)}
}

// Test the final, transformed axes. Count the newly grown laterals separately.
export function sprayMeasures({nodes,kind,wood,packets,count}){
  const grid=solidWood(nodes),frames=shootFrames(kind)
  const {sockets,spurs}=wood[0]
  let blocked=0,segments=0,chords=0,held=0,shortened=0,cut=0
  for(const side of [false,true]){
    const source=side?spurs:packets,pose=side?spurs:sockets,n=side?spurs.length/12:count
    for(let i=0;i<n;i++){
      const j=12*i,k=side?j:i*socketSize,scale=source[j+3],amount=side?0:pose[k+3]
      const a={x:pose[k],y:pose[k+1],z:pose[k+2]},q=pose.subarray(k+4,k+8)
      const frame=frames[source[j+8]],{axes,reach}=frame
      segments+=axes.length/12-frame.chords
      chords+=frame.chords
      if(amount>.10)shortened++
      cut+=amount
      const near=solidsNear(grid,a,reach*scale)
      if(!shootsClear(axes,a,q,scale,amount,near))blocked++
      if(side)continue
      if(pose[k+9])held++
      else if(q.some((x,l)=>x!==source[j+4+l])||!clearReturn(grid,frame,a,q,scale,amount,source,j))blocked++
    }
  }
  return {sprays:count,laterals:spurs.length/12,segments,chords,held,blocked,shortened,meanCut:cut/Math.max(1,count)}
}

export function soundBends(kind,m){
  const limit={oak:.066,beech:.043,lime:.051,hornbeam:.051}
  return !m.crossings&&!m.tubeHits&&!m.reach&&m.turn<36&&m.tubeTurn<36&&
    Math.max(m.curvature,m.tubeK)<limit[kind]&&m.fold<120&&m.ratio<1.30
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const args=process.argv.slice(2),kinds=args.filter(k=>k!=='--lab')
  const check=(kind,seed,habit,age=1,label='open')=>{
    const tree=growCanopy(kind,{seed,habit,age,height:heightAt(age)})
    const m={...branchMeasures(tree),...sprayMeasures(tree)}
    console.log(kind,seed,label,JSON.stringify(m,(_,v)=>typeof v==='number'?+v.toFixed(5):v))
    if(!soundBends(kind,m)||m.blocked)process.exitCode=1
  }
  if(!args.length)kinds.push(...Object.keys(seedsOf))
  for(const kind of kinds)for(const seed of seedsOf[kind])check(kind,seed)
  if(args.includes('--lab')){
    const {stand,row,regeneration,seedling,fringe,mantle}=await import('../lab/stands.js')
    stand.forEach((habit,i)=>check('beech',seedsOf.beech[i],habit,1,'wood'))
    row.forEach((habit,i)=>check('lime',seedsOf.lime[i],habit,1,'avenue'))
    regeneration.forEach((habit,i)=>check('beech',seedsOf.beech[[1,3,2][i]],habit,.3,'young'))
    check('beech',seedsOf.beech[2],seedling,.3,'seedling')
    for(const seed of seedsOf.beech.slice(0,2))check('beech',seed,fringe,.3,'edge')
    check('beech',seedsOf.beech[0],mantle,1,'mantle')
  }
}
