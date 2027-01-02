import test from 'node:test'
import assert from 'node:assert/strict'
import {plantCatalog,getPlantData,getStandData} from 'weedsjs/geometry'

const triangles=d=>d.index.length/3
const organs=d=>new Set(d.attributes.organ)

test('wild shrubs keep their crown while each level sheds detail',()=>{
  for(const name of ['hazel','blackthorn']){
    const {height,variants}=plantCatalog[name]
    for(let variant=0;variant<variants;variant++){
      const [far,mid,near]=['far','mid','near'].map(lod=>getPlantData(name,{variant,lod,maturity:.5}))
      assert.ok(triangles(far)<6500&&triangles(far)<triangles(mid)*.6,name+' far '+triangles(far))
      assert.ok(triangles(mid)<triangles(near)*.95&&triangles(near)<30000,name+' near '+triangles(near))
      for(const d of [far,mid,near]){
        assert.ok(d.bounds.max[1]>height*.85&&d.bounds.max[1]<height*1.1)
        // Stems leave the ground at the root, with nothing buried or floating.
        assert.ok(Math.abs(d.bounds.min[1])<.03)
      }
    }
  }
})

test('wild shrubs drop their leaves in winter and stand as a light thicket',()=>{
  const roots=Array.from({length:12},(_,i)=>({x:i%4*1.3,z:Math.floor(i/4)*1.3,yaw:i*2.4,variant:i%3}))
  for(const name of ['hazel','blackthorn']){
    const area=season=>triangles(getPlantData(name,{season,maturity:.9}))
    assert.ok(area('winter')<area('summer')*.6,name)
    assert.ok(organs(getPlantData(name,{season:'winter',maturity:.9})).has(0))
    const stand=getStandData(name,{roots}),far=getStandData(name,{roots,lod:'far'})
    const each=triangles(stand)/roots.length
    assert.ok(each>400&&each<800,name+' stand '+each)
    assert.ok(Math.abs(stand.bounds.max[1]/far.bounds.max[1]-1)<.12)
  }
})

// Mark every cell of a side view that a triangle covers.
function silhouette(d,kinds,size){
  const {position,organ}=d.attributes,cells=new Set(),p=i=>[position[i*3],position[i*3+1]]
  for(let i=0;i<d.index.length;i+=3){
    const ids=d.index.slice(i,i+3)
    if(!kinds.includes(organ[ids[0]*4]))continue
    const [a,b,c]=[...ids].map(p)
    for(let u=0;u<=16;u++)for(let v=0;v<=16-u;v++){
      const s=u/16,t=v/16
      cells.add([0,1].map(k=>Math.round((a[k]+(b[k]-a[k])*s+(c[k]-a[k])*t)/size)).join())
    }
  }
  return cells
}
const shared=(a,b)=>[...a].filter(c=>b.has(c)).length/new Set([...a,...b]).size

test('the distant shrub keeps the outline, stems and gaps of the real one',()=>{
  for(const name of ['hazel','blackthorn'])for(let variant=0;variant<3;variant++){
    const [far,stand]=['far','stand'].map(lod=>getPlantData(name,{variant,lod,maturity:.5}))
    for(const axis of [0,2])for(const side of ['min','max'])
      assert.ok(Math.abs(far.bounds[side][axis]-stand.bounds[side][axis])<.16,`${name} ${variant} width`)
    const a=silhouette(far,[0,1],.06),b=silhouette(stand,[0,1],.06)
    assert.ok(shared(a,b)>.6,`${name} ${variant} outline ${shared(a,b)}`)
    assert.ok(Math.abs(b.size/a.size-1)<.22,`${name} ${variant} cover ${b.size/a.size}`)
    const stems=[far,stand].map(d=>silhouette(d,[0],.06))
    // Every remaining stem is a real one, and the whole stool is there.
    const beside=c=>{const [x,y]=c.split(',').map(Number);return [-1,0,1].some(i=>[-1,0,1].some(j=>stems[0].has([x+i,y+j].join())))}
    const kept=[...stems[1]].filter(beside).length/stems[1].size
    assert.ok(kept>.8&&stems[1].size>45,`${name} ${variant} stems ${kept} ${stems[1].size}`)
  }
})
