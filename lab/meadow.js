import * as T from 'three/webgpu'
import {attribute,mix,vec3,varying,transformNormalToView,instanceIndex,float,fract,sin} from 'three/tsl'
import {stream} from '../src/branching.js'

// Long grass around the study tree, thin on the bare soil at the stem.
export function createMeadow({at,cover,radius=20,tufts=14000,blades=26,seed=5}){
  const r=stream(seed),position=[],index=[],tip=[]
  for(let i=0;i<blades;i++){
    const a=r()*6.283,out=.13*Math.sqrt(r()),h=r.range(.45,1),w=r.range(.0035,.006),lean=r.range(.12,.6)*h,b=a+r.range(-.8,.8)
    const x=Math.cos(a)*out,z=Math.sin(a)*out,X=Math.cos(b),Z=Math.sin(b),k=position.length/3
    for(const t of [0,.4,.75,1])for(const s of t<1?[-1,1]:[0]){
      const g=lean*t*t,q=w*(1-t*t*.7)*s
      position.push(x+X*g-Z*q,h*(t-.18*t*t*lean),z+Z*g+X*q);tip.push(t,r())
    }
    index.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4,k+4,k+3,k+5,k+4,k+5,k+6)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(position.map((_,i)=>i%3===1?1:0),3))
  geometry.setAttribute('tip',new T.Float32BufferAttribute(tip,2))
  geometry.setIndex(index)
  const m=new T.MeshLambertNodeMaterial({side:T.DoubleSide}),k=attribute('tip','vec2'),own=fract(sin(float(instanceIndex).mul(12.9898)).mul(43758.5))
  m.normalNode=transformNormalToView(vec3(0,1,0))
  m.colorNode=varying(mix(vec3(.030,.042,.012),mix(vec3(.105,.135,.036),vec3(.21,.18,.085),own.mul(.6).add(k.y.mul(.5)).smoothstep(.55,1)),k.x))
  const mesh=new T.InstancedMesh(geometry,m,tufts),M=new T.Matrix4(),q=new T.Quaternion(),up=new T.Vector3(0,1,0)
  let n=0
  for(let i=0;i<tufts*3&&n<tufts;i++){
    const a=r()*6.283,d=radius*Math.sqrt(r()),x=Math.cos(a)*d,z=Math.sin(a)*d
    const patch=.5+.3*Math.sin(x*.8+1.3*Math.sin(z*.5))+.2*Math.sin(z*1.7+x)
    if(r()>cover(x,z)*(.35+.65*patch))continue
    const s=(.10+.20*patch)*r.range(.7,1.25)*(.5+.5*cover(x,z))
    mesh.setMatrixAt(n++,M.compose(new T.Vector3(x,at(x,z)-.01,z),q.setFromAxisAngle(up,r()*6.283),new T.Vector3(1,s,1)))
  }
  mesh.count=n;mesh.receiveShadow=true
  return mesh
}
