// Catalogue data only. A demo owns its scene and supplies local cuts, never imports another demo.
export const groups={
  Trees:['broadleaves','mature','oaks','grove','willows','trees','canopy','cards'],
  Fields:['index','example','rows','contact','turf'],
  'Ground plants':['plants','shrubs','moss','climbers','arches','coat','backlight']
}
export const themes={
  spring:['#132820','#cbe88e'], summer:['#102729','#f5d790'],
  gold:['#292419','#ffda78'], copper:['#30201d','#ffb687']
}
export function piece(title,line,image,tone='spring') {return {title,line,image,tone}}
// A slow initial tree may finish after the visitor has already interacted.
let touched=false
if(typeof window!=='undefined'){
  window.addEventListener('pointerdown',()=>{touched=true},{once:true,capture:true})
}
const pages=Object.values(groups).flat()
const catalogue=[
  piece('Summer oak','Watch the wind ripple through the crown.',0),
  piece('Old trees','Look closely at the folds in the bark.',1,'summer'),
  piece('Oak grove','Follow the light between the trunks.',2),
  piece('Apple orchard','Look past the rows to the wood beyond.',3),
  piece('River willows','Watch long branches trail over the water.',4,'summer'),
  piece('Tree garden','Compare the shapes of the crowns.',5),
  piece('In the canopy','Orbit the tree to find the sunlit leaves.',6),
  piece('Distant wood','Compare trees with flat copies behind.',7,'gold'),
  piece('Field crops','See how each crop catches the low sun.',8,'gold'),
  piece('Meadow light','Move the sun across the grass.',9,'summer'),
  piece('Planted rows','Look along the rows as the wind passes.',10),
  piece('Walking through grass','Compare how the plants bend on each side.',11),
  piece('Short grass','Look for changes in the turf up close.',12),
  piece('Plant collection','Explore a habitat or study a single plant.',13,'summer'),
  piece('Garden shrubs','Compare leaves and flowers up close.',14),
  piece('Moss garden','Paint a soft carpet across the surface.',15),
  piece('Climbing plants','Follow the shoots as they find a hold.',16),
  piece('Garden arches','Trace the stems around the frame.',17,'summer'),
  piece('Living walls','Look where the leaves meet the windows.',18),
  piece('Leaves in sunlight','Move the sun behind the leaves.',19,'gold')
]
export function demo(page){return {...catalogue[pages.indexOf(page)],page}}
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
function photo(parent,image){
  const pic=node('i',parent,'tour-photo')
  pic.style.backgroundPosition=`${image%5*25}% ${Math.floor(image/5)*20}%`
}
const url=page=>'./'+page+'.html'

export function bar(page,{views,initial=0,show,prepare,settings,counts,ready=()=>true}={}){
  const order=pages.indexOf(page),local=!!views
  views??=[-1,0,1].map(d=>demo(pages[wrap(order+d,pages.length)]))
  let current=local?Math.max(0,initial):1,open=null,start,timer
  const root=node('div',document.body,'tour')
  root.id='tour';root.setAttribute('role','navigation');root.setAttribute('aria-label','Plant tour')
  const rail=node('div',root,'tour-rail')
  const brand=node('a',rail,'tour-brand','WeedsJS ↗')
  brand.href='https://github.com/maxliebscher/WeedsJS';brand.target='_blank';brand.rel='noopener'
  const cut=delta=>go(wrap(current+delta,views.length))
  button(rail,'tour-arrow','Previous view',()=>cut(-1),'←')
  const copy=node('div',rail,'tour-copy')
  copy.setAttribute('aria-live','polite');copy.setAttribute('aria-atomic','true')
  const title=node('div',copy,'tour-title'),line=node('div',copy,'tour-line')
  title.setAttribute('role','heading');title.setAttribute('aria-level','1')
  button(rail,'tour-arrow tour-next','Next view',()=>cut(1),'→')
  const strip=node('div',rail,'tour-strip')
  const choices=views.map((item,i)=>{
    const b=button(strip,'tour-choice',item.title,()=>go(i),item.image==null?item.title:null)
    if(item.image!=null)photo(b,item.image)
    return b
  })
  const tools=node('div',rail,'tour-tools')
  function toggle(panel,trigger){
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
      link.href=url(key)+'#manual'
      if(key===page){
        link.setAttribute('aria-current','page')
        link.onclick=e=>{e.preventDefault();toggle()}
      }
      photo(link,item.image);node('div',link,'tour-caption',item.title)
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
    const next=wrap(current+1,views.length)
    if(views[next].page&&views[next].page!==page)hint.href=url(views[next].page)
    else{hint.removeAttribute('href');prepare?.(next)}
  }
  function go(i){
    const item=views[i]
    if(item.page&&item.page!==page){location.assign(url(item.page)+(timer?'':'#manual'));return}
    if(open)toggle()
    current=i;update();show?.(i,item)
  }
  function stop(){clearInterval(timer);timer=null}
  for(const type of ['pointerdown','keydown','wheel','click','touchstart'])
    window.addEventListener(type,stop,{capture:true,once:true,passive:true})
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&open){e.preventDefault();toggle();return}
    const d=direction(e)
    if(d&&!open){e.preventDefault();cut(d)}
  })
  window.addEventListener('touchstart',e=>{
    start=e.touches.length===1&&!e.target.closest('.tour-drawer,.tour-strip,input,select,#guides,[data-drag]')?e.touches[0]:null
  },{passive:true})
  window.addEventListener('touchcancel',()=>{start=null})
  window.addEventListener('touchend',e=>{
    const d=swipe(start,e.changedTouches[0]);start=null
    if(d&&!open)cut(d)
  },{passive:true})
  // Explicit study and capture URLs keep their requested shot.
  const study=[...new URLSearchParams(location.search).keys()].some(k=>!['gl','backend','q'].includes(k))
  if(!touched&&!study&&!location.hash)timer=setInterval(()=>{
    if(!document.hidden&&ready())cut(1)
  },9000)
  update()
  document.body.classList.add('tour-ready')
  return {update,select(i){current=i;update()},close(){if(open)toggle()}}
}
