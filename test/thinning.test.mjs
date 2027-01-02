import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {createCrop,createTallGrass,createWildPlant} from 'weedsjs'

// Work out a vertex position on the CPU from the node graph of the material.
// It knows only the nodes that the vertex stage of a field uses.
const swizzle={x:0,y:1,z:2,w:3,r:0,g:1,b:2,a:3}
const list=v=>v?.isColor?[v.r,v.g,v.b]:v?.toArray?v.toArray():v
const map=(f,...args)=>{
  const n=Math.max(...args.map(a=>Array.isArray(a)?a.length:0)),at=(a,i)=>Array.isArray(a)?a[i]??a[0]:a
  return n?Array.from({length:n},(_,i)=>f(...args.map(a=>at(a,i)))):f(...args)
}
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const binary={'+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>a/b,'%':(a,b)=>a%b,'>':(a,b)=>a>b,'<':(a,b)=>a<b,
  '>=':(a,b)=>a>=b,'<=':(a,b)=>a<=b,'==':(a,b)=>a===b,'!=':(a,b)=>a!==b,'&&':(a,b)=>a&&b,'||':(a,b)=>a||b}
const math={min:Math.min,max:Math.max,sin:Math.sin,cos:Math.cos,abs:Math.abs,sqrt:Math.sqrt,floor:Math.floor,exp:Math.exp,
  negate:x=>-x,oneMinus:x=>1-x,fract:x=>x-Math.floor(x),sign:Math.sign,step:(a,x)=>x<a?0:1,pow:Math.pow,saturate:x=>clamp(x,0,1),clamp,
  mix:(a,b,t)=>a+(b-a)*t,smoothstep:(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}}
function evaluate(root,read){
  const known=new Map()
  function at(n){
    if(known.has(n))return known.get(n)
    const v=value(n)
    known.set(n,v)
    return v
  }
  function value(n){
    const type=n.type
    if(n.isConstNode||n.isUniformNode)return list(n.value)
    if(type==='AttributeNode')return read(n.getAttributeName())
    if(type==='SplitNode'){const v=at(n.node),out=[...n.components].map(c=>Array.isArray(v)?v[swizzle[c]]:v);return out.length>1?out:out[0]}
    if(type==='JoinNode')return n.nodes.flatMap(at)
    if(type==='OperatorNode')return map(binary[n.op]??assert.fail('operator '+n.op),at(n.aNode),at(n.bNode))
    if(type==='ConditionalNode')return at(n.condNode)?at(n.ifNode):at(n.elseNode)
    if(type==='ConvertNode'){
      const v=at(n.node),size=Number(/vec(\d)/.exec(n.convertTo)?.[1]??1)
      return size===1?Number(Array.isArray(v)?v[0]:v):Array.isArray(v)?v.slice(0,size):Array(size).fill(Number(v))
    }
    if(type==='MathNode'){
      const a=at(n.aNode),b=n.bNode&&at(n.bNode),c=n.cNode&&at(n.cNode)
      if(n.method==='length')return Math.hypot(...[a].flat())
      if(n.method==='dot')return dot(a,b)
      if(n.method==='normalize')return a.map(v=>v/Math.hypot(...a))
      const f=math[n.method]??assert.fail('function '+n.method)
      return map(f,...[a,b,c].filter(v=>v!==undefined&&v!==null))
    }
    if(n.node)return at(n.node)
    assert.fail('node '+type)
  }
  return at(root)
}

// The same plant at the same distance, once with its own end and once without one.
function pose(field,end,distance,vertices){
  const mesh=field.group.children.find(m=>m.isMesh),g=mesh.geometry
  const root=[0,.3,0,1]
  const own={root,zone:[1,end,.02,-.01]}
  return vertices.map(i=>evaluate(mesh.material.positionNode,name=>{
    if(own[name])return own[name]
    const a=g.getAttribute(name)
    return Array.from({length:a.itemSize},(_,k)=>a.getComponent(a.isInstancedBufferAttribute||a.data?.isInstancedInterleavedBuffer?0:i,k))
  })).map(p=>p.map((v,k)=>v-root[k]))
}
const options={extent:4,distance:16,seed:5,quality:1,castShadow:false}
for(const [name,make] of Object.entries({
  woodFern:o=>createWildPlant({...o,species:'woodFern'}),maize:o=>createCrop({...o,species:'maize'}),
  sunflower:o=>createCrop({...o,species:'sunflower'}),wheat:o=>createCrop({...o,species:'wheat'}),
  reeds:o=>createTallGrass({...o,species:'reeds'}),hay:o=>createTallGrass({...o,species:'hay'})
}))test(name+' keeps its proportions while it thins out',t=>{
  const field=make(options),camera=new PerspectiveCamera(60,1,.01,100)
  t.after(()=>field.dispose())
  const mesh=()=>field.group.children.find(m=>m.isMesh)
  const end=6,scales=[]
  for(let d=2;d<=end+.01;d+=.25){
    camera.position.set(0,1.6,d);camera.lookAt(0,.5,0);camera.updateMatrixWorld()
    field.update(camera,1.3,.8)
    const n=mesh().geometry.getAttribute('position').count
    const vertices=Array.from({length:24},(_,i)=>Math.floor((i+.5)*n/24))
    const whole=pose(field,1e4,d,vertices),thinned=pose(field,end,d,vertices)
    const far=whole.map(p=>Math.hypot(...p)),tallest=far.indexOf(Math.max(...far))
    const scale=Math.hypot(...thinned[tallest])/far[tallest]
    // One factor for width, depth and height of every part, wind included.
    for(const [i,p] of whole.entries())for(let k=0;k<3;k++){
      const error=Math.abs(thinned[i][k]-p[k]*scale)
      if(!(error<1e-6))assert.fail(`${name} at ${d} m: axis ${k} is off by ${error}`)
    }
    scales.push(scale)
  }
  assert.ok(scales[0]>.999,'whole from close by')
  assert.ok(scales.at(-1)<1e-6,'gone at its end')
  for(let i=1;i<scales.length;i++)assert.ok(scales[i]<=scales[i-1]+1e-9&&scales[i-1]-scales[i]<.3,'no sudden change')
})

test('without thinning every plant of a small planting stays',t=>{
  const camera=new PerspectiveCamera(60,1,.01,100)
  camera.position.set(0,1.6,14);camera.lookAt(0,0,0);camera.updateMatrixWorld()
  const count=thinning=>{
    const field=createWildPlant({species:'woodFern',extent:3,distance:30,thinning,castShadow:false})
    t.after(()=>field.dispose())
    field.update(camera,0,0)
    return field.group.children.reduce((n,m)=>n+(m.visible?m.geometry.instanceCount:0),0)
  }
  const all=count(0),thinned=count(1)
  assert.ok(all>=70&&thinned<all*.8,thinned+' of '+all)
  assert.throws(()=>createWildPlant({species:'woodFern',thinning:2}),/thinning/)
})

test('leaves keep their shape while the distant model takes over',t=>{
  for(const [species,standAt] of [['hazel',13],['redCurrant',10.6],['calendula',6.5]]){
    const camera=new PerspectiveCamera(60,1,.01,100),band=Math.min(1.45,standAt*.2)
    const make=standAt=>{
      const field=createWildPlant({species,roots:[{x:0,z:0,variant:1}],distance:30,standAt,castShadow:false})
      t.after(()=>field.dispose())
      return field
    }
    const changing=make(standAt),whole=make(false)
    let both=0,between=0
    for(let d=standAt+band;d>=standAt-band;d-=band/12){
      camera.position.set(0,.6,d);camera.lookAt(0,.5,0);camera.updateMatrixWorld()
      for(const field of [changing,whole])field.update(camera,0,0)
      const shown=changing.group.children.filter(m=>m.isMesh&&m.visible)
      if(shown.length>1)both++
      const plain=whole.group.children.find(m=>m.isMesh&&m.visible),real=shown.find(m=>m.geometry.getAttribute('hinge').getW(0)>=0)
      if(!real)continue
      const {index,drawRange}=real.geometry,kind=real.geometry.getAttribute('organ')
      const at=(mesh,i)=>evaluate(mesh.material.positionNode,name=>{
        const a=mesh.geometry.getAttribute(name)
        return Array.from({length:a.itemSize},(_,k)=>a.getComponent(a.isInstancedBufferAttribute||a.data?.isInstancedInterleavedBuffer?0:i,k))
      })
      for(let n=0;n<20;n++){
        const i=drawRange.start+3*Math.floor(drawRange.count/3*(n+.5)/20),a=index.getX(i),b=index.getX(i+1)
        if(kind.getX(a)!==1)continue
        const [now,then]=[real,plain].map(mesh=>{const p=at(mesh,a),q=at(mesh,b);return p.map((v,k)=>q[k]-v)})
        const long=Math.hypot(...then),scale=Math.hypot(...now)/long
        assert.ok(scale<1.02,species+' leaf does not grow')
        if(scale>.02&&scale<.98)between++
        // A leaf may become smaller, never slimmer.
        for(let k=0;k<3;k++)assert.ok(Math.abs(now[k]-then[k]*scale)<long*.05,`${species} at ${d.toFixed(2)} m, axis ${k}`)
      }
    }
    assert.ok(both>4&&between>4,`${species} changes step by step ${both} ${between}`)
  }
})
