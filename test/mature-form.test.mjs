import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {Ray,Vector3} from 'three'
import {groveFloor} from '../lab/mature-light.js'
import {matureView} from '../lab/mature-view.js'
import {growMatureTree,frames} from '../src/mature.js'
import {createMatureGrove} from '../src/mature-grove.js'
import {closeTwig} from '../src/mature-close.js'
import {grain,treeSkin} from '../src/tree-skin.js'

function lowerForks(kind){
  const {nodes,woodForm}=frames.get(growMatureTree(kind,{seed:42}))
  const {points,normals,faces,coords,grown}=treeSkin(nodes,woodForm,0)
  const R=woodForm.stem.R,forks=[]
  for(let i=woodForm.stem.next;i<nodes.length&&forks.length<3;i++){
    const n=nodes[i]
    if(n.radius<.63*R||n.p.y>8)continue
    const branch=nodes[n.kids.find(j=>j!==i+1&&grown.has(j)&&nodes[j].radius>.18*R&&nodes[j].dir.dot(n.dir)<.89)]
    if(!branch)continue
    const out=branch.dir.clone().addScaledVector(n.dir,-n.dir.dot(branch.dir)).normalize()
    forks.push({n,out,branch,r:branch.radius,across:out.clone().cross(n.dir)})
  }
  assert.equal(forks.length,3)
  for(let i=0;i<points.length;i++)points[i].addScaledVector(normals[i],coords[i][2])
  return {points,faces,coords,R,forks}
}

test('the first beech bough sweeps into the stem and the leader narrows above it',()=>{
  const {points,faces,forks:[{n,out,r,across}]}=lowerForks('beech')
  const ray=new Ray(),hit=new Vector3()
  function distance(origin,dir){
    ray.set(origin,dir)
    let nearest=Infinity
    for(let i=0;i<faces.length;i+=3){
      if(ray.intersectTriangle(points[faces[i]],points[faces[i+1]],points[faces[i+2]],false,hit))
        nearest=Math.min(nearest,origin.distanceTo(hit))
    }
    assert.ok(Number.isFinite(nearest))
    return nearest
  }
  const below=n.p.clone().addScaledVector(n.dir,-1.55*r)
  const above=n.p.clone().addScaledVector(n.dir,1.55*r)
  const other=across.clone().negate()
  const diameter=p=>distance(p,across)+distance(p,other)
  assert.ok(diameter(above)<.987*diameter(below))
  // Approach from below. A bulb followed by a horizontal shelf would
  // lift away from the stem early and then stall along the branch.
  const wall=distance(below,out)
  const h=Array.from({length:10},(_,i)=>
    distance(below.clone().addScaledVector(out,wall+(i+.5)*r/8),n.dir)/r)
  assert.ok(h[0]<.35&&h[3]-h[0]>.34&&h[8]-h[3]>.22,h.join(' '))
  for(let i=1;i<h.length;i++)assert.ok(h[i]>h[i-1],h.join(' '))
})

test('a raised bark ridge crosses both cheeks of the low linden fork',()=>{
  const {points,faces,forks:[{n,out,across,r}]}=lowerForks('linden')
  // Sweep crosswise above the branch axis. On either cheek the ridge
  // must stand proud of the chord between its flanks.
  const hit=new Vector3()
  for(const side of [-1,1]){
    const ray=new Ray(new Vector3(),across.clone().multiplyScalar(-side))
    function height(t){
      ray.origin.copy(n.p).addScaledVector(out,n.radius+t*r)
        .addScaledVector(n.dir,.93*r).addScaledVector(across,side*2.7*r)
      let d=Infinity
      for(let i=0;i<faces.length;i+=3){
        if(ray.intersectTriangle(points[faces[i]],points[faces[i+1]],points[faces[i+2]],false,hit))
          d=Math.min(d,hit.distanceTo(ray.origin))
      }
      assert.ok(Number.isFinite(d))
      return 2.7-d/r
    }
    const a=height(-.35),b=height(.07)
    let ridge=0
    for(let i=1;i<6;i++)ridge=Math.max(ridge,height(-.35+.07*i)-a-(b-a)*i/6)
    assert.ok(ridge>.034&&ridge<.19,'ridge height in branch radii '+ridge)
  }
})

test('bark retains its scale over the lower saddles, including the return across the crotch',()=>{
  for(const kind of ['beech','oak','linden','birch']){
    const {points,faces,coords,R,forks}=lowerForks(kind)
    const wrap=u=>u-2*Math.PI*R*Math.round(u/(2*Math.PI*R))
    const p=new Vector3(),ab=new Vector3(),ac=new Vector3(),grad=new Vector3()
    let area=0,stretched=0,pinched=0,length=0,kinks=0
    for(const {n,out,branch,r,across} of forks){
      const angles=new Map()
      for(let i=0;i<faces.length;i+=3){
        const a=faces[i],b=faces[i+1],c=faces[i+2]
        p.copy(points[a]).add(points[b]).add(points[c]).multiplyScalar(1/3)
        // The first birch spur opens on the grain return just beyond
        // the saddle. The paper bands must also cross this smaller lip.
        const spur=kind==='birch'&&p.distanceTo(branch.p)<1.87*r
        p.sub(n.p)
        const x=p.dot(out),y=p.dot(n.dir)
        if(!spur&&(x<Math.min(.6*n.radius,n.radius-.52*r)||x>n.radius+1.6*r||
          y< -1.55*r||y>1.95*r||Math.abs(p.dot(across))>1.52*r))continue
        // Singular values of the surface-to-bark map in metres. Weight
        // by triangle area so a finer cage alone cannot pass the test.
        ab.subVectors(points[b],points[a]);ac.subVectors(points[c],points[a])
        const d=grad.crossVectors(ab,ac).length()
        const ux=wrap(coords[b][0]-coords[a][0]),uy=wrap(coords[c][0]-coords[a][0])
        const vx=coords[b][1]-coords[a][1],vy=coords[c][1]-coords[a][1]
        const det=Math.abs(ux*vy-uy*vx)/d
        if(spur)assert.ok(det>.17,'collapsed birch spur')
        const norm=(u,v)=>grad.copy(ab).multiplyScalar(v).addScaledVector(ac,-u).lengthSq()
        const trace=(norm(ux,uy)+norm(vx,vy))/(d*d)
        const max=Math.sqrt(.5*(trace+Math.sqrt(Math.max(0,trace*trace-4*det*det))))
        const min=det/max
        assert.ok(Number.isFinite(min))
        area+=d
        if(min<.3||max>3)stretched+=d
        if(min<.12)pinched+=d
        // Compare the fibre tangent on both faces in the frame of the
        // shared edge. The dihedral angle itself is not a grain kink.
        const fibre=ac.clone().multiplyScalar(ux).addScaledVector(ab,-uy)
        const normal=ab.clone().cross(ac).normalize()
        for(let j=0;j<3;j++){
          const l=faces[i+j],m=faces[i+(j+1)%3]
          const edge=points[m].clone().sub(points[l])
          const angle=Math.atan2(grad.crossVectors(edge,fibre).dot(normal),edge.dot(fibre))
          const opposite=angles.get(m*points.length+l)
          if(opposite!==undefined){
            length+=edge.length()
            if(Math.abs(Math.cos(angle-opposite))<Math.SQRT1_2)kinks+=edge.length()
          }
          angles.set(l*points.length+m,angle)
        }
      }
    }
    assert.ok(area>R*R&&length>R)
    assert.ok(kinks<.065*length,kind+' sharp turns '+kinks/length)
    assert.ok(stretched<.08*area,kind+' distorted area '+stretched/area)
    assert.ok(pinched<.035*area,kind+' collapsed area '+pinched/area)
  }
})

test('contact banks cover the toes and meet the soil in a shallow slope',()=>{
  const ray=new Ray(),hit=new Vector3()
  function surface(points,index,R){
    const base=[]
    for(let i=0;i<index.length;i+=3){
      const a=points[index[i]],b=points[index[i+1]],c=points[index[i+2]]
      if(Math.min(a.y,b.y,c.y)<.5*R&&Math.max(a.y,b.y,c.y)>=0)base.push(a,b,c)
    }
    return (origin,dir)=>{
      ray.set(origin,dir)
      let distance=Infinity
      for(let i=0;i<base.length;i+=3){
        if(ray.intersectTriangle(base[i],base[i+1],base[i+2],false,hit))
          distance=Math.min(distance,origin.distanceTo(hit))
      }
      assert.ok(Number.isFinite(distance))
      return distance
    }
  }
  // Include two crowded feet with five ribs and narrow gaps.
  for(const [kind,seed] of [['oak',42],['beech',42],['linden',42],['birch',42],['beech',2],['birch',156]]){
    const tree=growMatureTree(kind,{seed}),{nodes,woodForm:f}=frames.get(tree)
    const {R}=f.stem,down=new Vector3(0,-1,0)
    const contact=JSON.parse(JSON.stringify(tree.ground))
    assert.ok(contact.mound.length>=36)
    const floor=groveFloor(THREE,contact)
    const p=floor.attributes.position
    const grade=surface(Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i)),floor.index.array,R)
    for(const {at,rise,run} of contact.mound){
      assert.ok(rise>.08*R&&rise<.33*R&&run>rise*5)
      const dir=new Vector3(...at).normalize(),r=Math.hypot(...at)
      const point=new Vector3(...at).setY(R)
      assert.ok(Math.abs(R-grade(point,down)-rise)<1e-5)
      assert.ok(Math.abs(R-grade(point.addScaledVector(dir,run+.1*R),down))<1e-5)
      assert.ok(r>R*.45)
    }
    for(const level of [0,1]){
      const {points,normals,coords,faces}=treeSkin(nodes,f,level)
      if(!level)for(let i=0;i<points.length;i++)points[i].addScaledVector(normals[i],coords[i][2])
      const wall=surface(points,faces,R)
      // Shoot along the broadest part of each buttress, from inside.
      for(const rib of f.buttresses){
        const axis=new Vector3(),origin=new Vector3()
        let farthest=0
        for(let i=-6;i<=6;i++){
          const a=rib.a+i*.046,dir=new Vector3(Math.cos(a),0,Math.sin(a))
          const d=wall(origin.set(0,.19*R,0),dir)
          if(d>farthest){farthest=d;axis.copy(dir)}
        }
        const foot=h=>wall(origin.set(0,h*R,0),axis)
        const height=r=>R-grade(origin.copy(axis).multiplyScalar(r).setY(R),down)
        assert.ok(height(foot(.04))>.04*R,'toe above soil')
        assert.ok(height(foot(.34))<.34*R,'bank hides buttress')
        // Find the wood/soil intersection, then estimate the slope
        // locally. A wide base alone can hide a steep final section.
        let low=.04,high=.34
        for(let i=0;i<6;i++){
          const h=(low+high)*.5
          if(height(foot(h))>h*R)low=h
          else high=h
        }
        const reach=foot(low-.02)-foot(high+.02)
        const angle=Math.atan2((high-low+.04)*R,reach)
        assert.ok(angle>0&&angle<Math.PI/6,kind+' seed '+seed+' steep toe at level '+level)
      }
    }
    floor.dispose()
  }
})

test('birch cork grows from the foot in connected plates with deep cuts and islands of paper',()=>{
  const pigment=new THREE.Color(),width=96,rows=40
  for(const seed of [7,23,42]){
    const {woodForm:f}=frames.get(growMatureTree('birch',{seed}))
    const field=new Uint8Array(width*rows)
    let paper=0,cuts=0,cork=0
    for(let i=0;i<field.length;i++){
      const u=(i%width/width-.5)*2*Math.PI*f.stem.R,y=Math.floor(i/width)*.021
      const h=grain(f,u,y,pigment.setScalar(1))
      if(pigment.g<.315){
        field[i]=1;cork++
        if(h<-.006)cuts++
      }
      if(pigment.g>.71)paper++
    }
    // Flood from grade, wrapping across the azimuth seam. Independent
    // dark stamps have very little connected area even at high coverage.
    const queue=[]
    for(let i=0;i<width;i++)queue.push(i)
    let connected=0
    while(queue.length){
      const i=queue.pop()
      if(!field[i])continue
      connected++;field[i]=0
      queue.push(i-width,i+width,i%width?i-1:i+width-1,(i+1)%width?i+1:i+1-width)
    }
    assert.ok(cork>.37*field.length&&paper>.1*field.length)
    assert.ok(connected>.85*cork&&cuts>.06*cork)
  }
})

// Extract the actual boundary after near refinement. The geometry is
// indexed, so each shared edge has exactly one reverse edge.
function margins(twig,mesh,j,rows){
  const first=twig.blades[j]-3*Math.floor(rows/2),tip=first+3*(rows-1)
  const v=i=>new Vector3().fromBufferAttribute(mesh.position,i)
  const origin=v(first),axis=v(tip).sub(origin),length=axis.length()
  axis.normalize()
  const across=v(twig.blades[j]+2).sub(v(twig.blades[j]+1)).normalize()
  const normal=across.clone().cross(axis).normalize()
  across.crossVectors(axis,normal)
  const span=(mesh.index.length-twig.woodIndices)/twig.blades.length
  const start=twig.woodIndices+span*j,n=mesh.position.count
  const edge=new Set()
  for(let i=start;i<start+span;i+=3){
    const p=v(mesh.index[i]),b=v(mesh.index[i+1]),c=v(mesh.index[i+2])
    assert.ok(b.sub(p).cross(c.sub(p)).normalize().dot(normal)>.65,'folded blade')
    for(let k=0;k<3;k++){
      const a=mesh.index[i+k],b=mesh.index[i+(k+1)%3]
      if(!edge.delete(n*b+a))edge.add(n*a+b)
    }
  }
  const next=new Map()
  for(const key of edge)next.set(Math.floor(key/n),key%n)
  const sides=[[],[]]
  let i=first,side=0
  for(let k=0;k<=next.size;k++){
    const p=v(i).sub(origin).divideScalar(length)
    const xy=[Math.abs(p.dot(across)),p.dot(axis)]
    sides[side].push(xy)
    if(i===tip)sides[++side].push(xy)
    i=next.get(i)
  }
  return sides
}
test('linden lobes curve behind the petiole and birch margins have paired teeth',()=>{
  for(const kind of ['linden','birch']){
    const tree=growMatureTree(kind,{seed:42}),{woodForm:f}=frames.get(tree)
    for(const twig of tree.twigs){
      const mesh=closeTwig(twig,f,0,0,1024)
      for(let j=0;j<twig.blades.length;j++){
        for(const side of margins(twig,mesh,j,f.outline.length)){
          if(side[0][1]>.5)side.reverse()
          if(kind==='linden'){
            const lobe=side.filter(([,y])=>y<-.03)
            assert.ok(lobe.length>=6&&Math.min(...lobe.map(p=>p[1]))<-.061)
            assert.ok(lobe.at(-1)[0]-lobe[0][0]>.18)
          }else{
            // Distance beyond the chord between neighbouring sinuses.
            const teeth=[]
            for(let k=1;k+1<side.length;k++){
              const [a,b]=side[k-1],[x,y]=side[k],[c,d]=side[k+1]
              const h=((x-a)*(d-b)-(y-b)*(c-a))/Math.hypot(c-a,d-b)
              if(h>.004)teeth.push(h)
            }
            assert.ok(teeth.length>=12&&teeth.length<=18,teeth.toString())
            assert.ok(teeth.filter(h=>h>.017).length>=4)
            assert.ok(teeth.filter(h=>h<.014).length>=4)
            assert.ok(teeth.filter((h,i)=>teeth[i+1]>1.25*h).length>=5)
          }
        }
      }
    }
  }
})

test('oak and linden crown gaps vary in bearing even for the same growth history',()=>{
  function opening(kind,seed){
    const tree=growMatureTree(kind,{seed}),{tips,woodForm}=frames.get(tree)
    assert.equal(woodForm.history,2)
    let narrow=Infinity,bearing
    for(let i=0;i<24;i++){
      const yaw=Math.PI*i/12
      let reach=0
      for(const {p} of tips)if(p.y>.4*tree.height&&p.y<.72*tree.height)
        reach=Math.max(reach,p.x*Math.cos(yaw)+p.z*Math.sin(yaw))
      if(reach<narrow){narrow=reach;bearing=yaw}
    }
    return bearing
  }
  const seeds=[11,14,15,21,35,41,42,48,56,64,67]
  const oak=seeds.map(s=>opening('oak',s)),linden=seeds.map(s=>opening('linden',s))
  for(const series of [oak,linden]){
    const sectors=new Set(series.map(a=>Math.floor(4*a/Math.PI)))
    assert.ok(sectors.size>=4,'crown loss locked to one side')
  }
  const aligned=oak.reduce((sum,a,i)=>sum+Math.cos(a-linden[i]),0)/seeds.length
  assert.ok(Math.abs(aligned)<.5,'same gap on both crowns')
})

test('beech clusters at 60 m tilt in both directions around their buds',()=>{
  const tree=growMatureTree('beech',{seed:42})
  const grove=createMatureGrove([tree],[{at:[0,0,0]}])
  try{
    const camera=new THREE.PerspectiveCamera()
    camera.position.z=60
    grove.update(camera)
    const middle=grove.group.children[1]
    assert.ok(middle.visible&&middle.geometry.drawRange.count<=6000*3)
    const {position:p,rind,loose}=middle.geometry.attributes
    let up=0,down=0,total=0
    const a=new Vector3(),b=new Vector3()
    for(let i=0;i<p.count-3;i++){
      if(rind.getX(i)>0||loose.getX(i)||loose.getX(i+1)!==1)continue
      a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+2)
      const tilt=(b.y-a.y)/b.distanceTo(a)
      if(tilt>.18)up++
      if(tilt<-.18)down++
      total++;i+=3
    }
    assert.ok(total>400&&up>.26*total&&down>.26*total)
  }finally{grove.dispose()}
})

test('inspection cameras orbit the same leaf, fork and stem at all three angles',()=>{
  for(const kind of ['oak','beech','linden','birch']){
    const tree=growMatureTree(kind,{seed:42})
    for(const view of ['leaf','joint','root','bark1','bark3','bark10','crown60']){
      const shots=[0,1,2].map(i=>matureView(view,tree,i))
      const [first]=shots
      const range={bark1:1,bark3:3,bark10:10,crown60:60}[view]
      for(const [i,{eye,target}] of shots.entries()){
        if(range)assert.ok(Math.abs(Math.hypot(eye.x,eye.z)-range)<1e-6)
        if(view==='leaf')assert.ok(Math.abs(eye.distanceTo(target)-.4)<1e-6)
        if(view==='leaf'||view==='joint'){
          assert.ok(target.equals(first.target))
          assert.ok(eye.length()<8)
        }
        const next=shots[(i+1)%3]
        assert.ok(eye.clone().sub(target).angleTo(next.eye.clone().sub(next.target))>.38)
      }
    }
  }
})
