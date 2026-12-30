import {cellSeed} from './seed.js'

// Seconds between two changes of pace, and how far the wind can run ahead
// or fall behind.
const span=13,reach=3
const shift=(k,channel)=>k?((cellSeed(713,k,channel)>>>0)/2147483648-1)*reach:0
function wander(seconds,channel){
  const t=seconds/span,k=Math.floor(t),f=t-k,a=shift(k,channel)
  return a+(shift(k+1,channel)-a)*f*f*(3-2*f)
}

// Sine waves on an even clock fall back into step after some seconds. This
// clock runs 0.3 to 1.7 times as fast as the host's and stays within three
// seconds of it. It depends on nothing but the time, so a host can jump or
// rewind, and all plants share the same gust.
export const windTime=seconds=>seconds+wander(seconds,0)

// Seconds of travel by which the gusts stray across the wind. Pace alone
// would repeat the same poses in the same order.
export const windSide=seconds=>wander(seconds,1)
