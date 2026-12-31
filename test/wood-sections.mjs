import assert from 'node:assert/strict'

// Join by shared edge ID. A spatial tolerance could close an open
// seam or connect two separate loops in a tight hollow.
export function section({points,faces},R,heights,y){
  const n=points.length,ends=[],mate=[],open=new Map()
  function cut(i,j){
    if((heights[i]>y)===(heights[j]>y))return
    const a=points[i],b=points[j],id=Math.min(i,j)*n+Math.max(i,j)
    const t=(y-heights[i])/(heights[j]-heights[i])
    const index=ends.length,other=open.get(id)
    ends.push({x:(a.x+t*(b.x-a.x))/R,z:(a.z+t*(b.z-a.z))/R})
    if(other===undefined)open.set(id,index)
    else{
      mate[index]=other
      mate[other]=index
      open.delete(id)
    }
  }
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    if((heights[a]>y)===(heights[b]>y)&&(heights[b]>y)===(heights[c]>y))continue
    cut(a,b);cut(b,c);cut(c,a)
  }
  assert.equal(open.size,0,'open section at '+y)
  const loops=[]
  for(let first=0;first<ends.length;first++){
    if(mate[first]<0)continue
    const loop=[]
    let i=first
    do{
      loop.push(ends[i])
      const next=mate[i^1]
      assert.ok(next>=0)
      mate[i]=mate[i^1]=-1
      i=next
    }while(i!==first)
    assert.ok(loop.length>=3)
    loops.push(loop)
  }
  assert.ok(loops.length)
  return loops
}

// A patch of soil inside the outline gives another loop but no island.
// Trace the exposed side of the cut over shared mesh edges. Heights
// relative to the terrain interpolate linearly on each triangle.
export function connected({points,faces},heights,label){
  const parent=new Int32Array(points.length).fill(-1)
  function head(i){
    while(parent[i]>=0)i=parent[i]
    return i
  }
  for(let i=0;i<faces.length;i++){
    const a=faces[i],b=faces[i%3===2?i-2:i+1]
    if(heights[a]<=0||heights[b]<=0)continue
    let x=head(a),y=head(b)
    if(x===y)continue
    if(parent[x]>parent[y]){const k=x;x=y;y=k}
    parent[x]+=parent[y]
    parent[y]=x
  }
  let count=0
  for(let i=0;i<points.length;i++)if(heights[i]>0&&parent[i]<0)count++
  assert.equal(count,1,label+' exposed wood components')
}
