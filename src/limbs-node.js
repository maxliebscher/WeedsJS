import {DataTexture,FloatType,NearestFilter,RGBAFormat,Vector4} from 'three'
import {If,cross,dot,float,int,ivec2,mix,normalize,textureLoad,uniform,vec3,vec4} from 'three/tsl'
import {limbLayout} from './limbs.js'

const rotate=(q,v)=>v.add(cross(q.xyz,cross(q.xyz,v).add(v.mul(q.w))).mul(2))
const multiply=(a,b)=>vec4(a.xyz.mul(b.w).add(b.xyz.mul(a.w)).add(cross(a.xyz,b.xyz)),a.w.mul(b.w).sub(dot(a.xyz,b.xyz)))

/**
 * The poses of createLimbMotion as a texture, for any node material.
 * first is the first joint of a plant, or a negative number while it rests.
 * limb is the number that bindLimbs gave a point.
 */
export function limbNodes(motion){
  const {row}=limbLayout,map=new DataTexture(motion.poses,2*row,motion.poses.length/8/row,RGBAFormat,FloatType)
  map.minFilter=map.magFilter=NearestFilter;map.generateMipmaps=false;map.needsUpdate=true
  const joint=(i,k)=>textureLoad(map,ivec2(i.mod(row).mul(2).add(k),i.div(row)))
  function pose(first,limb){
    const i=int(limb).add(first).toVar(),f=limb.fract().toVar()
    const a=joint(i,0).toVar(),s=joint(i,1).toVar(),b=joint(i.add(1),0).toVar(),t=joint(i.add(1),1).toVar()
    const q=normalize(a.mul(f.oneMinus()).add(b.mul(dot(a,b).lessThan(0).select(f.negate(),f)))).toVar()
    return {q,move:p=>mix(rotate(a,p).add(s.xyz),rotate(b,p).add(t.xyz),f),turn:n=>rotate(q,n)}
  }
  return {map,pose,
    /** Bend a position, and with it a normal or a quaternion. All three are variables. */
    bend(first,limb,{position,normal,rotation}){
      If(first.greaterThanEqual(0).and(limb.greaterThan(0)),()=>{
        const p=pose(first,limb)
        position.assign(p.move(position))
        normal?.assign(p.turn(normal))
        rotation?.assign(multiply(p.q,rotation))
      })
    },
    upload(){map.needsUpdate=true},
    dispose(){map.dispose()}}
}

/** Bodies as capsules, to keep the last loose blade off their surface. */
export function bodyNodes(capacity=4){
  const list=Array.from({length:capacity},()=>({low:uniform(new Vector4()),axis:uniform(new Vector4())}))
  return {
    /** Lower cap centre, unit axis, straight length and radius. Radius 0 is nobody. */
    set(i,x,y,z,ux,uy,uz,length,radius){list[i].low.value.set(x,y,z,radius);list[i].axis.value.set(ux,uy,uz,length)},
    clear(from=0){for(let i=from;i<capacity;i++)list[i].low.value.w=0},
    /** The way out of every body for a point, as an offset. */
    clearance(point,pad=0){
      let p=point
      for(const {low,axis} of list){
        const d=p.sub(low.xyz).toVar(),n=d.sub(axis.xyz.mul(dot(d,axis.xyz).clamp(0,axis.w))).toVar(),l=n.length().max(1e-5)
        p=p.add(n.div(l).mul(low.w.greaterThan(0).select(low.w.add(pad).sub(l).max(0),float(0)))).toVar()
      }
      return vec3(p.sub(point))
    }}
}
