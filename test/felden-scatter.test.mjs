import test from 'node:test'
import assert from 'node:assert/strict'
import { scatterFieldPoisson2D } from '../src/felden-scatter.js'

test('scatterFieldPoisson2D validates options and bounds returned point count', () => {
  const kernel = {
    poissonScatter2D: () => ({ points: new Float32Array([1, 2, 3, 4]), count: 99 }),
  }
  const res = scatterFieldPoisson2D(kernel, { width: 10, height: 10, minDist: 1 })
  assert.equal(res.count, 2)

  const negKernel = {
    poissonScatter2D: () => ({ points: new Float32Array([1, 2]), count: -5 }),
  }
  assert.equal(scatterFieldPoisson2D(negKernel).count, 0)

  assert.throws(() => scatterFieldPoisson2D(kernel, { maxPoints: 0 }), RangeError)
  assert.throws(() => scatterFieldPoisson2D(kernel, { maxPoints: NaN }), RangeError)
  assert.throws(() => scatterFieldPoisson2D(kernel, { maxAttempts: 0 }), RangeError)
  assert.throws(() => scatterFieldPoisson2D(kernel, { seed: NaN }), RangeError)
})
