import test from 'node:test'
import {readFileSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {bar,drawn,destination,previews,tile,slots,groups,neighbour,route,piece,themes,direction,swipe,oneAhead,gustAt} from '../lab/bar.js'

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
function mount(t,options,page='index'){
  const elements=[],listeners={}
  let tick,focus,target
  const make=()=>{
    const el={style:{setProperty(){}},classList:{add(){},toggle(){}},append(child){this.lastElementChild=child},
      setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]},focus(){focus=this},closest(){return null}}
    elements.push(el);return el
  }
  const doc={body:make(),head:make(),createElement:make,querySelectorAll:()=>[]}
  const win={dispatchEvent(){},addEventListener(k,fn){(listeners[k]??=[]).push(fn)}}
  for(const [k,v] of Object.entries({document:doc,window:win,location:{assign:url=>{target=url}},setInterval:fn=>{tick=fn;return 1},clearInterval:()=>{tick=null}})){
    const previous=globalThis[k];globalThis[k]=v
    t.after(()=>{if(previous===undefined)delete globalThis[k];else globalThis[k]=previous})
  }
  bar(page,options)
  return {elements,target:()=>target,get:k=>elements.findLast(el=>[el.id,el['aria-label'],el.rel].includes(k)),focus:()=>focus,tick:()=>tick?.(),
    fire:(k,data)=>listeners[k].forEach(fn=>fn({target:doc.body,preventDefault(){},...data}))}
}
test('autoplay, takeover, tour order, swipe, closed settings and focus return',t=>{
  let selected=-1
  const ui=mount(t,{views:['Grass','Oak','Beech','Barley','Wildflowers'].map(name=>piece(name,'Leaves')),show:i=>{selected=i},settings:'form'})
  assert.ok(ui.get('tour-settings').hidden&&ui.get('tour-all').hidden)
  ui.tick();assert.equal(selected,1)
  ui.fire('keydown',{key:'ArrowLeft'});assert.equal(selected,0)
  ui.tick();assert.equal(selected,0)
  ui.get('Previous view').onclick();assert.equal(selected,4)
  // A swipe on the picture belongs to the scene, one on the bar changes it.
  ui.fire('touchstart',{touches:[{clientX:100,clientY:5}]})
  ui.fire('touchend',{changedTouches:[{clientX:5,clientY:8}]});assert.equal(selected,4)
  const rail={closest:s=>s==='.tour-rail'?{}:null}
  ui.fire('touchstart',{target:rail,touches:[{clientX:100,clientY:5}]})
  ui.fire('touchend',{changedTouches:[{clientX:5,clientY:8}]});assert.equal(selected,0)
  ui.get('Settings').onclick();assert.ok(ui.focus()===ui.get('tour-settings'))
  ui.fire('keydown',{key:'ArrowRight'});assert.equal(selected,0)
  ui.fire('keydown',{key:'Escape'});assert.ok(ui.focus()===ui.get('Settings'))
  assert.ok(ui.get('tour-settings').hidden)
  ui.get('Beech').onclick();assert.equal(selected,2)
})
test('catalogue follows the group order; prefetch only the next document',t=>{
  const ui=mount(t,{},'coat')
  assert.equal(ui.get('prefetch').href,'./index.html')
  ui.fire('keydown',{key:'ArrowRight'})
  assert.equal(ui.target(),'./index.html#manual')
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
    assert.match(html,/<link rel="icon" href="data:/,file)
    const scripts=[...html.matchAll(/<script type="module" src="[.]\/([^"?]+)"/g)]
    assert.equal(scripts.length,1,file)
    const entry=scripts[0][1]
    assert.ok(build.includes(`['${name}', '${entry.slice(0,-3)}']`),file)
    assert.equal(html.match(/href="[.]\/bar.css"/g)?.length,1,file)
    assert.equal(read(entry).match(/\bbar\('/g)?.length,1,file)
    assert.ok(read(entry).includes(`bar('${name}'`))
    assert.ok(read(entry).includes('drawn()'),entry)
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

test('main route skips studies; previous exactly reverses next',()=>{
  assert.equal(Object.keys(groups).at(-1),'Studies')
  assert.equal(groups.Studies.length,13)
  const expected='index0 index1 broadleaves0 broadleaves1 broadleaves2 willows0 plants1 plants0 moss0 climbers0 index4'
  assert.equal(route.map(([page,i])=>page+i).join(' '),expected)
  for(const [page,i] of route){
    assert.ok(!groups.Studies.includes(page))
    const [next,j]=neighbour(page,i,5,1),[back,k]=neighbour(next,j,5,-1)
    assert.equal(back+String(k),page+i)
  }
  for(const page of groups.Studies){
    assert.equal(neighbour(page,0,3,1)[1],1)
    assert.equal(neighbour(page,2,3,1)[0],'index')
  }
})
test('study Next visits all shots before returning to crops',t=>{
  const ui=mount(t,{views:['First','Second','Third'].map(name=>piece(name,'A'))},'arches')
  ui.tick();ui.tick()
  assert.equal(ui.get('Third')['aria-pressed'],'true')
  ui.tick();assert.equal(ui.target(),'./index.html#auto')
})
test('next after sunflowers crosses documents and respects takeover',t=>{
  const ui=mount(t,{views:[piece('Fields','A'),piece('Flowers','B')]})
  ui.fire('keydown',{key:'ArrowRight'})
  assert.equal(ui.get('prefetch').href,'./broadleaves.html')
  ui.get('Next view').onclick()
  assert.equal(ui.target(),'./broadleaves.html#manual')
})

test('switch marks bracket show and the first real draw, not a queued frame',t=>{
  const marks=[]
  t.mock.method(performance,'mark',name=>marks.push(name))
  const ui=mount(t,{views:[piece('Fields','A'),piece('Flowers','B')],show(){marks.push('show')}})
  ui.get('Next view').onclick()
  assert.equal(marks.join(','),'tour:switch-start,show')
  drawn();drawn()
  assert.equal(marks.join(','),'tour:switch-start,show,tour:first-frame')
})

test('all choices have a valid fallback and a distinct capture slot',()=>{
  let n=0
  for(const page of Object.values(groups).flat()){
    assert.ok(previews[page].length>0)
    for(let i=0;i<previews[page].length;i++){
      const fallback=tile(page,i,false)
      assert.ok(Number.isInteger(fallback)&&fallback>=0&&fallback<30)
      assert.equal(tile(page,i,true),n++)
    }
  }
  assert.equal(n,slots.length)
  assert.ok(n>30)
})
test('picture buttons expose their labels on focus and hover',t=>{
  const ui=mount(t,{views:[piece('An oak','Trees')]})
  const choice=ui.get('An oak'),label=ui.elements.find(el=>el.className==='tour-tip')
  assert.equal(choice.lastElementChild.className,'tour-photo')
  choice.getBoundingClientRect=()=>({left:20,width:60})
  const old=globalThis.innerWidth;globalThis.innerWidth=800
  t.after(()=>{if(old===undefined)delete globalThis.innerWidth;else globalThis.innerWidth=old})
  for(const [show,hide] of [['onfocus','onblur'],['onmouseenter','onmouseleave']]){
    choice[show]()
    assert.ok(!label.hidden&&label.textContent==='An oak')
    choice[hide]();assert.ok(label.hidden)
  }
})

test('tour carries backend and quality but not the previous scene',()=>{
  assert.equal(destination('broadleaves','?scene=wood','?gl&q=1&crop=sunflower'),'./broadleaves.html?scene=wood&q=1&backend=webgl2')
  assert.equal(destination('index','','?backend=webgl2&scene=wood'),'./index.html?gl=')
})

test('a gust starts and ends at the slider setting and stays within its range',()=>{
  assert.equal(gustAt(.3,1.02,0),.3)
  assert.equal(gustAt(.3,1.02,3),.3)
  let last=.3,peak=0
  for(let t=0;t<2.45;t+=1/60){
    const v=gustAt(.3,1.02,t)
    assert.ok(v>=.3-1e-9&&v<=1.02+1e-9&&Math.abs(v-last)<.06)
    peak=Math.max(peak,v);last=v
  }
  assert.ok(peak>1)
})
