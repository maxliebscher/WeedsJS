import {Euler,Vector3} from 'three'
import {leafyFrame} from '../src/mature.js'
import {bareShoots} from '../src/mature-distance.js'

// Aim at a real bud, not a detached display leaf. Prefer an exposed
// lower spray, with enough air in front to inspect the petiole.
function bladeView(tree,target,eye){
  const turn=new Euler(0,0,0,'YXZ'),p=new Vector3(),across=new Vector3(),axis=new Vector3()
  const at=new Vector3(),delta=new Vector3(),normal=new Vector3()
  let best=-Infinity
  const bare=tree.leafCount?null:bareShoots(tree)
  const {instances,woodForm:{outline,leaf}}=leafyFrame(tree),mid=Math.floor(outline.length/2)
  const sun=new Vector3(-41.5,23,30).normalize()
  for(let i=0;i<Math.min(1800,bare?.length??instances.length);i++){
    const [id,x,y,z,yaw,pitch]=instances[bare?.[i]??i]
    const twig=tree.twigs[id],v=twig.position
    at.set(x,y,z)
    turn.set(pitch,yaw,0,'YXZ')
    if(!twig.blades.length){
      p.fromArray(v,3*twig.index[twig.woodIndices-18]+3).applyEuler(turn).add(at)
      const score=Math.hypot(p.x,p.z)-p.y*.6-3*Math.max(0,p.length()-6.5)
      if(score>best){
        best=score;target.copy(p)
        eye.set(p.x,.36,p.z).normalize().multiplyScalar(.4).add(p)
      }
      continue
    }
    for(let j=0;j<twig.blades.length;j+=2){
      const k=3*twig.blades[j]
      p.fromArray(v,k).applyEuler(turn).add(at)
      across.fromArray(v,k+6).sub(delta.fromArray(v,k+3))
      axis.fromArray(v,k+9).sub(delta.fromArray(v,k-9))
      normal.crossVectors(across,axis).normalize().applyEuler(turn)
      const outward=normal.x*p.x+normal.z*p.z
      const length=axis.fromArray(v,k+9*(outline.length-mid-1)).distanceTo(delta.fromArray(v,k-9*mid))
      const score=.63*Math.hypot(p.x,p.z)-.59*p.y+.42*outward+.42*normal.y+
        .67*length/leaf[1]+.62*normal.dot(sun)+.8*p.distanceTo(at)-3*Math.max(0,p.length()-6.5)-3*Math.max(0,1.2-p.y)
      if(score<=best)continue
      best=score
      target.copy(p)
      eye.set(p.x,0,p.z).normalize().multiplyScalar(.27).add(normal).normalize().multiplyScalar(.4).add(p)
    }
  }
}

export function matureView(view,tree,side=0){
  const {nodes,woodForm}=leafyFrame(tree)
  const target=new Vector3(0,8.7,0),eye=new Vector3(0,1.65,29)
  let fov=54
  if(view==='leaf'){
    bladeView(tree,target,eye)
    fov=tree.leafCount?Math.min(35,200*woodForm.leaf[1]+3):32
  }else if(view==='root'){
    // Keep the low sun across the folds and use the same bearing for
    // every species. Include the soil gaps on either side of the foot.
    const r=tree.height*woodForm.girth,a=3.48
    const d=Math.max(1.7,r*7.05)
    target.set(Math.cos(a)*r,.65*r,Math.sin(a)*r)
    eye.set(Math.cos(a)*d,.32+.36*d,Math.sin(a)*d)
    fov=55
  }else if(view==='joint'){
    // Inspect the same fork from both cheeks and from above. In
    // particular keep the lowest load-bearing beech limb in view.
    let best=-Infinity
    for(const n of nodes){
      if(n.p.y<.85||n.kids.length<2)continue
      const b=nodes[n.kids.find(i=>nodes[i].radius>.18*nodes[1].radius&&nodes[i].dir.dot(n.dir)<.89)]
      if(!b)continue
      const score=woodForm.tiers||woodForm.profile==='linden'?-n.p.y:.58*b.dir.z-.81*b.dir.x-.35*n.p.y
      if(score<=best)continue
      best=score
      const out=new Vector3(b.dir.x,0,b.dir.z).normalize()
      target.copy(n.p).addScaledVector(out,n.radius).addScaledVector(n.dir,b.dir.y*n.radius*.36)
      const slender=woodForm.strand||woodForm.profile==='linden'
      const lean=side===2?.31:side===1?.53:woodForm.strand?.22:slender?.82:.91
      const lift=side===2?.5:side===1?-.39:slender?-.65:-.48
      const sign=side===1?1:-1
      eye.set(sign*out.z,lift,-sign*out.x).addScaledVector(out,lean).normalize()
        .multiplyScalar(slender?Math.max(.56,2*n.radius):Math.max(.82,2.7*n.radius)).add(target)
      fov=46
    }
  }else if(view.startsWith('bark')){
    target.set(0,1.2,0)
    eye.set(0,1.2,Number(view.slice(4)))
    fov=56
  }else if(view==='crown60'){
    eye.z=60
    fov=22
  }
  if(side&&view!=='joint'){
    const up=new Vector3(0,1,0),turn=side===1?1:-1
    if(view==='leaf'){
      eye.sub(target).normalize()
      up.addScaledVector(eye,-eye.y)
      if(up.lengthSq()<1e-8)up.set(1,0,0)
      eye.applyAxisAngle(up.normalize(),turn*.51).multiplyScalar(.4).add(target)
    }else{
      const angle=turn*2*Math.PI/3
      eye.applyAxisAngle(up,angle)
      target.applyAxisAngle(up,angle)
    }
  }
  return {target,eye,fov}
}
