import {Vector3,Quaternion} from 'three'
import {leafSlots,slots} from '../src/canopy/shoots.js'

// A low spectator looks up along the limb. The walking camera normally
// limits that angle, which would move the eye after setting the pose.
export function inspect(camera,controls,shot,fov=shot.fov){
  controls.minDistance=.075;controls.maxPolarAngle=Math.PI
  camera.near=.009;camera.fov=fov
  camera.position.copy(shot.eye);controls.target.copy(shot.target)
  camera.updateProjectionMatrix();controls.update()
}

// A pair of repeatable inspection cameras. The twig target is the last
// cluster on an outward shoot, the limb target a descending scaffold.
const twigAngles={
  oak:[-.65,.14,.64],beech:[.38,.60,.86],lime:[.88,.5,.5],hornbeam:[.48,.2,1]
}
const limbs={
  oak:[-2.55,3.04,-4.88,.94,-.50,-.35],
  beech:[-.42,3.80,-3.12,-.75,-.53,.1],
  lime:[.22,3.68,-2.83,.98,-.38,.05],
  hornbeam:[-2.06,4.52,-4.02,.92,-.34,-.42]
}

export function detailView(tree,mode,{at=[0,0,0],turn=0,scale=1.08,tall=1}={},distance=mode==='limb'?3:.3){
  const {kind,packets:p,count}=tree
  const transform=v=>v.multiply(new Vector3(1,tall,1)).multiplyScalar(scale).applyAxisAngle(new Vector3(0,1,0),turn).add(new Vector3(...at))
  const wider=Math.max(0,Math.min(1,(distance-.3)/.7))
  let target,offset,packet=-1
  if(mode==='limb'){
    const a=limbs[kind]
    target=new Vector3(...a).multiplyScalar(tree.height/18)
    offset=new Vector3().fromArray(a,3)
  }else{
    // Use the exposed margin of the lower crown. Weight a favourable
    // direction, so the camera looks back along the shoot from above.
    let best=-Infinity
    const q=new Quaternion(),out=new Vector3(),z=new Vector3()
    for(let i=0;i<count;i++){
      const k=12*i
      if(p[k+11]<0||p[k+3]<.65||p[k+3]>1.13)continue
      q.fromArray(p,k+4);out.set(0,1,0).applyQuaternion(q);z.set(0,0,1).applyQuaternion(q)
      const r=Math.hypot(p[k],p[k+2]),towards=(p[k]*out.x+p[k+2]*out.z)/Math.max(.1,r)
      const score=r-.25*Math.abs(p[k+1]-tree.height*.24)+1.8*towards+1.6*z.y-.75*Math.abs(out.y)+.3*out.z
      if(score>best){best=score;packet=i}
    }
    packet=Math.max(0,packet)
    const k=12*packet,data=tree.shoots.data,base=slots*p[k+8]
    q.fromArray(p,k+4)
    let top=-Infinity
    target=new Vector3()
    for(let i=0;i<leafSlots;i++){
      const j=12*(base+i)
      if(data[j+8]&&data[j+1]>top){top=data[j+1];target.fromArray(data,j)}
    }
    target.y-=(kind==='oak'?.022:.046)+wider*.2065
    target.applyQuaternion(q).multiplyScalar(p[k+3]).add(new Vector3().fromArray(p,k))
    const whole=kind==='oak'?new Vector3(-.35,.35,.97):new Vector3(.38,.60,.86)
    offset=new Vector3(...twigAngles[kind]).lerp(whole,wider).applyQuaternion(q)
  }
  const eye=transform(offset.add(target))
  transform(target)
  eye.sub(target).setLength(distance).add(target)
  return {eye,target,packet,fov:mode==='limb'?44:30+12*wider}
}
