import test from 'node:test'
import assert from 'node:assert/strict'
import {growCanopy,heightAt} from '../src/canopy/tree.js'
import {seedsOf} from '../src/canopy/oaks.js'
import {jobs} from '../src/canopy/prepare.js'
import {crownProfile,crownSides} from '../scripts/canopy-coverage.mjs'

test('an open young beech keeps its previous crown and stem',()=>{
  for(const [i,age] of [.3,.6].entries()){
    const settings={seed:seedsOf.beech[i],height:heightAt(age),age,later(){}}
    const young=growCanopy('beech',settings),base=growCanopy('beech',{...settings,habit:{}})
    const same=(a,b)=>a.length===b.length&&a.every((v,k)=>v===b[k])
    assert.ok(young.count===base.count&&same(young.packets,base.packets))
    for(const level of [2,3])assert.ok(same(young.wood[level].position,base.wood[level].position))
  }
})

for(const kind of ['beech','lime'])test(kind+' has a deep continuous crown in the open on both sides of the trunk',()=>{
  const sheet=jobs.pictures({kind}).sheet
  for(const seed of seedsOf[kind]){
    const tree=growCanopy(kind,{seed,later(){}})
    const {base,bands,limbs}=crownProfile(tree)
    const {cover,gap,baseRadius,topRadius,falls}=crownSides(tree,sheet)
    const low=Math.min(...cover),span=limbs.at(-1)-limbs[0]
    assert.ok(limbs.length>=10&&span>2&&span<5&&limbs.every((h,i)=>!i||h-limbs[i-1]>.12),seed+' origins '+limbs)
    assert.ok(base>1.5&&base<2.5&&bands.slice(1,8).every(n=>n>450),seed+' shoot heights '+bands)
    assert.ok(low>.85&&gap<1.5,seed+' flank cover '+low+' connected sky '+gap)
    if(kind==='lime'){
      assert.ok(baseRadius<7.7&&topRadius<.70*baseRadius,seed+' lime radii '+[baseRadius,topRadius])
      assert.ok(falls.filter(d=>d>1.25).length>=3,seed+' downward runs '+falls)
    }else{
      assert.ok(baseRadius>8&&topRadius>5,seed+' beech radii '+[baseRadius,topRadius])
    }
  }
})

test('hornbeam loses weak high tufts while keeping the main crown and scaffold',()=>{
  const seed=seedsOf.hornbeam[0]
  const before=crownProfile(growCanopy('hornbeam',{seed,habit:{},later(){}}))
  const after=crownProfile(growCanopy('hornbeam',{seed,later(){}}))
  assert.ok(after.limbs.length===before.limbs.length&&after.limbs.every((y,i)=>Math.abs(y-before.limbs[i])<.001))
  assert.ok(before.bands[8]>100&&after.bands[8]<10&&after.bands[7]>400)
  for(let i=0;i<7;i++)assert.ok(Math.abs(after.bands[i]-before.bands[i])<100,'changed lower layer '+i)
})
