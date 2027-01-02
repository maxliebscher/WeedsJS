# Broadleaf trees

`weedsjs/canopy` grows oaks, beeches, limes and hornbeams from seeds. It uses
`WebGPURenderer` from `three/webgpu` with WebGPU or its WebGL 2 backend. The
classic `WebGLRenderer` is not supported by this renderer. For static geometry
with your own material, use [`weedsjs/geometry`](API.md#individual-plant-geometry).

## Render a tree

Set up the scene, camera and renderer as usual. Add a background or use an
opaque renderer so the smoothed leaf edges do not reveal a transparent canvas.
`treeLight` supplies a directional sun, hemisphere light, background and
exposure. Create the lights before planting so the renderer can prepare the
materials with the scene lighting.

```js
import * as THREE from 'three/webgpu'
import { plantOaks, treeLight } from 'weedsjs/canopy'

const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: false })
await renderer.init()
renderer.setSize(window.innerWidth, window.innerHeight)
document.body.append(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1000)
camera.position.set(12, 8, 24)
camera.lookAt(0, 7, 0)

const light = treeLight('day', { reach: 70 })
scene.add(light.group)
scene.background = light.background
renderer.toneMappingExposure = light.exposure
renderer.shadowMap.enabled = true

const oaks = await plantOaks([
  { at: [0, 0, 0], seed: 1 },
  { at: [22, 0, -8], seed: 2, age: 0.6 }
], { stage: { renderer, scene, camera } })

const started = performance.now()
let last = -Infinity
renderer.setAnimationLoop(now => {
  if (now - last < 1000 / 60 - 0.6) return
  last = now
  const seconds = (now - started) / 1000
  oaks.update(camera, seconds, { x: 0.35, z: 0.14 }, renderer.domElement.height)
  renderer.render(scene, camera)
})
```

Passing `stage` builds the shaders while the workers grow the trees, adds the
canopy to the scene and prepares it for rendering before the promise resolves.
Set up the scene lights, shadows and fog first. Without `stage`, add
`oaks.group` to the scene yourself. Call `await oaks.warm(renderer, scene,
camera)` to prepare its shaders over several frames. Call `oaks.dispose()` when
you remove the canopy.

For a host render loop, `stage.drawFrame` can schedule warm-up draws inside
the normal loop. Resolve its promise after calling the supplied draw function.
For a single model, `stage.onPreview` receives a temporary canopy. Call its
`update` until the planting promise resolves. The final canopy replaces it
automatically.

`plantBeeches`, `plantLimes` and `plantHornbeams` use the same options.
`plantTrees` accepts a `kind` and exact seed for each place. The convenience
functions pick one of five built-in forms from the `seed` value. Places with
the same species, seed and age share one grown tree.

## Package API

| Export | Purpose |
| --- | --- |
| `plantOaks`, `plantBeeches`, `plantLimes`, `plantHornbeams` | Grow places for one species and return a promise of a canopy. |
| `plantTrees` | Grow mixed species from `kind` and exact `seed` values. |
| `treeLight` | Create the supplied day or evening light group. |
| `lights` | Read the built-in day and evening light settings. |
| `seedsOf`, `oakSeeds`, `beechSeeds`, `limeSeeds`, `hornbeamSeeds` | Read the five built-in seeds for each species. |
| `bakeTrees` | Yield named build-time results for the `prepared` option. |

The package also exports the `BroadleafSpecies`, `TreePlace`, `SpeciesPlace`,
`CanopyOptions`, `CanopyInfo` and `Canopy` types from `weedsjs/canopy`.

## Places and options

Each place needs an `at` position in metres. The Y axis points up.

| Field | Meaning | Default |
| --- | --- | --- |
| `at` | Foot of the stem in metres | required |
| `seed` | Selects one of five built-in forms for a species helper | place order |
| `age` | Growth fraction above 0 up to 1 | 1 |
| `turn` | Rotation around the stem in radians | derived from position |
| `scale` | Scales the complete tree | 1 |
| `tall` | Scales height without scaling crown width | 1 |
| `tone` | Leaf brightness | 1 |
| `warm` | Leaf colour shift towards yellow from 0 to 1 | 0 |

The species helpers accept `CanopyOptions`.

| Option | Meaning | Default |
| --- | --- | --- |
| `height` | Height of a fully grown tree in metres | 18 |
| `season` | Spring at 0, summer at 1, autumn at 2 and winter at 3, with values between | 1 |
| `autumnSpread` | Delay cool crowns and advance warm ones during leaf colour change, from 0 to 1 | 0 |
| `soil` | Bare earth around roots from 0 to 1 | 1 |
| `litter` | Fallen leaves from 0 to 1 | 1 |
| `grass` | Grass at the stem base, 0 or 1 | 1 |
| `moss` | Moss at the stem base from 0 to 1 | 0.8 |
| `ground` | Linear RGB ground light as a `Color`, tuple or `null` | from scene lights |
| `shootPixels` | Screen size where a crown starts to thin | 15 |
| `near` | Distance in metres where leaves become pictures, 0 follows screen size | 0 |
| `far` | Enable whole-tree pictures, or name the species that use them | `true` |
| `farAt` | Distance factor for the whole-tree pictures | 1 |
| `budget` | Target shoot count before batch rounding | 900000 |
| `castShadow` | Let the trees cast shadows | `true` |
| `shadowLayer` | Separate shadow caster layer from 1 to 31, or 0 for shared geometry | 0 |
| `lens` | Fade leaves and twigs closer to the camera than this distance in metres | 0 |
| `threads` | Number of workers | chosen from available hardware |
| `worker` | Worker factory for a bundler that needs its own worker setup | package default |
| `stage` | `{ renderer, scene, camera }` for shader preparation during growth | omitted |
| `prepared` | Loader for named results produced by `bakeTrees` | omitted |

Call `canopy.update(camera, seconds, wind, pixelsHigh, shadow)` with a
perspective camera before rendering. `wind` is a direction and strength vector. Pass `{ x: 0, z: 0 }`
for calm air. `pixelsHigh` is the renderer drawing buffer height and lets the
tree choose detail from its size on screen. The method returns a `CanopyInfo`
record. `canopy.complete` resolves when the finest wood and distant pictures
are ready.

Set `season` on the canopy at any time. Leaves change through the seasons and
fall between autumn and winter. A bare winter canopy uses branch geometry in
place of leaves.

## Close views

Move the camera to the outer branches. Set a small near clipping plane
(for example, 0.01 m) and wait for `canopy.complete` to see fine wood.
The renderer selects stems, buds and leaf stalks by distance to the shoot.
Inside the crown, shaded shoots are shorter and carry small lateral sprays.
Thicker wood changes direction gradually across living forks. The nearest
beech leaves have rounded shoulders and a fringe of fine hairs. Lime and
hornbeam keep their teeth. The back of a blade scatters more light and
reflects less sun than its waxy upper face. At normal scale the fine stems
fade out at roughly four metres. In dense stands the range contracts to
fit whole sprays.
The shadow pass keeps using the shoot pictures.

`update` returns the same counts as `canopy.info`. `close` gives the number of
arched and flat sprays. `twigTriangles` counts the local support tubes, shoots,
stalks, buds and short lateral sprays. Those triangles are already in
`triangles`. Main branches and their continuous tapered ends belong to the
wood mesh. A normal distant view has zero local twig triangles.

In the single-tree lab, these cameras follow the selected species and seed.
The distance is in metres from the target. Wind defaults to zero in both
views. Add `&wind=0.3` to check attachment in a breeze.

| Query | View |
| --- | --- |
| [`?view=twig`](../lab/broadleaves.html?view=twig) | Outer shoot at 0.3 m |
| [`?view=twig&distance=1`](../lab/broadleaves.html?view=twig&distance=1) | Same shoot at 1 m |
| [`?view=limb&kind=beech`](../lab/broadleaves.html?view=limb&kind=beech) | Lower scaffold at 3 m |

Use `kind=oak`, `beech`, `lime` or `hornbeam`. The limb cameras are composed
for the first mature preset of each species. The lab moves to the target
when the detailed tree arrives.

From a source checkout, generate a comparison sheet without a renderer.

```sh
node --max-old-space-size=2500 scripts/canopy-close.mjs test-results/shoots.png
```

Rows follow the species order above. The columns show a shoot at 0.3 m
and 1 m, a limb with the surrounding crown at 3 m, then the shoot from
below at 0.75 m. Append `--context` to keep neighbouring foliage in the
shoot views. The CPU preview uses the procedural meshes, leaf relief and
crown light volume with an approximation of the daylight material. It
omits the landscape and sky. With `--levels`, the camera stays still while
the columns force blade detail for 0.3, 2 and 5 m. `test/canopy-light.test.mjs`
also samples the shoot and tree atlases, comparing mean linear RGB on leaf
surfaces at fixed exposure (not the coverage or brightness of a whole scene).

Run `node --max-old-space-size=2500 scripts/canopy-branches.mjs` to check
the 20 mature presets. Use `--lab` for the 17 planted forms or pass
`oak beech lime hornbeam --lab` for all 37. The check measures bend
per metre at each thickness, changes of heading across forks, living
reach and twig clearance from wood at least 40 mm thick. It tests the
growth skeleton, the drawn support segments and both the curved and
simplified shoots. The collision check uses padded capsules around the
resting axes. It excludes wind motion and individual leaf blades.

## Light and shadows

`treeLight` takes `'day'` or `'evening'`, plus optional `reach`, `shadow`,
`towards` and `fine` settings. It returns a `group`, `sun`, `sky`, `background`,
`exposure` and `follow` function. Call `light.follow(x, y, z)` to move the
shadow area around the place that should remain lit as the camera travels.
Supply your own scene lights if you prefer. The tree material reads ground
light from a `HemisphereLight` or the scene environment. Set `ground` in the
canopy options when neither source represents the surface beneath the tree.

| Setting | Meaning | Default |
| --- | --- | --- |
| `name` | Built-in light profile, `day` or `evening` | `day` |
| `reach` | Half-width in metres of the sun shadow area | 60 |
| `shadow` | Width and height of the sun shadow map in pixels | 2048 |
| `towards` | Direction vector towards the sun | profile direction |
| `fine` | Take 25 shadow samples instead of 9, so that leaf shadows stay free of fine lines from close by | `false` |

For a separate coarse shadow pass, set `shadowLayer` to a layer from 1 to 31,
enable that layer on the sun shadow camera and pass its shadow to `update`.
The ordinary canopy geometry remains on the scene layer.

```js
const oaks = await plantOaks(places, { shadowLayer: 1 })
light.sun.shadow.camera.layers.enable(1)

function draw(seconds) {
  oaks.update(camera, seconds, wind, renderer.domElement.height, light.sun.shadow)
  renderer.render(scene, camera)
}
```

## Worker setup

The default factory uses a module worker relative to the canopy entry. If a
bundler needs a worker entry in the application, create `tree-worker.js` with
one import. Only the worker should load this module.

```js
import 'weedsjs/canopy/worker'
```

Pass a factory that returns a new worker each time.

```js
const worker = () => new Worker(new URL('./tree-worker.js', import.meta.url), { type: 'module' })
const trees = await plantBeeches(places, { worker })
```

## Build-time preparation

`bakeTrees(kind, seeds, { height, age, far })` yields `[name, result]` pairs
for the requested species and seeds. Run it in a build script and store each
named result with your asset pipeline. Give the same results to `plantTrees`
through its `prepared` loader. The loader can return a result directly or a
promise. Missing results are grown by the workers.

For previously baked trees, regenerate the tree records to include fine
support wood, lateral growth and fitted leaf positions. Refresh lime trees
for the new blade dimensions and regenerate shoot and distant tree pictures
for all species to pick up the interpolated blade normals. The coarse opening
data and bark can be reused.

The preparation step is synchronous. Run it outside the render loop.

```js
// Build step. Store the typed arrays using your asset pipeline.
import { bakeTrees, oakSeeds } from 'weedsjs/canopy'

for (const [name, result] of bakeTrees('oak', [oakSeeds[0]])) {
  await store(name, result)
}
```

```js
// Application. load returns one stored result or undefined.
import { plantOaks } from 'weedsjs/canopy'

const oaks = await plantOaks([{ at: [0, 0, 0], seed: 1 }], { prepared: load })
```

## Demo

Open the [broadleaf tree demo](https://maxliebscher.github.io/WeedsJS/broadleaves.html)
to compare species, age, season, lighting and renderer backends. Its source is
in [`lab/broadleaves.js`](../lab/broadleaves.js). The first grown oak and
the beech wood (`?scene=wood`) show packed trees while the workers prepare
the full bark and leaf detail. An explicit `kind` overrides the wood preset.
The demo normally caps updates at 60 Hz and sleeps when the view is still. Add `?gpu` to show per-pass GPU timestamps
in Counts on supported devices. `?uncapped` also removes the demo's frame cap
and keeps drawing while still. Use `?uncapped&gpu=0` to omit the query work.
The display and browser can still limit the refresh rate.

## Measured frames

Baseline whole frames of the tree demo before the close changes at 2560 × 1440, WebGPU, Chrome, GeForce RTX 3080
Laptop GPU, `?uncapped`, median of five seconds. They include grass, sky and shadows.

| View | Median frame | Triangles |
|---|---|---|
| Single oak, day | 3.2 ms | 313,000 |
| Beech wood, day | 5.1 ms | 1,048,000 |
| Lime avenue, day | 7.2 ms | 797,000 |
| Grove of oaks, evening | 6.6 ms | 974,000 |
| Edge of a wood, autumn | 3.5 ms | 1,101,000 |
