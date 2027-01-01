// A small CPU rasterizer for the tree checks. Depth and attributes are
// perspective correct. The second depth buffer sees the same geometry
// from the sun, including the holes in lobed and damaged leaves.
import {Vector3} from 'three'
import {deflateSync,crc32} from 'node:zlib'
import {writeFileSync} from 'node:fs'

export function png(path,w,h,pixels){
  const block=(tag,data)=>{
    const b=Buffer.alloc(12+data.length)
    b.writeUInt32BE(data.length);b.write(tag,4);b.set(data,8)
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
    return b
  }
  const header=Buffer.alloc(13),rows=Buffer.alloc(h*(3*w+1))
  header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2
  for(let y=0;y<h;y++)rows.set(pixels.subarray(3*y*w,3*(y+1)*w),y*(3*w+1)+1)
  writeFileSync(path,Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),block('IHDR',header),block('IDAT',deflateSync(rows)),block('IEND',Buffer.alloc(0))]))
}

const up=new Vector3(0,1,0)
function projector(w,h,eye,dir,focal,parallel){
  const right=dir.clone().cross(up).normalize(),top=right.clone().cross(dir)
  const depth=new Float32Array(w*h).fill(Infinity)
  function project(p){
    const x=p.x-eye.x,y=p.y-eye.y,z=p.z-eye.z
    const d=x*dir.x+y*dir.y+z*dir.z,s=focal/(parallel?1:d)
    return [w/2+s*(x*right.x+y*right.y+z*right.z),h/2-s*(x*top.x+y*top.y+z*top.z),d]
  }
  function triangle(a,b,c,material,paint){
    const A=parallel?a.sun:a.eye,B=parallel?b.sun:b.eye,C=parallel?c.sun:c.eye
    if(Math.min(A[2],B[2],C[2])<.009)return
    const x0=Math.max(0,Math.ceil(Math.min(A[0],B[0],C[0])-.5)),x1=Math.min(w-1,Math.floor(Math.max(A[0],B[0],C[0])-.5))
    const y0=Math.max(0,Math.ceil(Math.min(A[1],B[1],C[1])-.5)),y1=Math.min(h-1,Math.floor(Math.max(A[1],B[1],C[1])-.5))
    if(x1<x0||y1<y0)return
    const ux=B[0]-A[0],uy=B[1]-A[1],vx=C[0]-A[0],vy=C[1]-A[1],det=ux*vy-uy*vx
    if(Math.abs(det)<1e-8)return
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const i=x+y*w,dx=x+.5-A[0],dy=y+.5-A[1]
      let t=(dx*vy-dy*vx)/det,r=(dy*ux-dx*uy)/det,s=1-t-r
      if(t<0||r<0||s<0)continue
      let z
      if(parallel)z=s*A[2]+t*B[2]+r*C[2]
      else{
        s/=A[2];t/=B[2];r/=C[2]
        z=1/(s+t+r);s*=z;t*=z;r*=z
      }
      if(z>=depth[i])continue
      const u=s*a.u+t*b.u+r*c.u,v=s*a.v+t*b.v+r*c.v
      if(material.cut&&material.cut(u,v))continue
      depth[i]=z
      if(paint)paint(i,a,b,c,s,t,r,u,v,material,det<0)
    }
  }
  return {project,depth,triangle}
}

export function raster(w,h,{eye,target,fov},light,shade,aa=2){
  const W=w*aa,H=h*aa,focus=eye.distanceTo(target),dir=target.clone().sub(eye).normalize()
  const camera=projector(W,H,eye,dir,.5*H/Math.tan(fov*Math.PI/360),false)
  const n=1024,step=Math.max(.4,focus*1.6)/n
  const sun=projector(n,n,target.clone().addScaledVector(light,10),light.clone().negate(),1/step,true)
  const samples=new Uint8ClampedArray(3*W*H),faces=[]
  function vertex(p,normal,u=0,v=0){return {p,normal,u,v,eye:camera.project(p),sun:sun.project(p)}}
  function face(a,b,c,material){
    sun.triangle(a,b,c,material,null)
    const A=a.eye,B=b.eye,C=c.eye
    if(Math.min(A[2],B[2],C[2])<.009||Math.max(A[0],B[0],C[0])<0||Math.min(A[0],B[0],C[0])>W||
      Math.max(A[1],B[1],C[1])<0||Math.min(A[1],B[1],C[1])>H)return
    faces.push(a,b,c,material)
  }
  function shadow(x,y,z){
    let t=0
    const X=Math.floor(x),Y=Math.floor(y)
    if(X<1||X>=n-1||Y<1||Y>=n-1)return 1
    for(let j=-1;j<2;j++)for(let k=-1;k<2;k++)
      if(z<sun.depth[X+k+(Y+j)*n]+step*1.6)t++
    return t/9
  }
  const N=new Vector3(),P=new Vector3(),V=new Vector3()
  function paint(i,a,b,c,s,t,r,u,v,m,front){
    P.copy(a.p).multiplyScalar(s).addScaledVector(b.p,t).addScaledVector(c.p,r)
    N.copy(a.normal).multiplyScalar(s).addScaledVector(b.normal,t).addScaledVector(c.normal,r).normalize()
    V.subVectors(eye,P).normalize()
    const rgb=shade(m,P,N,V,u,v,shadow(...sun.project(P)),front)
    for(let j=0;j<3;j++){
      if(!Number.isFinite(rgb[j]))throw new Error('Non-finite preview shading')
      const x=Math.max(0,rgb[j]*1.18)
      samples[3*i+j]=255*Math.pow(x/(.78+x),.49)
    }
  }
  function finish(){
    for(let i=0;i<faces.length;i+=4)camera.triangle(faces[i],faces[i+1],faces[i+2],faces[i+3],paint)
    const pixels=new Uint8Array(3*w*h)
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const offset=3*(y*w+x)
      for(let j=0;j<3;j++){
        let value=0
        for(let v=0;v<aa;v++)for(let u=0;u<aa;u++){
          const i=(aa*y+v)*W+aa*x+u
          value+=camera.depth[i]<Infinity?samples[3*i+j]:[172,180,171][j]-y/h*37+x/w*9
        }
        pixels[offset+j]=Math.round(value/(aa*aa))
      }
    }
    return pixels
  }
  return {vertex,face,finish}
}
