import {test} from 'node:test'
import assert from 'node:assert/strict'
import {growMatureTree,frames,matureForms} from '../src/mature.js'

for(const kind of Object.keys(matureForms)){
  test(kind+' supports primary and secondary limbs across ages',()=>{
    for(const age of [40,70,200])for(let seed=3;seed<=42;seed++){
      const tree=growMatureTree(kind,{age,seed,height:18})
      const {nodes}=frames.get(tree)
      // Follow the heaviest continuation through every fork. Check the
      // complete downstream path independently of growth bookkeeping.
      const lengths=new Float64Array(nodes.length)
      for(let i=nodes.length-1;i>0;i--){
        const n=nodes[i]
        lengths[i]=n.p.distanceTo(nodes[n.parent].p)+Math.max(0,...n.kids.map(k=>lengths[k]))
      }
      function visit(i,order,bare){
        const n=nodes[i]
        const main=n.kids.reduce((a,b)=>nodes[a].radius>=nodes[b].radius?a:b,n.kids[0])
        for(const k of n.kids){
          const m=nodes[k],rank=order+Number(k!==main)
          const run=(n.kids.length===1?bare:0)+n.p.distanceTo(m.p)
          if(rank>0&&rank<=2){
            assert.ok(m.radius>=lengths[k]*.012,kind+' '+seed+' '+age+' radius '+k)
            assert.ok(run<=tree.height*.115,kind+' '+seed+' '+age+' span '+k+' '+run)
          }
          visit(k,rank,run)
        }
      }
      visit(0,0,0)
    }
  })
}
