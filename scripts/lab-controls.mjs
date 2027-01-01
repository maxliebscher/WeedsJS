// The pixel comparisons use a fixed camera aspect and pixel coordinates.
// Add room for the controls below that image, not inside its crop. Responsive
// checks subsequently set their own viewport, including the bar.
export async function openSettings(page){
  const toggle=page.locator('#tune')
  const {width,height}=page.viewportSize()
  await toggle.waitFor()
  const rail=await page.locator('.tour-rail').boundingBox()
  await page.setViewportSize({width,height:height+Math.ceil(rail.height)+360})
  await toggle.click()
  await page.waitForSelector('#tour-settings:visible')
}

// Browser-side callback. The drawer scrolls, the rail and picture must fit.
export function clippedControls(){
  const rail=document.querySelector('.tour-rail'),settings=document.querySelector('#tour-settings')
  const boxes=[...rail.children,document.querySelector('canvas')].map(el=>el.getBoundingClientRect()).filter(r=>r.width)
  const problems=[]
  for(const [i,b] of boxes.entries()){
    if(b.left<-.5||b.top<-.5||b.right>innerWidth+.5||b.bottom>innerHeight+.5)problems.push('clipped '+i)
    if(boxes.slice(i+1).some(r=>r.left<b.right-.5&&r.right>b.left+.5&&r.top<b.bottom-.5&&r.bottom>b.top+.5))problems.push('overlap '+i)
  }
  if(settings.scrollWidth>settings.clientWidth+1)problems.push('settings overflow')
  return problems
}
