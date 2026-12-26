import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Mesh,MeshStandardMaterial,Vector3} from 'three'
import {cellSeed,positive,random,finite} from './seed.js'
import {blade,cluster,template,tau} from './vine-form.js'

const v=(...args)=>new Vector3(...args)
const offset=(p,d,length)=>p.clone().addScaledVector(d,length)
const levels=['far','mid','near']
const palettes={
  houseVine:['9cc84b','568331','e3ae30','7e492b'],
  climbingRose:['84aa43','396329','be7832','804329'],
  ivy:['629342','31592f','48642d','304e32']
}

// Parallel transport keeps a wrapped cane continuous through vertical spans.
function train(g,curve,options,index){
  const {species,seed,season,radius,density,fruit,level}=options
  const grape=species==='houseVine',rose=species==='climbingRose'
  const rng=random(cellSeed(seed,index,0))
  const length=positive(curve.getLength(),'curve length')
  const count=Math.max(2,Math.ceil(length/.085))
  const {normals,binormals}=curve.computeFrenetFrames(count,false)
  const phase=tau*rng(),speed=2.1+rng()
  const path=[],radii=[],directions=[]
  for(let i=0;i<=count;i++){
    const t=i/count,s=t*length,a=phase+s*speed+.34*Math.sin(5*s)
    const d=normals[i].multiplyScalar(Math.cos(a)).addScaledVector(binormals[i],Math.sin(a))
    const r=(.011+.023*Math.exp(-s*1.6))*(1-.79*t*t)
    const p=curve.getPointAt(t)
    finite(p.lengthSq(),'curve point')
    directions.push(d)
    path.push(offset(p,d,radius+r+.004))
    radii.push(r)
  }
  const wood={color:new Color(0x71442b),kind:9}
  g.tube(path,radii,[3,5,9][level],wood)
  const stem={color:new Color(0x736531)}
  function twig(points,r){
    const widths=points.map((_,i)=>r*(1-.62*i/(points.length-1)))
    if(level===2)g.tube(points,widths,4,stem)
    else g.strip(points,widths,stem)
  }
  const bare=season==='winter'&&species!=='ivy'
  const palette=palettes[species]
  const green=new Color('#'+palette[['spring','summer','autumn','winter'].indexOf(season)])
  for(let i=1;i<count;i++){
    const t=i/count
    if(rng()>Math.min(.94,density*(.14+.8*t))||rng()<.22+.2*Math.sin(i*.47+phase))continue
    const shoot=random(cellSeed(seed,index,i))
    const d=directions[i],a=Math.atan2(d.z,d.x)
    const hanging=t>.64&&shoot()<.42
    const nodes=[path[i]],n=3+Math.floor(shoot()*5)
    for(let j=1;j<=n;j++){
      const angle=a+.55*Math.sin(j+phase)
      const step=v(Math.cos(angle),hanging?-.4-j*.39:.9-j*.19,Math.sin(angle)).normalize()
      nodes.push(offset(nodes.at(-1),step,.06+.04*shoot()))
    }
    twig(nodes,.004)
    if(bare)continue
    for(let j=1;j<=n;j++){
      const yaw=a+(j%2?1:-1)*(.64+shoot()*1.23)
      const tilt=(hanging?-.85:-.45)+shoot()*.74
      const base=offset(nodes[j],v(Math.cos(yaw),.4+shoot(),Math.sin(yaw)),.046)
      twig([nodes[j],base],.0018)
      const tone=shoot(),color=green.clone()
      if(season==='autumn'&&grape)color.lerp(new Color(0xda5317),Math.min(1,tone*2)).lerp(new Color(0x932433),Math.max(0,2*tone-1))
      color.multiplyScalar(.63+.65*shoot())
      const size=(grape?.16:rose?.084:.113)*(.68+.56*shoot())*(j===n?.74:1)
      const part={color,tone,base,size}
      if(grape)blade(g,level,part,base,yaw,tilt,shoot()-.5,size)
      else simpleLeaf(g,part,yaw,tilt,rose,level)
    }
    if(grape&&level&&shoot()<.55){
      const curl=[nodes[n]]
      for(let k=1;k<=24;k++){
        const w=k*.68
        curl.push(offset(nodes[n],d,k*.005).add(v(.012*Math.sin(w),.012*(1-Math.cos(w)),0)))
      }
      twig(curl,.0012)
    }
    if(grape&&fruit&&t>.38&&season!=='spring'&&cellSeed(seed,index,i)%4===0){
      const top=nodes[2].clone()
      top.y-=.056
      twig([nodes[2],top],.003)
      cluster(g,level,stem,top,cellSeed(seed,i,index))
    }
    if(rose&&season!=='autumn')bloom(g,nodes[n],a,level)
  }
}
