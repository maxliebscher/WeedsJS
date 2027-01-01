// Reference pass for the front elevation in still air. Work on the actual
// grove buffers. The orthographic sun looks down a different axis from the
// perspective camera, including when a billboard is the only caster.
import {Matrix3,ShaderChunk,ShaderLib,Triangle,Vector3} from 'three'
import {shadowClearance,canopyShadow} from '../src/tree-projection.js'
import {comparison,framing} from '../scripts/mature-distance.mjs'
import {corkRamp} from '../src/tree-skin.js'
import {leafOptics} from '../src/leaf-optics.js'
import {projectedTransmission} from '../scripts/backlight.mjs'

const V=Vector3,clamp=x=>Math.min(1,Math.max(0,x))
function smooth(x){
  const u=clamp(x)
  return u*u*(3-2*u)
}
const foldChart=x=>((x%2)+2)%2
const swatch=new V()
// Use the installed renderer's display matrices for comparable RGB errors.
function matrix(name){
  const block=ShaderChunk.tonemapping_pars_fragment.split('const mat3 '+name+' = mat3(')[1].split(');')[0]
  return new Matrix3().fromArray(block.replaceAll('vec3','').replaceAll(' ','').match(/-?\d+\.\d+/g).map(Number))
}
const inset=matrix('AgXInsetMatrix').multiply(matrix('LINEAR_SRGB_TO_LINEAR_REC2020'))
const matrixOut=matrix('LINEAR_REC2020_TO_LINEAR_SRGB'),outset=matrix('AgXOutsetMatrix')
function contrast(x){
  const u=clamp((Math.log2(Math.max(x,1e-10))+12.47393)/16.5)
  return (((((15.5*u-40.14)*u+31.96)*u-6.868)*u+.4298)*u+.1191)*u-.00232
}
const srgb=x=>clamp(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055)
function display(r,g,b){
  const v=swatch.set(r,g,b).applyMatrix3(inset)
  v.set(contrast(v.x),contrast(v.y),contrast(v.z)).applyMatrix3(outset)
  v.set(Math.max(0,v.x)**2.2,Math.max(0,v.y)**2.2,Math.max(0,v.z)**2.2)
  v.applyMatrix3(matrixOut)
  return v.set(srgb(v.x),srgb(v.y),srgb(v.z))
}

function redAt({data,width},x,y){
  const u=Math.max(0,Math.min(width-1.0001,x*width-.5)),v=Math.max(0,Math.min(width-1.0001,y*width-.5))
  const p=(v|0)*width+(u|0),q=p+width,a=u%1,b=v%1
  return ((data[p]*(1-a)+data[p+1]*a)*(1-b)+(data[q]*(1-a)+data[q+1]*a)*b)/255
}

function tap({data,width},x,y){
  const a=Math.max(0,Math.min(width-1.0001,x*width-.5)),b=Math.max(0,Math.min(width-1.0001,y*width-.5))
  const u=a%1,v=b%1,p=4*((b|0)*width+(a|0)),q=p+4*width
  for(let k=0;k<4;k++){
    sample[k]=((data[p+k]*(1-u)+data[p+k+4]*u)*(1-v)+(data[q+k]*(1-u)+data[q+k+4]*u)*v)/255
  }
  return sample
}
const sample=new Float64Array(4)
const stain=(z,ch)=>corkRamp.tint[ch]+(1-corkRamp.tint[ch])*
  clamp(((z-.502)*.102-corkRamp.low)/(corkRamp.high-corkRamp.low))

// Four monotone sample thresholds approximate alpha-to-coverage. Shadow
// casters use their own single-sample alpha test, as in the two materials.
export function raster({scene,camera,sun:source,mesh},height,side,far,receive,screenHeight=side){
  const count=mesh.geometry.drawRange.count
  const fill=scene.children.find(o=>o.isHemisphereLight)
  const sky=fill.color.toArray(),soil=fill.groundColor.toArray(),sun=source.color.toArray()
  const {geometry:g,material}=mesh,map=material.map,field=map.userData.baked
  const {position:p,normal,uv,rind,loose,color,detail}=g.attributes,id=g.index.array
  const {width}=map.image,heightMap=map.userData.oakHeight?.image
  const shader={...ShaderLib.standard,uniforms:{}}
  material.onBeforeCompile(shader)
  const projected=/vDirectionalShadowCoord\[ i \]\.z=.*treeCentre/.test(shader.vertexShader)
  const farGloss=far&&!shader.fragmentShader.includes('layer<=0.')
  const [back,pass]=map.userData.leaves
  // The relief texture uses hardware box filtering, including empty
  // texels. Average the stored slopes in the same way on distant sprays.
  const slopes=[field.image],chart=map.userData.oakChart
  if(map.userData.summerOak)for(let i=1;i<=5;i++){
    const {data,width}=slopes[i-1],side=width/2,out=new Uint8Array(4*side*side)
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const p=4*(2*width*y+2*x),q=p+4*width
      for(let j=0;j<4;j++)out[4*(y*side+x)+j]=Math.round((data[p+j]+data[p+4+j]+data[q+j]+data[q+4+j])*.25)
    }
    slopes.push({data:out,width:side})
  }
  const light=source.position.clone().sub(source.target.position).normalize()
  const right=new V().crossVectors(new V(0,1,0),light).normalize(),up=new V().crossVectors(light,right)
  const half=.62*height,eyeY=camera.position.y,d=camera.position.z
  const eye=camera.position
  const strength=1-smooth((eye.length()-2)/5)
  const sideAxis=new V(1,0,0).applyQuaternion(camera.quaternion)
  const vertical=new V(0,1,0).applyQuaternion(camera.quaternion)
  const view=new V(0,0,1).applyQuaternion(camera.quaternion)
  const focal=screenHeight/(2*Math.tan(camera.fov*Math.PI/360))
  const shadowSize=1024,scale=shadowSize/(2*source.shadow.camera.right)
  const sx=right.dot(source.target.position),sy=up.dot(source.target.position)
  const depth=new Float32Array(shadowSize**2).fill(-Infinity)
  const zbuffer=new Float32Array(4*side*side).fill(-Infinity)
  const pixels=new Float32Array(4*side*side*4)
  const foliage=new Uint8Array(4*side*side)
  const xy=new Float32Array(3*p.count),q=new V(),n=new V()
  const taps=[[0,0],[1,1],[-1,1],[1,-1],[-1,-1]]
  const pixelRadius=source.shadow.radius*shadowSize/source.shadow.mapSize.x
  function visibility(at,z){
    if(!receive||!mesh.receiveShadow)return 1
    const x=(right.dot(at)-sx)*scale+shadowSize/2,y=(up.dot(at)-sy)*scale+shadowSize/2
    let visible=0
    for(const [a,b] of taps){
      const X=Math.floor(x+a*pixelRadius),Y=Math.floor(y+b*pixelRadius)
      if(X<0||Y<0||X>=shadowSize||Y>=shadowSize||depth[Y*shadowSize+X]<=z)visible++
    }
    return visible/taps.length
  }
  const shade=new Float64Array(3)
  const ab=new V(),ac=new V(),U=new V(),D=new V(),direction=new V(),biased=new V()
  let casters=0
  for(const cast of [true,false]){
    if(cast&&!mesh.castShadow)continue
    if(!cast){
      for(const z of depth)if(z> -Infinity)casters++
      if(receive==='blocker'){
        // A separate opaque square, upstream and centred on the crown.
        const h=Math.round(shadowSize/2+half*up.y*scale),r=Math.round(.15*height*scale)
        for(let j=h-r;j<=h+r;j++)depth.fill(height,j*shadowSize+shadowSize/2-r,j*shadowSize+shadowSize/2+r)
      }
    }
    const size=cast?shadowSize:side
    for(let i=0;i<p.count;i++){
      q.fromBufferAttribute(p,i)
      if(!far&&rind.getX(i)>.5&&q.distanceToSquared(eye)<64){
        q.addScaledVector(n.fromBufferAttribute(normal,i),detail.getX(i)*(1-smooth((q.distanceTo(eye)-6)/2)))
      }
      if(cast){
        if(far)q.set(0,half,0).addScaledVector(right,normal.getX(i)).addScaledVector(up,normal.getY(i))
        xy[3*i]=size/2+(right.dot(q)-sx)*scale
        xy[3*i+1]=size/2+(up.dot(q)-sy)*scale
        xy[3*i+2]=light.dot(q)
      }else{
        q.sub(eye)
        const z=q.dot(view)
        xy[3*i]=size/2-q.dot(sideAxis)*focal/z
        xy[3*i+1]=size/2-q.dot(vertical)*focal/z
        xy[3*i+2]=d+z
      }
    }
    for(let j=0;j<count;j+=3){
      const a=id[j],b=id[j+1],c=id[j+2]
      // The exact front elevation has weight one. Its partner has zero.
      if(far&&loose.getX(a)<-2.5)continue
      if(!cast&&Math.max(xy[3*a+2],xy[3*b+2],xy[3*c+2])>=d-camera.near)continue
      const x=xy[3*a]-.5,y=xy[3*a+1]-.5
      const bx=xy[3*b]-.5-x,by=xy[3*b+1]-.5-y,cx=xy[3*c]-.5-x,cy=xy[3*c+1]-.5-y
      const det=bx*cy-cx*by
      if(Math.abs(det)<1e-8)continue
      const x0=Math.max(0,Math.ceil(x+Math.min(0,bx,cx))),x1=Math.min(size-1,x+Math.max(0,bx,cx))
      const y0=Math.max(0,Math.ceil(y+Math.min(0,by,cy))),y1=Math.min(size-1,y+Math.max(0,by,cy))
      const leaf=!far&&(loose.getX(a)||loose.getX(b)||loose.getX(c))
      const wood=!far&&rind.getX(a)>.5
      const oak=!far&&rind.getZ(a)>0
      const blade=oak&&rind.getX(a)<-1.5
      const beam=oak?light.x**2*(light.x>0?detail.getX(a):detail.getY(a))+
        light.z**2*(light.z>0?detail.getZ(a):detail.getW(a))+light.y**2*rind.getY(a):0
      const sunlit=clamp((beam-.04)/.82)
      const flux=oak?sunlit**2*(3-2*sunlit):1
      const abx=uv.getX(b)-uv.getX(a),aby=uv.getY(b)-uv.getY(a)
      const acx=uv.getX(c)-uv.getX(a),acy=uv.getY(c)-uv.getY(a)
      const dx=Math.hypot(abx*cy-acx*by,aby*cy-acy*by)*width/Math.abs(det)
      const dy=Math.hypot(acx*bx-abx*cx,acy*bx-aby*cx)*width/Math.abs(det)
      const lod=Math.max(0,Math.min(5,Math.round(Math.log2(Math.max(Math.min(dx,dy),Math.max(dx,dy)/4)))))
      const aspect=Math.abs((abx*acy-aby*acx)/det)*width*width/Math.max(1e-18,dx*dx+dy*dy)
      const facing=oak&&!blade?smooth((aspect-.094)/.102):1
      const mip=map.mipmaps[lod]
      if((wood||oak)&&!cast){
        q.fromBufferAttribute(p,a)
        ab.fromBufferAttribute(p,b).sub(q)
        ac.fromBufferAttribute(p,c).sub(q)
        const sign=Math.sign(abx*acy-aby*acx)
        U.copy(ab).multiplyScalar(acy).addScaledVector(ac,-aby).normalize().multiplyScalar(sign)
        D.copy(ac).multiplyScalar(abx).addScaledVector(ab,-acx).normalize().multiplyScalar(sign)
      }
      for(let J=y0;J<=y1;J++)for(let I=x0;I<=x1;I++){
        let v=((I-x)*cy-(J-y)*cx)/det,w=(bx*(J-y)-by*(I-x))/det,u=1-v-w
        if(u<0||v<0||w<0)continue
        const k=J*size+I
        if(!cast){
          const ia=u/(d-xy[3*a+2]),ib=v/(d-xy[3*b+2]),ic=w/(d-xy[3*c+2]),s=1/(ia+ib+ic)
          u=ia*s;v=ib*s;w=ic*s
        }
        const z=xy[3*a+2]*u+xy[3*b+2]*v+xy[3*c+2]*w
        if(cast?z<=depth[k]:z<=zbuffer[4*k+3])continue
        let X=uv.getX(a)+abx*v+acx*w,Y=uv.getY(a)+aby*v+acy*w
        let fold=1
        if(wood&&!cast){
          const span=rind.getY(a)
          X=(((X*width-8)%1008+1008)%1008+8)/width
          if(Y*width>504){
            const along=(Y*width-504)%(2*span)-span
            Y=(504-span+Math.abs(along))/width
            fold=Math.sign(along)
          }
          if(strength){
            direction.set(0,0,1).applyQuaternion(camera.quaternion)
              .addScaledVector(sideAxis,-(I+.5-size/2)/focal)
              .addScaledVector(vertical,-(J+.5-size/2)/focal).normalize()
            const offset=(tap(field.image,X,Y)[2]-.502)*strength/width
            let sx=offset*9*direction.dot(U),sy=offset*3*direction.dot(D)*fold
            if(heightMap&&rind.getZ(a)<0&&rind.getX(a)<2.5&&d-z<4.6){
              n.set(u*normal.getX(a)+v*normal.getX(b)+w*normal.getX(c),
                u*normal.getY(a)+v*normal.getY(b)+w*normal.getY(c),
                u*normal.getZ(a)+v*normal.getZ(b)+w*normal.getZ(c)).normalize()
              const inc=Math.max(.36,Math.abs(direction.dot(n)))
              const dx=Math.max(-204,Math.min(204,.56*-rind.getZ(a)*direction.dot(U)/inc))/width
              const dy=Math.max(-204,Math.min(204,.56*128*fold*direction.dot(D)/inc))/width
              const h=redAt(heightMap,X,2*Y)*.032-.025
              let top=h,t=0,hit=h
              if(h<0)for(const step of [-.004,-.011,-.025]){
                const r=redAt(heightMap,X+step*dx,2*(Y+step*dy))*.032-.025-step
                if(r>=0){hit=t+(step-t)*clamp(-top/Math.max(.00001,r-top));break}
                top=r;t=step
              }
              const mix=1-smooth((d-z-2.6)/2)
              sx+=mix*(dx*hit-sx);sy+=mix*(dy*hit-sy)
            }
            X+=sx;Y+=sy
          }
          if(rind.getZ(a)<0)X=(((X*width-8)%1008+1008)%1008+8)/width
        }
        const rgba=tap(mip,X,Y)
        if(cast){
          if(wood||rgba[3]>=.35)depth[k]=z
          continue
        }
        const rank=oak?52.982*(((I+.5)*.06711+(J+.5)*.00584)%1)%1:0
        const area=blade?clamp(.5+(rgba[3]-.5)/Math.max(.035,Math.min(1,.32*(dx+dy)))):clamp((rgba[3]-.0125)/.56)*facing
        const mask=oak?blade||d-z<.85?area:clamp(area+Math.min(.245,2*(1-area))*(rank-.5)):clamp((rgba[3]-(leaf?.025:.12))/(leaf?.56:.76))
        const samples=Math.round(mask*4)
        if(!samples||z<=zbuffer[4*k+samples-1])continue
        let R=rgba[0],G=rgba[1],B=rgba[2]
        q.copy(eye).addScaledVector(view,z-d)
          .addScaledVector(sideAxis,(I+.5-size/2)*(d-z)/focal)
          .addScaledVector(vertical,(J+.5-size/2)*(d-z)/focal)
        if(q.y<0)continue
        n.set(u*normal.getX(a)+v*normal.getX(b)+w*normal.getX(c),
          u*normal.getY(a)+v*normal.getY(b)+w*normal.getY(c),
          u*normal.getZ(a)+v*normal.getZ(b)+w*normal.getZ(c)).normalize()
        biased.copy(q).addScaledVector(oak?light:n,source.shadow.normalBias)
        let receiver=biased.dot(light),cavity=1,canopy=1,vein=0,rough=1,horizon=1,sprayDepth=1
        if(far){
          const m=tap(field.image,X,Y)
          canopy=clamp(m[3]*2-1)
          if(projected){
            biased.copy(q)
            receiver=half*light.y+shadowClearance
          }
          const sx=(m[0]-.502)*2,sy=(m[1]-.502)*2
          n.set(sx,sy,Math.sqrt(Math.max(.05,1-sx*sx-sy*sy))).normalize()
        }else if(wood){
          const m=tap(field.image,X,Y)
          cavity=m[3]
          if(det<0)n.negate()
          let slopeX=m[0]-.502,slopeY=fold*(m[1]-.502)
          if(heightMap&&rind.getZ(a)<0&&rind.getX(a)<2.5&&q.distanceTo(eye)<4.6){
            const size=heightMap.width,scale=size/width
            const read=(x,y)=>redAt(heightMap,X+x/size,Y*2+y/size)*.032-.025
            const h=read(0,0),l=read(-1,0),r=read(1,0),bot=read(0,-1),t=read(0,1)
            const mix=1-smooth((q.distanceTo(eye)-2.6)/2),rate=-rind.getZ(a)
            slopeX+=mix*((l-r)*.5*scale*rate/2.1-slopeX)
            slopeY+=mix*((bot-t)*.5*scale*256*fold/2.1-slopeY)
            const lid=Math.max(0,(l+r+bot+t)*.25-h),depth=Math.max(0,.0018-h)*136
            cavity+=mix*(.17+.83/(depth*depth+lid*143+1)-cavity)
            const wide=m[2]
            m[2]+=mix*(.502+h/.102-m[2])
            R*=stain(m[2],0)/stain(wide,0);G*=stain(m[2],1)/stain(wide,1);B*=stain(m[2],2)/stain(wide,2)
          }
          if(rind.getZ(a)<0&&eye.length()<14){
            const sx=light.dot(U)*Math.min(212,-rind.getZ(a))/width,sy=light.dot(D)*fold*128/width
            const h=m[2]
            let angle=0
            const close=heightMap&&rind.getX(a)<2.5&&q.distanceTo(eye)<4.6
            for(const step of close?[.0035,.009,.021]:[.006,.014,.028]){
              const high=close?(redAt(heightMap,X+step*sx,2*(Y+step*sy))*.032-.025)/.102+.502:
                tap(field.image,X+step*sx,Y+step*sy)[2]
              angle=Math.max(angle,.102*(high-h)/step)
            }
            horizon-=.84*smooth((angle-Math.max(0,light.dot(n))-.01)/.34)*(1-smooth((eye.length()-8)/6))
          }
          if(strength){
            const s=detail.getY(a)*u+detail.getY(b)*v+detail.getY(c)*w
            const t=detail.getZ(a)*u+detail.getZ(b)*v+detail.getZ(c)*w
            const x=foldChart((s+.09*t)/.72),y=foldChart((t-.18*s)/.108)
            const f=tap(field.image,(16+720*(1-Math.abs(x-1)))/width,(908+108*(1-Math.abs(y-1)))/width)
            const factor=f[3]*(.52+.99*f[2])
            slopeX+=strength*(f[0]-.502)*Math.sign(1-x)
            slopeY+=strength*(f[1]-.502)*Math.sign(1-y)
            const ax=foldChart(4*s/.72),ay=foldChart(3*t/.108)
            const grit=tap(field.image,(16+720*(1-Math.abs(ax-1)))/width,(908+108*(1-Math.abs(ay-1)))/width)
            slopeX+=strength*.88*(grit[0]-.502)*Math.sign(1-ax)
            slopeY+=strength*.88*(grit[1]-.502)*Math.sign(1-ay)
            cavity*=1+strength*(factor*(.65+.88*grit[2])-1)
          }
          const fraction=u*detail.getW(a)+v*detail.getW(b)+w*detail.getW(c)
          const weight=heightMap&&rind.getZ(a)<0?smooth((4*(fraction-Math.round(fraction))-.06)/.76):0
          if(weight){
            const s=detail.getY(a)*u+detail.getY(b)*v+detail.getY(c)*w
            const t=detail.getZ(a)*u+detail.getZ(b)*v+detail.getZ(c)*w
            const x=(((504-s*rind.getZ(a))%1008+1008)%1008+8)/width
            const top=(t+1.18)*128-496,span=rind.getY(a),turn=top%(2*span)-span
            const y=(504+(top>0?Math.abs(turn)-span:top))/width
            const coat=tap(field.image,x,y),wide=coat[2]
            if(q.distanceTo(eye)<4.6){
              const {width:n}=heightMap,scale=n/width,rate=-rind.getZ(a)
              const read=(i,j)=>redAt(heightMap,x+i/n,y*2+j/n)*.032-.025
              const h=read(0,0),l=read(-1,0),r=read(1,0),bottom=read(0,-1),top=read(0,1)
              const mix=1-smooth((q.distanceTo(eye)-2.6)/2)
              const lid=Math.max(0,(l+r+bottom+top)*.25-h),depth=Math.max(0,.0018-h)*136
              coat[0]+=mix*((l-r)*.5*scale*rate/2.1+.502-coat[0])
              coat[1]+=mix*((bottom-top)*.5*scale*256/2.1+.502-coat[1])
              coat[2]+=mix*(.502+h/.102-coat[2])
              coat[3]+=mix*(.17+.83/(depth*depth+lid*143+1)-coat[3])
            }
            const du=detail.getY(b)-detail.getY(a),dv=detail.getZ(b)-detail.getZ(a)
            const eu=detail.getY(c)-detail.getY(a),ev=detail.getZ(c)-detail.getZ(a)
            const k=Math.sign(du*ev-dv*eu)*2.1*weight
            direction.copy(ab).multiplyScalar(ev).addScaledVector(ac,-dv).normalize()
            n.addScaledVector(direction,(coat[0]-.502)*k)
            direction.copy(ac).multiplyScalar(du).addScaledVector(ab,-eu).normalize()
            n.addScaledVector(direction,(coat[1]-.502)*k*(top>0?Math.sign(turn):1))
            cavity+=weight*(coat[3]-cavity)
            horizon+=weight*(1-horizon)
            const crisp=[0,1,2].map(ch=>stain(coat[2],ch)/stain(wide,ch)),ink=tap(mip,x,y)
            for(let ch=0;ch<3;ch++)ink[ch]*=crisp[ch]
            R+=weight*(ink[0]-R);G+=weight*(ink[1]-G);B+=weight*(ink[2]-B)
          }
          const mature=rind.getZ(a)<0?clamp(u*rind.getX(a)+v*rind.getX(b)+w*rind.getX(c)-1):1
          if(mature<1){
            const s=detail.getY(a)*u+detail.getY(b)*v+detail.getY(c)*w
            const t=detail.getZ(a)*u+detail.getZ(b)*v+detail.getZ(c)*w
            const young=tap(mip,(780+184*Math.abs(foldChart(t/.37)-1))/width,(984+32*Math.abs(foldChart(s/.042)-1))/width)
            const mix=1-mature
            R+=mix*(young[0]*1.37/2.35-R);G+=mix*(young[1]*1.37/2.35-G);B+=mix*(young[2]*1.37/2.35-B)
            cavity+=mix*(1-cavity);horizon+=mix*(1-horizon)
          }
          const normalScale=2.1*(1-weight)*(.09+.91*mature)
          n.addScaledVector(U,normalScale*slopeX).addScaledVector(D,normalScale*slopeY).normalize()
        }else if(blade){
          const m=tap(field.image,(896+104/74*(X*width%192-96))/width,(544+4*(Y*width-906))/width)
          n.addScaledVector(U,1.38*(m[0]-.502)).addScaledVector(D,1.38*(m[1]-.502)).normalize()
          if(det<0)n.negate()
          vein=m[2]
          cavity=.32+.92*m[3]
          rough=det>0?Math.max(.26,Math.min(.7,pass.w+.5*(m[3]-.79)+.18*vein)):back.w
        }else if(oak){
          const level=Math.max(0,lod-(chart.dy===2?1:0))
          const m=tap(slopes[level],(chart.x+X*width/chart.dx)/width,(chart.y+(Y*width-512)/chart.dy)/width)
          sprayDepth=.92+.56*(m[2]-.5*m[3])
          n.addScaledVector(U,1.68*(m[0]-.502*m[3])).addScaledVector(D,1.68*(m[1]-.502*m[3])).normalize()
          if(det<0)n.negate()
        }else if((!leaf||rind.getX(a)<-1.5)&&det<0)n.negate()
        const visibilityAt=visibility(biased,receiver)*flux*horizon
        const ambient=u*rind.getW(a)+v*rind.getW(b)+w*rind.getW(c)
        const ao=oak?.085+.66*ambient:ambient*(rind.getX(a)<-.5?.73:1)
        direction.subVectors(eye,q).normalize()
        const incidence=Math.max(0,n.dot(light)),hemi=.5+.5*n.y
        // At unit roughness GGX reduces to a broad dielectric highlight.
        const thickness=(u*rind.getZ(a)+v*rind.getZ(b)+w*rind.getZ(c))*(blade?1+1.72*vein:sprayDepth)
        const bladeArea=far?canopy:rind.getX(a)<-1.5?1:clamp(4*(u*loose.getX(a)+v*loose.getX(b)+w*loose.getX(c)))
        const scattering=projectedTransmission(n.dot(light),n.dot(direction),direction.dot(light),vein)
        const glossy=leaf&&rind.getX(a)>-.5||farGloss
        let specular=glossy?.02/Math.max(.0001,incidence+Math.max(0,n.dot(direction))):0
        if(oak&&incidence>0){
          if(!blade)rough=det>0?.62:back.w
          const a2=rough**4,VH=Math.sqrt(Math.max(1e-6,(1+light.dot(direction))/2))
          const NV=Math.max(.001,n.dot(direction)),NH=clamp((incidence+NV)/(2*VH))
          const smith=NV*Math.sqrt(a2+(1-a2)*incidence**2)+incidence*Math.sqrt(a2+(1-a2)*NV**2)
          const strength=blade?(det>0?.54:.14):(det>0?.16:.05)
          specular=strength*(.04+.96*(1-VH)**5)*a2*.5/(smith*(1+(a2-1)*NH**2)**2)
        }
        for(let ch=0;ch<3;ch++){
          const base=color.array[3*a+ch]*u+color.array[3*b+ch]*v+color.array[3*c+ch]*w
          const transmission=leaf&&det<0?back.getComponent(ch):1
          const pigment=ch===0?R:ch===1?G:B
          const bounce=fill.intensity/Math.PI*(soil[ch]+(sky[ch]-soil[ch])*hemi)*ao
          const direct=source.intensity/Math.PI*incidence*sun[ch]*visibilityAt
          const gain=far?1+(canopyShadow[ch]-1)*canopy:1
          const surface=cavity+vein*(ch===0?1.37:ch===1?.68:.39)
          const upper=base*pigment*surface*gain,albedo=upper*transmission
          const filter=oak?leafOptics.oak.reliefTint[ch]/Math.max(.1,thickness):bladeArea*clamp(ambient)
          const through=Math.min(clamp(1-albedo),upper*Math.PI*pass.getComponent(ch)*filter)
          shade[ch]=albedo*(bounce+direct)+direct*specular+source.intensity*sun[ch]*visibilityAt*scattering*through
        }
        const rgb=display(...shade)
        for(let s=0;s<samples;s++){
          const i=4*k+s
          if(z<=zbuffer[i])continue
          zbuffer[i]=z
          foliage[i]=leaf?1:0
          pixels[4*i]=rgb.x;pixels[4*i+1]=rgb.y;pixels[4*i+2]=rgb.z;pixels[4*i+3]=visibilityAt
        }
      }
    }
  }
  const image=new Float32Array(side*side*5)
  for(let k=0;k<side*side;k++){
    let hits=0
    for(let s=0;s<4;s++){
      const i=4*k+s
      if(zbuffer[i]===-Infinity)continue
      hits++
      for(let j=0;j<4;j++)image[5*k+j]+=pixels[4*i+j]
    }
    if(!hits)continue
    for(let j=0;j<4;j++)image[5*k+j]/=hits
    image[5*k+4]=hits/4
  }
  return {image,side,casters,light,geometry:g,atlas:map.image,foliage,zbuffer,focal,d,eyeY,count}
}

export function review(kind,height,seed,side=320){
  const rig=comparison({shadowMap:{}},false)
  rig.load(kind,height,seed)
  return {
    pass(i,sign=1,receive=true){
      const frame=rig.select(['near','middle','far'][i],sign<0)
      return raster(frame,height,side,i===2,receive)
    },
    atSwitch:rig.atSwitch,
    native(index,band){
      return raster(rig.atSwitch(index,1,band),height,index?400:1080,band==='far',true,1080)
    },
    dispose:rig.dispose
  }
}

// Measure grain separately from crown coverage. A low-pass background
// would otherwise dominate colour around an open canopy.
export function measures({image,side,casters,light}){
  const n=side*side,Y=new Float32Array(n),ok=new Uint8Array(n)
  const trunk=[0,0,0],crown=[0,0,0]
  let wood=0,leaves=0,area=0,visibility=0
  for(let i=0;i<n;i++){
    const x=i%side,y=Math.floor(i/side)
    if(y>=.32*side)area+=image[5*i+4]
    if(image[5*i+4]<.75)continue
    Y[i]=image[5*i]*.2126+image[5*i+1]*.7152+image[5*i+2]*.0722
    if(y>.11*side&&y<.156*side&&Math.abs(x-.5*side)<.037*side){
      for(let j=0;j<3;j++)trunk[j]+=image[5*i+j]
      wood++
    }
    if(y<.32*side)continue
    ok[i]=1;leaves++;visibility+=image[5*i+3]
    for(let j=0;j<3;j++)crown[j]+=image[5*i+j]
  }
  for(let i=0;i<3;i++){trunk[i]/=wood;crown[i]/=leaves}

  const high=new Float32Array(n),radius=Math.round(side*.022)
  let pixels=0,detail=0,brightness=0
  for(let k=0;k<n;k++){
    if(!ok[k])continue
    let s=0,count=0
    for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
      const l=k+j*side+i
      if(ok[l]){s+=Y[l];count++}
    }
    high[k]=Y[k]-s/count
    detail+=high[k]**2;pixels++;brightness+=Y[k]
  }
  // Integrate the positive lobe of the spatial autocorrelation.
  // Normalise by just the visible pairs at each lag.
  function length(dir){
    let sum=.5
    for(let d=1;d<=radius*2;d++){
      let cov=0,energy=0
      for(let k=0;k<n-d*dir;k++){
        if(!ok[k]||!ok[k+d*dir])continue
        const a=high[k],b=high[k+d*dir]
        cov+=2*a*b;energy+=a*a+b*b
      }
      if(cov<=0)break
      sum+=cov/energy
    }
    return sum
  }
  // Scan lines across the interior. Score opposite lit and occluded
  // samples along their common normal, rejecting isolated branch edges.
  function line(nx,ny,offset){
    const x=side*.5+nx*offset,y=side*(.5+(.62-framing.eye)/(2*framing.distance*Math.tan(framing.fov*Math.PI/360)))+ny*offset
    const d=side*.014
    let sum=0,shadow=0,count=0
    for(let j=-Math.floor(side*.24);j<=side*.24;j++){
      const X=x-j*ny,Y0=y+j*nx
      const a=(Math.floor(Y0+d*ny))*side+Math.floor(X+d*nx)
      const b=(Math.floor(Y0-d*ny))*side+Math.floor(X-d*nx)
      if(!ok[a]||!ok[b])continue
      sum+=Y[a]-Y[b]
      shadow+=image[5*a+3]-image[5*b+3]
      count++
    }
    return count<side*.09?[0,0]:[sum/count,shadow/count]
  }
  const {x,y}=light,len=Math.hypot(x,y)
  const [cut,shadow]=line(x/len,y/len,0)
  let strongest=0
  for(let a=0;a<Math.PI;a+=Math.PI/60)for(let y=-.12;y<=.12;y+=.02)
    strongest=Math.max(strongest,Math.abs(line(Math.cos(a),Math.sin(a),y*side)[0]))
  return {trunk,crown,area,contrast:Math.sqrt(detail/pixels)*pixels/brightness,
    x:length(1),y:length(side),cut,shadow,strongest,visibility:visibility/leaves,casters}
}

// Bin the actual trunk and strip triangles, including obscured boughs.
// A limb behind an unrelated spray must not count as an attachment.
function woodDistance(geometry,count,reach){
  const {loose,position}=geometry.attributes,id=geometry.index.array
  const grid=new Map(),hit=new V(),key=(x,y,z)=>x+2048*(y+2048*z)
  const cell=x=>Math.floor(x/reach)
  for(let i=0;i<count;i+=3){
    const a=id[i],b=id[i+1],c=id[i+2]
    if(loose.getX(a)||loose.getX(b)||loose.getX(c))continue
    const tri=new Triangle().setFromAttributeAndIndices(position,a,b,c)
    const min=tri.a.clone().min(tri.b).min(tri.c)
    const max=tri.a.clone().max(tri.b).max(tri.c)
    for(let x=cell(min.x);x<=cell(max.x);x++)for(let y=cell(min.y);y<=cell(max.y);y++)
      for(let z=cell(min.z);z<=cell(max.z);z++){
        const k=key(x,y,z)
        if(!grid.has(k))grid.set(k,[])
        grid.get(k).push(tri)
      }
  }
  return (p,tolerance=reach)=>{
    for(let x=cell(p.x)-1;x<=cell(p.x)+1;x++)for(let y=cell(p.y)-1;y<=cell(p.y)+1;y++)
      for(let z=cell(p.z)-1;z<=cell(p.z)+1;z++){
        const tris=grid.get(key(x,y,z))
        if(tris)for(const tri of tris)if(tri.closestPointToPoint(p,hit).distanceToSquared(p)<=tolerance*tolerance)return true
      }
    return false
  }
}

function regions(mask,side,diagonal=false,record){
  const steps=[-side,side,-1,1]
  if(diagonal)steps.push(-side-1,-side+1,side-1,side+1)
  let largest=0,dots=0,total=0
  const queue=new Int32Array(mask.length)
  for(let i=0;i<mask.length;i++)if(mask[i]){
    queue[0]=i;mask[i]=0
    let end=1
    for(let j=0;j<end;j++){
      const n=queue[j]
      for(const delta of steps){
        const k=n+delta
        if(!mask[k]||Math.abs(k%side-n%side)>1)continue
        queue[end++]=k;mask[k]=0
      }
    }
    record?.(i,end)
    largest=Math.max(largest,end)
    if(end<16)dots+=end
    total+=end
  }
  return {largest,specks:dots/total}
}

// Use a crop containing the whole tree and a clear border. The first
// component reaches the outside sky and is not an opening in the crown.
export function skyWindows({image,side}){
  const mask=Uint8Array.from({length:side*side},(_,i)=>image[5*i+4]<.25)
  const holes=[]
  regions(mask,side,false,(i,size)=>{if(i)holes.push(size)})
  return holes.sort((a,b)=>b-a)
}

export function beechDetail({geometry,count,image,side,foliage,zbuffer,d,focal,eyeY},length){
  const onWood=woodDistance(geometry,count,length)
  const p=new V(),dark=new Uint8Array(side*side)
  let total=0,loose=0,upper=0,light=0
  for(let k=0;k<dark.length;k++){
    const x=k%side,y=Math.floor(k/side)
    let cover=0
    for(let j=4*k;j<4*k+4;j++)if(foliage[j]){
      const z=zbuffer[j],step=(d-z)/focal
      p.set((x+.5-side/2)*step,eyeY+(y+.5-side/2)*step,z)
      if(!onWood(p))loose++
      cover++;total++
    }
    if(!cover||y<side*.53)continue
    upper+=cover
    const luma=.2126*image[5*k]+.7152*image[5*k+1]+.0722*image[5*k+2]
    light+=luma*cover
    if(cover===4&&luma<.34)dark[k]=1
  }
  return {lump:regions(dark,side).largest,unsupported:loose/total,area:upper/4,light:light/upper}
}

// At full coverage a fan can look connected in projection even if the
// centre of its card floats in front of the nearest strip.
export function unrootedFans({geometry,count},length){
  const onWood=woodDistance(geometry,count,length)
  const {loose,position}=geometry.attributes,p=new V(),q=new V()
  let missing=0
  for(let i=0;i<position.count-3;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    p.fromBufferAttribute(position,i).lerp(q.fromBufferAttribute(position,i+3),.5)
    if(!onWood(p,1e-4))missing++
    i+=3
  }
  return missing
}

// Count tiny isolated groups on the actual hanging sheets. Test before
// downsampling so overlap on the screen cannot hide a missing strand.
export function strandSpecks({geometry,atlas:{width,data}}){
  const {uv,loose}=geometry.attributes
  const cells=new Set()
  let worst=0
  for(let i=0;i<loose.count-3;i++){
    if(loose.getX(i)!==0||loose.getX(i+1)!==1)continue
    const x=width*uv.getX(i),y=width*uv.getY(i),n=width*uv.getY(i+1)-y
    i+=3
    if(cells.has(y*width+x))continue
    cells.add(y*width+x)
    const mask=new Uint8Array(n*n)
    for(let v=0;v<n;v++)for(let u=0;u<n;u++)mask[v*n+u]=data[4*((y+v)*width+x+u)+3]>58
    worst=Math.max(worst,regions(mask,n,true).specks)
  }
  return worst
}

export function tipCoverage({foliage,side,d,focal,eyeY},height){
  function area(fraction){
    const y=Math.round((fraction*height-eyeY)/d*focal+side/2)
    const r=Math.ceil(side*.004)
    let sum=0
    for(let k=4*side*(y-r);k<4*side*(y+r+1);k++)sum+=foliage[k]
    return sum
  }
  return area(.89)/Math.min(area(.86),area(.92))
}
