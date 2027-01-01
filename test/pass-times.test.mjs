import test from 'node:test'
import assert from 'node:assert/strict'
import {measuring,passTimes} from '../lab/pass-times.js'

test('the 60 Hz cap and timestamp queries are independent and measurements are opt-in',()=>{
  for(const [text,cap,times] of [['',true,false],['?bare',true,false],['?gpu',true,true],
    ['?uncapped',false,true],['?uncapped&gpu=0',false,false],['?uncapped=false',true,false]]){
    const {uncapped,gpu}=measuring(new URLSearchParams(text))
    assert.ok(uncapped!==cap&&gpu===times,text)
  }
})

function fixture(supported=true){
  const scene={},eye={},shadow={camera:{},autoUpdate:true},results=[],times=new Map()
  let done
  const backend={trackTimestamp:true,hasTimestampQuery:id=>times.has(id),getTimestamp:id=>times.get(id)}
  const renderer={backend,hasFeature:k=>k==='timestamp-query'&&supported,
    resolveTimestampsAsync(type){
      assert.ok(type==='render'&&backend.trackTimestamp)
      return new Promise(r=>{done=r})
    }}
  const timer=passTimes(renderer,scene,eye,(rows,message)=>results.push({rows,message}))
  function pass(id,ms,object=scene,cam=eye,target=null){
    if(ms!=null)times.set(id,ms)
    renderer.inspector.beginRender(id,object,cam,target)
  }
  return {renderer,timer,shadow,pass,results,finish:n=>done(n)}
}

test('no estimated GPU times when queries are unsupported, disjoint or incomplete',async()=>{
  const unsupported=fixture(false)
  assert.ok(!unsupported.timer&&!unsupported.renderer.backend.trackTimestamp)
  assert.ok(!unsupported.results[0].rows&&unsupported.results[0].message.includes('unavailable'))
  const {timer,shadow,renderer,pass,results,finish}=fixture()
  timer.begin(0,shadow);pass('missing',null)
  const read=timer.end()
  finish(1);await read
  assert.ok(!results[0].rows&&!renderer.backend.trackTimestamp)
  Object.assign(renderer.backend,{disjoint:{GPU_DISJOINT_EXT:1},gl:{getParameter:()=>true}})
  timer.begin(400,shadow)
  assert.ok(!results[1].rows&&results[1].message.includes('disjoint')&&!renderer.backend.trackTimestamp)
})

test('one asynchronous GPU sample keeps the IDs of all passes and never reuses a stale sun row',async()=>{
  const {timer,shadow,renderer,pass,results,finish}=fixture()
  assert.ok(!renderer.backend.trackTimestamp)
  timer.begin(0,shadow)
  for(const [label,ms] of [['shadowLayers',.1],['trace',1.8],['resolve',.2]])
    pass(label,ms,{children:[{material:{name:'Weather '+label}}]}, {}, {})
  pass('main',3.2);pass('sun',1.35,{},shadow.camera,{})
  pass('out',.12,{name:'Output Color Transform'},{})
  const read=timer.end()
  assert.ok(!renderer.backend.trackTimestamp&&!results.length)
  timer.begin(400,shadow);pass('ignored',123)
  assert.ok(!renderer.backend.trackTimestamp&&!timer.end())
  finish(6.77);await read
  const rows=results[0].rows
  assert.ok(rows.length===6&&rows.find(([k])=>k==='Scene colour')[1]===3.2)
  assert.ok(rows.some(([k,v])=>k==='Sun shadow'&&v===1.35))
  assert.ok(rows.map(([k])=>k).join('/')==='Cloud shadow/Cloud trace/Sky resolve/Scene colour/Sun shadow/Output')
  shadow.autoUpdate=false
  timer.begin(501,shadow);pass('next',2.45)
  const second=timer.end()
  finish(2.45);await second
  assert.ok(results[1].rows.length===2&&results[1].rows[1][1]===null)
  timer.begin(601,shadow)
  assert.ok(!renderer.backend.trackTimestamp)
})
