// Half width of a blade along its length, as a smooth curve through the
// outline of its species: rounded lobes, no corners.
export function outlineAt(outline,t){
  const last=outline.length-1,x=Math.max(0,Math.min(1,t))*last,i=Math.min(last-1,Math.floor(x)),u=x-i,p=k=>outline[Math.max(0,Math.min(last,k))]
  const [a,b,c,d]=[p(i-1),p(i),p(i+1),p(i+2)]
  return Math.max(0,Math.min(1,b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)))))
}
// Lobes point towards the tip, by this share of the length at full width.
export const slant=t=>.36*t*(1-t)
// One blade: x across in half widths, y along, z lifted by the fold.
export function bladeShape(outline,fine=1){
  const p=[],index=[],rows=fine*(outline.length-1)
  for(let i=0;i<=rows;i++){
    const t=i/rows,w=outlineAt(outline,t),y=t+slant(t)*w
    p.push(-w,y,w, 0,t,0, w,y,w)
    if(i){const a=3*i;index.push(a-3,a-2,a, a-2,a+1,a, a-2,a-1,a+1, a-1,a+2,a+1)}
  }
  return {p,index}
}
// The least mesh around a blade. The outline is cut from it per pixel, so
// the lobes stay round at any distance. Rows carry the fold and the arch.
export function hullShape(outline,rows){
  const half=t=>{
    let w=.1
    for(let i=0;i<=60;i++)w=Math.max(w,outlineAt(outline,i/60)*1.04-1.35*Math.abs(i/60-t))
    return w
  }
  const p=[],index=[]
  if(rows)for(let i=0;i<=rows;i++){
    const t=i/rows,w=half(t)
    p.push(-w,t,w, 0,t,0, w,t,w)
    if(i){const a=3*i;index.push(a-3,a-2,a, a-2,a+1,a, a-2,a-1,a+1, a-1,a+2,a+1)}
  }else{
    let best=null
    for(let m=.3;m<.8;m+=.02)for(let a=.05;a<1.1;a+=.05)for(let b=.1;b<.95;b+=.05){
      let c=1.02
      for(let i=0;i<=60;i++){const t=i/60,w=outlineAt(outline,t)*1.03;c=Math.max(c,t<m?(w-a*(1-t/m))/(t/m||1):(w-b*(t-m)/(1-m))/((1-t)/(1-m)||1e-3))}
      const size=m*(a+c)+(1-m)*(b+c)
      if(c<1.4&&(!best||size<best.size))best={size,m,a,b,c}
    }
    const {m,a,b,c}=best
    p.push(-a,0,a,a,0,a,-c,m,.5,c,m,.5,-b,1,b,b,1,b);index.push(0,1,2,1,3,2,2,3,4,3,5,4)
  }
  return {p,index}
}
export const twigShape={p:[-1,0,0, 1,0,0, -.7,1,0, .7,1,0],index:[0,1,2,1,3,2]}
