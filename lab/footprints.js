// Placement masks shared by the lab and its surface preparation worker.
// The surface library owns the shaders, texture formats and painted layers.
export const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
export const ragged=(x,z)=>.5*Math.sin(x*2.1+1.7*Math.sin(z*1.3))*Math.sin(z*2.4+1.3*Math.sin(x*1.7))+.35*Math.sin(x*5.3+2*Math.sin(z*3.9))*Math.sin(z*5.9+x)+.2*Math.sin(x*13+z*4)*Math.sin(z*12-x*5)
export const shade={wood:()=>1,edge:(x,z)=>Math.min(1,Math.max(0,(-8.5-z+1.25*Math.sin((x+54)*.41)+.55*Math.cos(x*1.3))/5))}
export const lane=(x,z)=>Math.abs(x-.4*Math.sin(z*.05))

// Keep root masks local. This also bounds the work of the surface library
// when it asks for the stem cover at many neighbouring sample points.
export function stemsNear(places,radius,young=1){
  const grid=new Map(),key=(x,z)=>x*1024+z,none=[]
  for(const p of places){
    const [x,,z]=p.at,s=(p.age<1?young:1)*(p.scale??1),r=radius*s,foot=[x,z,s]
    for(let i=Math.floor((x-r)/5);i<=Math.floor((x+r)/5);i++)
      for(let j=Math.floor((z-r)/5);j<=Math.floor((z+r)/5);j++){
        const k=key(i,j)
        if(!grid.has(k))grid.set(k,[])
        grid.get(k).push(foot)
      }
  }
  return (x,z)=>grid.get(key(Math.floor(x/5),Math.floor(z/5)))??none
}

export function footLayers(places,bare=()=>0,path=null){
  const feet=stemsNear(places,4,.3)
  const layers=['lawn',{surface:'forestFloor',mask:(x,z)=>{
    // Grass gives way to earth and leaves round every stem.
    let k=bare(x,z)
    for(const [a,b,s] of feet(x,z)){const d=Math.hypot(x-a,z-b)/s;if(d<4)k=Math.max(k,.9-.9*smooth(.45,2.3,d+.9*ragged(x,z)))}
    return k
  }}]
  if(path)layers.push({surface:'gravel',mask:(x,z)=>1-smooth(1.2,1.75,path(x,z))})
  return layers
}
