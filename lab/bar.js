// Catalogue data only. A demo owns its scene and supplies local cuts, never imports another demo.
export const groups={
  Tour:['index','broadleaves','willows','plants','moss','climbers'],
  Trees:['oaks'],
  Studies:['contact','coat','cards','arches','canopy','backlight','turf','example','rows','mature','trees','shrubs','grove','walk']
}
// Page, local choice and the existing deep link for entering that choice.
export const route=[
  ['index',0],['index',1,'?crop=sunflower&view=near'],
  ['broadleaves',0],['broadleaves',1],['broadleaves',2,'?scene=wood'],
  ['willows',0],['plants',1,'?site=cottage'],['plants',0],
  ['moss',0],['climbers',0],['index',4,'?margin']
]
export function neighbour(page,i,n,delta){
  let at=route.findIndex(([name,index])=>name===page&&index===i)
  if(at<0){
    // Extra camera cuts stay available in the strip, not in the main loop.
    at=route.findIndex(([name])=>name===page)
    if(at<0){
      if(i+delta>=0&&i+delta<n)return [page,i+delta]
      return delta>0?route[0]:route.at(-1)
    }
    if(delta>0)while(route[at+1]?.[0]===page)at++
  }
  return route[wrap(at+delta,route.length)]
}
export const themes={
  spring:['#132820','#cbe88e'], summer:['#102729','#f5d790'],
  gold:['#292419','#ffda78'], copper:['#30201d','#ffb687']
}
export function piece(title,line,tone='spring') {return {title,line,tone}}
// For a new document use navigation start. For a local cut measure from
// the input handler, including any synchronous work in show().
let awaitingFrame=false
function switchStart(target,opening=false){
  performance.mark('tour:switch-start',{detail:target,...(opening?{startTime:0}:{})})
  awaitingFrame=true
}
export function drawn(){
  if(!awaitingFrame)return
  awaitingFrame=false
  performance.mark('tour:first-frame')
}
// A slow initial tree may finish after the visitor has already interacted.
let touched=false
if(typeof window!=='undefined'){
  switchStart(location.pathname,true)
  window.addEventListener('pointerdown',()=>{touched=true},{once:true,capture:true})
}
const catalogue={
  broadleaves:piece('Summer oak','Watch the wind ripple through the crown.'),
  mature:piece('Old trees','Look closely at the folds in the bark.','summer'),
  oaks:piece('Oak grove','Follow the light between the trunks.'),
  grove:piece('Apple orchard','Look past the rows to the wood beyond.'),
  willows:piece('River willows','Watch long branches trail over the water.','summer'),
  trees:piece('Tree garden','Compare the shapes of the crowns.'),
  canopy:piece('In the canopy','Orbit the tree to find the sunlit leaves.'),
  cards:piece('Distant wood','Compare trees with flat copies behind.','gold'),
  index:piece('Field crops','See how each crop catches the low sun.','gold'),
  example:piece('Meadow light','Move the sun across the grass.','summer'),
  rows:piece('Planted rows','Look along the rows as the wind passes.'),
  contact:piece('Walking through grass','Compare how the plants bend on each side.'),
  walk:piece('Through the branches','Watch twigs give way and swing back.'),
  turf:piece('Short grass','Look for changes in the turf up close.'),
  plants:piece('Plant collection','Explore a habitat or study a single plant.','summer'),
  shrubs:piece('Garden shrubs','Compare leaves and flowers up close.'),
  moss:piece('Moss garden','Paint a soft carpet across the surface.'),
  climbers:piece('Climbing plants','Follow the shoots as they find a hold.'),
  arches:piece('Garden arches','Trace the stems around the frame.','summer'),
  coat:piece('Living walls','Look where the leaves meet the windows.'),
  backlight:piece('Leaves in sunlight','Move the sun behind the leaves.','gold')
}
export function demo(page){return {...catalogue[page],page}}
export function wrap(i,n){return (i+n)%n}
export function pictureHeight(){return Math.max(1,document.body.clientHeight)}
// Prepare at most one off-scene object. Invalidate a queued job on a rapid
// cut, and never reuse a preview after the user changes its settings.
export function oneAhead(build){
  let job=0,prepared,key
  return {
    prime(id,options){
      const turn=++job
      const idle=globalThis.requestIdleCallback??(fn=>setTimeout(fn,0))
      idle(()=>{
        if(turn!==job||prepared&&id===key)return
        prepared?.dispose();prepared=null
        key=id;prepared=build(options)
      })
    },
    take(id,options){
      if(!prepared||id!==key)return build(options)
      const result=prepared;prepared=null
      return result
    }
  }
}
export function direction(e){
  if(e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.target.isContentEditable||
    e.target.closest?.('input,textarea,select,[role=slider],#guides'))return 0
  return e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
}
export function swipe(start,end){
  if(!start||!end)return 0
  const dx=start.clientX-end.clientX,dy=start.clientY-end.clientY
  return Math.abs(dx)>Math.max(48,2*Math.abs(dy))?Math.sign(dx):0
}

// The wind slider of the pages that can push their plants. Pages that already
// answer a click themselves are not listed.
const breeze={index:'#wind',broadleaves:'[name=wind]'}
// A gust swells and dies down over this long, then the slider is as before.
const gustSeconds=2.4
export function gustAt(rest,top,t){
  if(t<=0||t>=gustSeconds)return rest
  return rest+(top-rest)*Math.sin(Math.PI*(t/gustSeconds)**.7)**2
}
function clickGust(selector){
  let down=null,running=false
  function blow(){
    const input=document.querySelector(selector)
    // A page holding its picture stays as it is: a click never starts or stops it.
    if(!input||running||document.querySelector('#pause')?.textContent==='Resume')return
    running=true
    const rest=input.value,step=input.step,href=location.href
    const from=Number(rest),top=from+(Number(input.max)-from)*.8,began=performance.now()
    let sent=from
    input.step='any'
    function send(value){input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}))}
    const timer=setInterval(()=>{
      const t=(performance.now()-began)/1000
      // Moving the slider by hand takes over at once.
      if(Math.abs(Number(input.value)-sent)>1e-6)return end()
      if(t>=gustSeconds){end();input.step=step;send(rest)}
      else{send(gustAt(from,top,t));sent=Number(input.value)}
      // A gust is not a setting and does not belong in the address.
      history.replaceState(history.state,'',href)
    },80)
    function end(){clearInterval(timer);input.step=step;running=false}
  }
  window.addEventListener('pointerdown',e=>{
    down=e.isPrimary&&e.button===0&&e.target.tagName==='CANVAS'&&!e.target.closest('#tour')?[e.clientX,e.clientY]:null
  },{capture:true,passive:true})
  window.addEventListener('pointerup',e=>{
    if(down&&e.isPrimary&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<6)blow()
    down=null
  },{capture:true,passive:true})
}

function node(tag,parent,cls,text){
  const el=document.createElement(tag)
  el.className=cls
  if(text)el.textContent=text
  parent.append(el)
  return el
}
function button(parent,cls,label,action,text){
  const el=node('button',parent,cls,text)
  el.type='button';el.title=label;el.setAttribute('aria-label',label);el.onclick=action
  return el
}
// Local choice order is also the capture order. The values are the best
// matches in the old 5 x 6 sheet until a full set of captures replaces it.
export const previews={
  index:[8,20,21,28,27],broadleaves:[5,0,23,2],willows:[4,4,4,4,26],
  plants:[12,13,3,29],moss:[15,25,24],climbers:[18,16,17,28],
  oaks:[6,6,22],contact:[12,21,11,8],coat:[18],cards:[7],arches:[17,2,28],
  canopy:[6],backlight:[19,19,19],turf:[12],example:[12,27,8,28],rows:[10],
  mature:[5,16,1,26,6],trees:[5,6,7,23],shrubs:[14],grove:[5,6,2],walk:[5,6,23,13,11,12]
}
export const slots=Object.keys(previews).flatMap(page=>previews[page].map((_,i)=>page+':'+i))
export function tile(page,i,captured){
  const slot=slots.indexOf(page+':'+i)
  return captured&&slot>=0?slot:previews[page][i]??previews[page][0]
}
function photo(parent,page,i){
  const pic=node('i',parent,'tour-photo'),img=node('img',pic,'')
  img.alt='';img.draggable=false
  img.onload=()=>{
    const index=tile(page,i,img.naturalHeight>600)
    img.style.left=-(index%5)*100+'%'
    img.style.top=-Math.floor(index/5)*100+'%'
    img.style.visibility='visible'
  }
  img.src=new URL('./previews.webp',import.meta.url).href
}
// Carry renderer/quality overrides, never another page's scene or capture flags.
export function destination(page,search='',source=location.search){
  const from=new URLSearchParams(source),params=new URLSearchParams(search)
  if(from.has('q'))params.set('q',from.get('q'))
  if(from.has('gl')||from.get('backend')?.toLowerCase()==='webgl2'){
    if(page==='broadleaves'||page==='mature')params.set('backend','webgl2')
    else params.set('gl','')
  }
  return './'+page+'.html'+(params.size?'?'+params:'')
}

export function bar(page,{views,initial=0,show,prepare,settings,counts,ready=()=>true}={}){
  views??=[demo(page)]
  let current=Math.max(0,initial),open=null,start,timer
  const step=delta=>neighbour(page,current,views.length,delta)
  const root=node('div',document.body,'tour')
  root.id='tour';root.setAttribute('role','navigation');root.setAttribute('aria-label','Plant tour')
  const rail=node('div',root,'tour-rail')
  const brand=node('a',rail,'tour-brand','WeedsJS ↗')
  brand.href='https://github.com/maxliebscher/WeedsJS';brand.target='_blank';brand.rel='noopener'
  function cut(delta){
    const [key,i,search='']=step(delta)
    if(key===page)go(i)
    else{
      performance.mark('tour:switch-start',{detail:key})
      location.assign(destination(key,search)+(timer?'#auto':'#manual'))
    }
  }
  button(rail,'tour-arrow','Previous view',()=>cut(-1),'←')
  button(rail,'tour-arrow tour-next','Next view',()=>cut(1),'→')
  const copy=node('div',rail,'tour-copy')
  copy.setAttribute('aria-live','polite');copy.setAttribute('aria-atomic','true')
  const title=node('div',copy,'tour-title'),line=node('div',copy,'tour-line')
  title.setAttribute('role','heading');title.setAttribute('aria-level','1')
  const strip=node('div',rail,'tour-strip')
  const label=node('div',root,'tour-tip')
  label.hidden=true;label.setAttribute('aria-hidden','true')
  const choices=views.map((item,i)=>{
    const b=button(strip,'tour-choice',item.title,()=>go(i))
    b.removeAttribute('title')
    photo(b,page,i)
    b.onmouseenter=b.onfocus=()=>{
      label.textContent=item.title;label.hidden=false
      if(i!==current)prepare?.(i)
      const box=b.getBoundingClientRect(),half=label.offsetWidth/2+6
      label.style.left=Math.max(half,Math.min(innerWidth-half,box.left+box.width/2))+'px'
    }
    b.onmouseleave=b.onblur=()=>{label.hidden=true}
    return b
  })
  const tools=node('div',rail,'tour-tools')
  function toggle(panel,trigger){
    label.hidden=true
    const old=open
    if(old){old.panel.hidden=true;old.trigger.setAttribute('aria-expanded','false');open=null}
    if(panel&&old?.panel!==panel){
      panel.hidden=false;trigger.setAttribute('aria-expanded','true');open={panel,trigger}
      panel.focus({preventScroll:true})
    }else old?.trigger.focus({preventScroll:true})
    document.body.classList.toggle('tour-open',!!open)
    window.dispatchEvent(new Event('resize'))
  }
  function drawer(id,label,icon){
    const panel=node('div',root,'tour-drawer');panel.id=id;panel.hidden=true;panel.tabIndex=-1
    panel.setAttribute('role','region');panel.setAttribute('aria-label',label)
    const trigger=button(tools,'tour-tool',label,()=>toggle(panel,trigger),icon)
    trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',id)
    return panel
  }
  const all=drawer('tour-all','All demos','All')
  for(const [name,keys] of Object.entries(groups)){
    const group=node('div',all,'tour-group')
    node('div',group,'tour-heading',name)
    for(const key of keys){
      const item=demo(key),link=node('a',group,'tour-tile')
      link.href=destination(key,key==='contact'?'?plant=grass':'')+'#manual'
      if(key===page){
        link.setAttribute('aria-current','page')
        link.onclick=e=>{e.preventDefault();toggle()}
      }
      photo(link,key,0);node('div',link,'tour-caption',item.title)
    }
  }
  if(settings||counts){
    const panel=drawer('tour-settings','Settings','')
    const trigger=tools.lastElementChild
    trigger.id='tune'
    trigger.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" aria-hidden="true"><path d="M2 7h5m5 0h10M2 17h10m5 0h5"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>'
    if(settings)panel.append(...document.querySelectorAll(settings))
    // Long catalogues stay keyboard searchable without a screen-high popup.
    for(const select of document.querySelectorAll('#tour-settings select')){
      if(select.options.length>10){
        const value=select.value
        select.size=5;select.value=value
      }
    }
    if(counts){
      const fold=node('details',panel,'tour-counts');node('summary',fold,'','Counts')
      fold.append(...document.querySelectorAll(counts))
    }
  }
  const hint=node('link',document.head,'');hint.rel='prefetch';hint.as='document'
  function update(item=views[current]){
    const [base,accent]=themes[item.tone]
    root.style.setProperty('--base',base);root.style.setProperty('--accent',accent)
    title.textContent=title.title=item.title;line.textContent=line.title=item.line
    choices.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===current&&item===views[i])))
    const active=choices[current]
    if(active.offsetLeft<strip.scrollLeft||active.offsetLeft+active.offsetWidth>strip.scrollLeft+strip.clientWidth)
      strip.scrollLeft=active.offsetLeft-(strip.clientWidth-active.offsetWidth)/2
    const [key,next,search='']=step(1)
    if(key!==page){
      hint.href=destination(key,search)
      // Keep the next optional thumbnail warm even when Next leaves the page.
      if(current+1<views.length)prepare?.(current+1)
    }else{hint.removeAttribute('href');prepare?.(next)}
  }
  function go(i){
    if(open)toggle()
    label.hidden=true
    switchStart(views[i].title)
    current=i;update();show?.(i,views[i])
  }
  function stop(){clearInterval(timer);timer=null}
  for(const type of ['pointerdown','keydown','wheel','click','touchstart'])
    window.addEventListener(type,stop,{capture:true,once:true,passive:true})
  // Space pauses wherever the page has a pause button. A focused button
  // gives up its focus first, so that the key does not press it as well.
  window.addEventListener('keydown',e=>{
    const pause=document.querySelector?.('#pause')
    if(!pause||e.code!=='Space'||e.repeat||e.defaultPrevented||e.target.matches?.('input,select,textarea,button:focus-visible,a:focus-visible'))return
    e.preventDefault()
    e.target.blur?.()
    pause.click()
  })
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&open){e.preventDefault();toggle();return}
    const d=direction(e)
    if(d&&!open){e.preventDefault();cut(d)}
  })
  window.addEventListener('touchstart',e=>{
    // Swipes count on the bar only. The picture belongs to the scene.
    start=e.touches.length===1&&e.target.closest('.tour-rail')&&!e.target.closest('.tour-strip')?e.touches[0]:null
  },{passive:true})
  window.addEventListener('touchcancel',()=>{start=null})
  window.addEventListener('touchend',e=>{
    const d=swipe(start,e.changedTouches[0]);start=null
    if(d&&!open)cut(d)
  },{passive:true})
  // Explicit study and capture URLs keep their requested shot.
  const study=[...new URLSearchParams(location.search).keys()].some(k=>!['gl','backend','q'].includes(k))
  if(!touched&&(!study&&!location.hash||location.hash==='#auto'))timer=setInterval(()=>{
    if(!document.hidden&&ready())cut(1)
  },9000)
  if(breeze[page])clickGust(breeze[page])
  update()
  document.body.classList.add('tour-ready')
  return {update,select(i){current=i;update()},close(){if(open)toggle()}}
}
