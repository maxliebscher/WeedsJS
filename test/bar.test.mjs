import test from 'node:test'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {bar,groups,piece,themes,direction,swipe,oneAhead} from '../lab/bar.js'

function luminance(hex){
  return hex.slice(1).match(/../g).reduce((sum,p,i)=>{
    const v=parseInt(p,16)/255
    return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  },0)
}
test('text and selected buttons clear 4.5:1 in every season',()=>{
  for(const [base,accent] of Object.values(themes))for(const fg of [accent,'#f6f2df','#e0dfcd']){
    assert.ok((luminance(fg)+.05)/(luminance(base)+.05)>=4.5)
  }
})

test('arrows leave ordinary controls alone; swipe requires horizontal intent',()=>{
  const e={target:{closest:()=>false},key:'ArrowRight'}
  assert.equal(direction(e),1)
  assert.equal(direction({...e,altKey:true}),0)
  assert.equal(direction({...e,target:{closest:()=>true}}),0)
  const p=(clientX,clientY)=>({clientX,clientY})
  assert.equal(swipe(p(5,5),p(80,6)),-1)
  assert.equal(swipe(p(90,5),p(10,6)),1)
  assert.equal(swipe(p(5,5),p(80,60)),0)
  assert.equal(swipe(p(5,5),p(30,6)),0)
})

// Only the DOM surface the bar touches; exercise the production handlers.
function mount(t,options){
  const elements=[],listeners={}
  let tick,focus
  const make=()=>{
    const el={style:{setProperty(){}},classList:{add(){},toggle(){}},append(child){this.lastElementChild=child},
      setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},focus(){focus=this},closest(){return null}}
    elements.push(el);return el
  }
  const doc={body:make(),head:make(),createElement:make,querySelectorAll:()=>[]}
  const win={dispatchEvent(){},addEventListener(k,fn){(listeners[k]??=[]).push(fn)}}
  for(const [k,v] of Object.entries({document:doc,window:win,location:{},setInterval:fn=>{tick=fn;return 1},clearInterval:()=>{tick=null}})){
    const previous=globalThis[k];globalThis[k]=v
    t.after(()=>{if(previous===undefined)delete globalThis[k];else globalThis[k]=previous})
  }
  bar('index',options)
  return {get:k=>elements.findLast(el=>[el.id,el['aria-label'],el.rel].includes(k)),focus:()=>focus,tick:()=>tick?.(),
    fire:(k,data)=>listeners[k].forEach(fn=>fn({target:doc.body,preventDefault(){},...data}))}
}
test('autoplay, takeover, wrapped order, swipe, closed settings and focus return',t=>{
  let selected=-1
  const ui=mount(t,{views:['Grass','Oak','Beech'].map(name=>piece(name,'Leaves')),show:i=>{selected=i},settings:'form'})
  assert.ok(ui.get('tour-settings').hidden&&ui.get('tour-all').hidden)
  ui.tick();assert.equal(selected,1)
  ui.fire('keydown',{key:'ArrowLeft'});assert.equal(selected,0)
  ui.tick();assert.equal(selected,0)
  ui.get('Previous view').onclick();assert.equal(selected,2)
  ui.fire('touchstart',{touches:[{clientX:100,clientY:5}]})
  ui.fire('touchend',{changedTouches:[{clientX:5,clientY:8}]});assert.equal(selected,0)
  ui.get('Settings').onclick();assert.ok(ui.focus()===ui.get('tour-settings'))
  ui.fire('keydown',{key:'ArrowRight'});assert.equal(selected,0)
  ui.fire('keydown',{key:'Escape'});assert.ok(ui.focus()===ui.get('Settings'))
  assert.ok(ui.get('tour-settings').hidden)
  ui.get('Beech').onclick();assert.equal(selected,2)
})
test('catalogue follows the group order; prefetch only the next document',t=>{
  const ui=mount(t,{})
  assert.equal(ui.get('prefetch').href,'./'+groups.Fields[1]+'.html')
  assert.equal(ui.get('All demos')['aria-expanded'],'false')
  ui.get('All demos').onclick();assert.ok(!ui.get('tour-all').hidden)
})

test('a click takes over even without an arrow key',t=>{
  const ui=mount(t,{views:[piece('First','A'),piece('Second','B')]})
  ui.fire('click',{});ui.tick()
  assert.equal(ui.get('First')['aria-pressed'],'true')
  ui.fire('keydown',{key:'ArrowRight'})
  assert.equal(ui.get('Second')['aria-pressed'],'true')
})

test('only the last requested preview is built; stale options never win',t=>{
  const idle=[],previous=globalThis.requestIdleCallback
  globalThis.requestIdleCallback=job=>idle.push(job)
  t.after(()=>{if(previous)globalThis.requestIdleCallback=previous;else delete globalThis.requestIdleCallback})
  let built=0,disposed=0
  const cache=oneAhead(name=>({name,serial:++built,dispose(){disposed++}}))
  cache.prime(1,'oak');cache.prime(2,'beech')
  idle.shift()();idle.shift()()
  assert.equal(built,1)
  assert.equal(cache.take(2,'beech').serial,1)
  cache.prime(3,'lime');idle.shift()()
  assert.equal(cache.take(4,'fern').name,'fern')
  cache.prime(5,'willow');idle.shift()()
  assert.equal(disposed,1)
})

test('every HTML entry has one rail and no dependency on another entry',()=>{
  const lab=new URL('../lab/',import.meta.url)
  const read=file=>readFileSync(new URL(file,lab),'utf8')
  const pages=readdirSync(lab).filter(file=>file.endsWith('.html'))
  const order=Object.values(groups).flat()
  assert.equal(order.length,pages.length)
  const build=read('../scripts/build.mjs')
  const entries=new Set(order.map(page=>(page==='index'?'main':page)+'.js'))
  for(const file of pages){
    const name=file.slice(0,-5),html=read(file)
    assert.ok(order.includes(name),name)
    const scripts=[...html.matchAll(/<script type="module" src="[.]\/([^"?]+)"/g)]
    assert.equal(scripts.length,1,file)
    const entry=scripts[0][1]
    assert.ok(build.includes(`['${name}', '${entry.slice(0,-3)}']`),file)
    assert.equal(html.match(/href="[.]\/bar.css"/g)?.length,1,file)
    assert.equal(read(entry).match(/\bbar\('/g)?.length,1,file)
    assert.ok(read(entry).includes(`bar('${name}'`))
    const visited=new Set()
    function visit(js){
      if(visited.has(js))return
      visited.add(js)
      for(const match of read(js).matchAll(/(?:from\s*|import\s*\(?\s*)['"][.]\/([^/'"?]+[.]js)/g)){
        assert.ok(!entries.has(match[1]),js+' loads '+match[1])
        visit(match[1])
      }
    }
    visit(entry)
    assert.ok(visited.has('bar.js'))
  }
})
