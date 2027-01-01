import test from 'node:test'
import assert from 'node:assert/strict'
import {barkCharts} from '../src/canopy/bark.js'
import {foliage} from '../src/canopy/habits.js'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {unpack} from '../lab/packed.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {treeName} from '../src/canopy/prepare.js'
import {growCanopy} from '../src/canopy/tree.js'
import {crownProfile} from '../scripts/canopy-coverage.mjs'
import {stand,row,waiting,mantle} from '../lab/stands.js'

// Mean and spread of bark as paint times chart, in linear light.
function look(kind){
  const c=barkCharts(kind,256),paint=foliage[kind].bark,mean=[0,0,0],square=[0,0,0]
  const n=c.width*c.height
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){const v=paint[j]*2*(c.colour[4*i+j]/255)**2;mean[j]+=v/n;square[j]+=v*v/n}
  return {mean,spread:square.map((v,j)=>Math.sqrt(v-mean[j]**2)),c}
}

test('oak bark reflects as much light as measured bark',()=>{
  // Juola, Hovi and Rautiainen, Ecology and Evolution 2022, figure 3: about
  // .19 red, .165 green and .115 blue, with a spread of .07.
  const {mean,spread}=look('oak')
  for(const [j,v] of [.19,.165,.115].entries())assert.ok(Math.abs(mean[j]-v)<.035,'channel '+j+' '+mean[j])
  assert.ok(spread[1]>.02&&spread[1]<.09,'spread '+spread[1])
})

test('no bark is painted black or white',()=>{
  for(const kind of ['oak','beech','lime','hornbeam']){
    const {c}=look(kind),paint=foliage[kind].bark,light=[]
    for(let i=0;i<c.width*c.height;i+=3)light.push(paint[1]*2*(c.colour[4*i+1]/255)**2)
    light.sort((a,b)=>a-b)
    assert.ok(light[light.length*.01|0]>.02,kind+' darkest '+light[light.length*.01|0])
    assert.ok(light[light.length*.99|0]<.45,kind+' brightest '+light[light.length*.99|0])
  }
})

const size=(kind,habit,seed)=>{
  const tree=growCanopy(kind,{seed,height:18,habit}),trunk=tree.nodes.filter(n=>!n.order)
  const breast=trunk.reduce((a,n)=>Math.abs(n.y-1.3)<Math.abs(a.y-1.3)?n:a)
  const fork=Math.min(...tree.nodes.filter(n=>n.order===1&&n.radius>.04).map(n=>tree.nodes[n.parent].y))
  return {tree,thick:2*breast.radius,fork}
}

test('a forest beech is slim and bare for the lower half',()=>{
  const {tree,thick,fork}=size('beech',stand[0],1)
  assert.ok(tree.height>28&&tree.height<37,'height '+tree.height)
  assert.ok(thick>.30&&thick<.55,'thick '+thick)
  assert.ok(fork>.45*tree.height,'first fork '+fork)
})

test('open oaks keep a deep skirt on independently attached, load-bearing limbs',()=>{
  for(const seed of seedsOf.oak){
    const tree=growCanopy('oak',{seed,later(){}})
    const {bands,base,top,inside,limbs}=crownProfile(tree)
    assert.ok(base>1.5&&base<3.1&&top>16,'shoot height percentiles '+seed+' '+base+' '+top)
    assert.ok(bands[0]+bands[1]>tree.count*.055&&bands.slice(1).every(n=>n>200),'2 m bands '+seed+' '+bands)
    assert.ok(inside>.135&&inside<.33,'inner foliage '+seed+' '+inside)
    const span=limbs.at(-1)-limbs[0]
    assert.ok(limbs.length>=10&&span>=2&&span<=5&&limbs.every((h,i)=>!i||h-limbs[i-1]>.12),'limb heights '+seed+' '+limbs)
    assert.ok(tree.wood[2].index.length/3<30000&&tree.wood[3].index.length/3<4000,'coarse wood '+seed)
  }
})

test('limes of an avenue differ in girth and height of the fork',()=>{
  const all=row.map((habit,i)=>size('lime',habit,[1,2,3,5,9][i]))
  const spread=key=>Math.max(...all.map(t=>t[key]))/Math.min(...all.map(t=>t[key]))
  assert.ok(spread('thick')>1.25,'girth '+spread('thick'))
  assert.ok(spread('fork')>1.5,'fork '+spread('fork'))
  for(const [i,{tree}] of all.entries()){
    const {base,limbs,bands,loads,bare}=crownProfile(tree),p=tree.packets,w=tree.wood[2]
    assert.ok(limbs.length>=8&&limbs.at(-1)-limbs[0]<5&&limbs.at(-1)-limbs[0]>2,'forks '+tree.seed+' '+limbs)
    assert.ok(limbs.every((h,j)=>!j||h-limbs[j-1]>.12),'shared fork '+tree.seed)
    assert.ok(base>4&&base<5.6&&bands[2]>500,'lower crown '+tree.seed+' '+base)
    assert.ok(bare===0&&Math.min(...loads.slice(0,3))>=400,'live tips without leaves '+bare+' leafy nodes per limb '+loads)
    let foot=0,rods=0
    for(let k=0;k<tree.count*12;k+=12)if(p[k+1]<1.4){
      foot++
      assert.ok(p[k+11]<0,'unshaded foot spray')
    }
    for(let k=0;k<w.position.length;k+=3)if(w.graft[k+2]>=0&&w.position[k+1]>.08&&w.position[k+1]<1.3&&w.bough[k/3*4+2]<.011)rods++
    assert.ok(row[i].sprouts?foot>=row[i].sprouts&&rods>=foot:!foot,'foot shoots and rod vertices '+foot+' '+rods)
  }
})

test('the tree that ships with the demo is the one that would grow',async()=>{
  const stored=unpack(new Uint8Array(gunzipSync(readFileSync(new URL('../lab/start.bin',import.meta.url)))).buffer),[[name,tree]]=stored
  const seed=seedsOf.oak[0],own=growCanopy('oak',{seed,height:18,age:1,later(){}})
  assert.ok(name===treeName('tree','oak',seed),name)
  assert.ok(Buffer.from(tree.packets.buffer).equals(Buffer.from(own.packets.buffer)),'run scripts/bake-start.mjs again')
  const a=tree.wood[2].position,b=own.wood[2].position
  assert.ok(a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<.0005),'wood')
  const {packets:p,volume:v}=tree
  let inside=0,n=0,outside=0,m=0
  for(let i=0;i<tree.count*12;i+=12){
    const cell=k=>Math.min(47,Math.max(0,Math.floor((p[i+k]-v.low[k])*48/v.size)))
    const sky=v.data[2*(cell(0)+48*cell(1)+48*48*cell(2))+1]/255,r=Math.hypot(p[i],p[i+2])
    if(r<4&&p[i+1]<12){inside+=sky;n++}
    if(r>7&&p[i+1]>7){outside+=sky;m++}
  }
  assert.ok(n>300&&m>300&&inside/n<.7*outside/m,'sky in the core and on the rim '+inside/n+' '+outside/m)
})

test('every form of the demo grows, also young ones with few boughs',()=>{
  for(const seed of seedsOf.beech){
    assert.ok(growCanopy('beech',{seed,height:10,age:.3,habit:waiting,later(){}}).count>300,'waiting '+seed)
    assert.ok(growCanopy('beech',{seed,height:18,habit:mantle,later(){}}).count>3000,'mantle '+seed)
  }
})
