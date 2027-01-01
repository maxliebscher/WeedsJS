import * as T from 'three/webgpu'

export function measuring(query){
  const on=name=>query.has(name)&&!['off','0','false'].includes(query.get(name))
  const uncapped=on('uncapped')
  return {uncapped,gpu:query.has('gpu')?on('gpu'):uncapped}
}

// Use the render-context IDs assigned by Three. A frame can include three
// different weather targets, the sun map, the main scene and output transfer.
// Timestamps measure entire passes. There is no separate GPU pass per species.
function label(object,eye,target,scene,camera,shadow){
  if(eye===shadow.camera||target?.texture?.name==='ShadowMap'||object.name?.startsWith('Shadow Map ['))return 'Sun shadow'
  if(object===scene&&eye===camera)return 'Scene colour'
  if(object.material?.name==='outputColorTransform'||object.name==='Output Color Transform')return 'Output'
  const material=object.children?.find(m=>m.visible!==false&&m.material?.name)?.material.name
  const pass=material?.split(' ').at(-1)
  if(/^trace(Air)?(Layers)?$/.test(pass))return 'Cloud trace'
  if(/^shadow(Layers)?$/.test(pass))return 'Cloud shadow'
  if(pass==='resolve')return 'Sky resolve'
  return object.name||target?.texture?.name||'Offscreen'
}

export function passTimes(renderer,scene,camera,report){
  const b=renderer.backend
  if(!b.trackTimestamp||!renderer.hasFeature?.('timestamp-query')||!T.InspectorBase||
    !renderer.resolveTimestampsAsync||!b.hasTimestampQuery||!b.getTimestamp){
    b.trackTimestamp=false
    report(null,'GPU timestamps unavailable')
    return null
  }
  let sample=null,pending=false,last=-Infinity,previous
  const disjoint=()=>!!(b.disjoint&&b.gl?.getParameter(b.disjoint.GPU_DISJOINT_EXT))
  b.trackTimestamp=false
  renderer.inspector=new class extends T.InspectorBase{
    beginRender(uid,object,eye,target){
      if(sample)sample.passes.push([uid,label(object,eye,target,scene,camera,sample.shadow)])
    }
  }()
  async function resolve({passes,cached}){
    try{
      // Readback can span several frames. Stop issuing queries as soon as
      // Three has enqueued the resolve. Never block the animation loop.
      const reading=renderer.resolveTimestampsAsync('render')
      b.trackTimestamp=false
      const total=await reading
      if(!Number.isFinite(total)||disjoint()||!passes.length||!passes.every(([uid])=>b.hasTimestampQuery(uid)))
        return report(null,'GPU sample unavailable')
      const rows=passes.map(([uid,name])=>[name,b.getTimestamp(uid)])
      // A disjoint GL query may return the previous *frame* duration.
      if(rows.some(([,ms])=>!Number.isFinite(ms)||ms<0||b.disjoint&&ms===previous&&rows.length>1))
        return report(null,'GPU sample invalid')
      previous=total
      if(cached&&!rows.some(([name])=>name==='Sun shadow'))rows.push(['Sun shadow',null])
      report(rows)
    }catch{
      report(null,'GPU sample unavailable')
    }finally{
      b.trackTimestamp=false;pending=false
    }
  }
  return {
    begin(now,shadow,force=false){
      if(sample||pending||!force&&now-last<300)return
      last=now
      if(disjoint())return report(null,'GPU timer disjoint')
      sample={passes:[],shadow,cached:!shadow.autoUpdate&&!shadow.needsUpdate}
      b.trackTimestamp=true
    },
    end(){
      if(!sample)return
      const frame=sample
      sample=null;pending=true
      return resolve(frame)
    }
  }
}

export function showPasses(table,rows,message){
  const body=table.tBodies[0],fragment=document.createDocumentFragment()
  function line(a,b){
    const row=document.createElement('tr')
    for(const text of [a,b]){
      const cell=document.createElement('td')
      cell.textContent=text;row.append(cell)
    }
    fragment.append(row)
  }
  if(rows){
    let sum=0
    for(const [name,ms] of rows){
      line(name,ms===null?'cached':ms.toFixed(2))
      sum+=ms??0
    }
    line('Pass total',sum.toFixed(2))
  }else line(message,'–')
  body.replaceChildren(fragment)
}
