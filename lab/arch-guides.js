import {Curve,Vector3} from 'three'

class HalfArch extends Curve{
  constructor(sign,z,flat){
    super()
    this.sign=sign
    this.z=z
    this.radius=flat?.16:1
    this.height=flat?2.54:1.7
  }
  getPoint(t,out=new Vector3()){
    const {radius:r,height:h,sign,z}=this
    const s=t*(h+r*Math.PI/2+1-r)
    const a=Math.max(0,Math.min(Math.PI/2,(s-h)/r))
    const x=1-r+r*Math.cos(a)-Math.max(0,s-h-r*Math.PI/2)
    return out.set(sign*x,Math.min(h,s)+r*Math.sin(a),z)
  }
}

export function guides(site){
  const curves=[]
  const count=site==='tunnel'?30:site==='pergola'?5:1
  for(let i=0;i<count;i++)for(const sign of [-1,1])
    curves.push(new HalfArch(sign,-1.15*i,site==='pergola'))
  return curves
}
