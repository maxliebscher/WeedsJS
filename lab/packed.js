// Results of bakeTrees as one block of bytes: a description in JSON, then the
// arrays. The wood is stored in 16 bits a number, which is finer than .5 mm.
const types={Float32Array,Uint8Array,Uint16Array,Uint32Array,Int32Array}
const padded=n=>n+3&~3

export function pack(results,compact=false){
  const blocks=[];let at=0
  const keep=(type,a,more)=>{const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength),o={$:type,at,length:a.length,...more};blocks.push([at,bytes]);at=padded(at+bytes.length);return o}
  const walk=(v,path)=>{
    if(v instanceof Float32Array&&(path.includes('wood')||compact&&path.endsWith('.packets'))){
      let low=Infinity,high=-Infinity
      for(const x of v){if(x<low)low=x;if(x>high)high=x}
      const step=(high-low)/65535||1
      return keep('Short',Uint16Array.from(v,x=>Math.round((x-low)/step)),{low,step})
    }
    if(ArrayBuffer.isView(v))return keep(v.constructor.name,v)
    if(Array.isArray(v))return v.map((x,i)=>walk(x,path+'.'+i))
    if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x,path+'.'+k)]))
    return v
  }
  const head=new TextEncoder().encode(JSON.stringify(walk(results,''))),start=padded(4+head.length),out=new Uint8Array(start+at)
  new DataView(out.buffer).setUint32(0,head.length,true);out.set(head,4)
  for(const [o,bytes] of blocks)out.set(bytes,start+o)
  return out
}

/** Back to a Map from names to results. */
function* entries(buffer){
  const size=new DataView(buffer).getUint32(0,true),start=padded(4+size)
  const walk=v=>{
    if(Array.isArray(v))return v.map(walk)
    if(!v||typeof v!=='object')return v
    if(v.$==='Short'){const q=new Uint16Array(buffer,start+v.at,v.length),f=new Float32Array(v.length);for(let i=0;i<f.length;i++)f[i]=v.low+v.step*q[i];return f}
    if(v.$)return new types[v.$](buffer.slice(start+v.at,start+v.at+v.length*types[v.$].BYTES_PER_ELEMENT))
    return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)]))
  }
  for(const entry of JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size))))yield walk(entry)
}
export const unpack=buffer=>new Map(entries(buffer))
export async function unzip(response){
  const raw=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const data=new Map()
  // Yield between models. In particular do not decode a whole wood in
  // the same task as the first shader or the first big vertex upload.
  for(const [key,value] of entries(raw)){
    data.set(key,value)
    if(key.startsWith('tree '))await (globalThis.scheduler?.yield?.()??new Promise(r=>setTimeout(r)))
  }
  return data
}
