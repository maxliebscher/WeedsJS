# Mature broadleaves

Grow linden, horse chestnut, plane, oak, birch or beech from a seed.
One branching frame supplies curved leaves on reusable twig meshes for
[offline export](API.md#cycles-export) and three levels of detail for a
real-time grove. Run `npm run dev` and open `/mature.html` to try
[the example](../lab/mature.js) with WebGL2 or WebGPU.

```js
import {growMatureTree} from 'weedsjs/trees'
import {createMatureGrove} from 'weedsjs/grove'

const lime = growMatureTree('linden', {seed:42, age:70, height:18})
const grove = createMatureGrove([lime], [{at:[0,0,0]}])
scene.add(grove.group)
const wind = {x:0.35, z:0.14}
// Before each render
grove.update(camera, seconds, wind)
// On removal, call grove.dispose()
```

With WebGPURenderer, import `matureMaterial` from `weedsjs/grove-nodes`
and pass `{material:matureMaterial}` as the third argument.
Enable multisampling for fine twigs and leaf edges.

## Growth and placement

Set `height` and `lift` (clear stem) in metres and `age` in years.
Choose a `season` and a `shape` of `natural`, `clipped` or `pollard`.
Growth responds to prevailing wind and neighbouring crowns. Birch bears trailing shoots along the limbs, beech spreads foliage in layers
and horse chestnut carries upright spring flowers. Use
`rootOffsets` for uneven ground. The ground and litter records describe
where to place material on your own terrain.

Reuse a prototype with a placement's `tree` index, `at` position and
`turn` in radians. Change the seed for a different skeleton. Rebuild the
grove after moving individual trees or changing season. Crown shade is
baked at setup and stays fixed as branches sway.
See the [API reference](API.md#mature-broadleaves) for custom forms and array layouts.

## Cost and limits

| Range at unit scale | Geometry | Maximum triangles per tree |
| --- | --- | ---: |
| Near, to 32 m | Wood, blades and projected sprays | 60,000 |
| Middle, to 110 m | Wood and grouped foliage | 6,000 |
| Far | Two quads blending directional views | 4 |

Set `reach` to change the two switch distances. Both levels draw within
12% of a switch. Oblique views can lose crown coverage. A batch of 25 trees
takes up to three colour draws and three draws for one directional shadow,
plus one for the ground. Additional lights or display passes cost extra.

A batch holds up to 25 prototypes and 64 placements. Four atlases cost
about 21 MiB per full 1024² tile slot with mipmaps. Tiles shrink to fit
`maxTextureSize` (default 2048). Specify the device limit for sharper
detail in mixed groves. Each placement stores 96 bytes per vertex plus
indices across all levels. Reuse prototypes to save atlas space.
Offline wood is generated on first access, including JSON serialization.

## Same camera, two renderers

[Inspect synchronized full-size views](mature-pairs.html). The gallery
shows reference plantings. Individual branch positions can vary with the
library revision. Fine twigs and bark relief are approximations in real time.

| Cycles | WebGL2 |
| --- | --- |
| ![Avenue in Cycles](media/mature/cycles-avenue.webp) | ![Avenue in WebGL2](media/mature/rt-avenue.webp) |
| ![Bark at one metre in Cycles](media/mature/cycles-bark1.webp) | ![Bark at one metre in WebGL2](media/mature/rt-bark1.webp) |
| ![Autumn in Cycles](media/mature/cycles-autumn.webp) | ![Autumn in WebGL2](media/mature/rt-autumn.webp) |
| ![Winter in Cycles](media/mature/cycles-winter.webp) | ![Winter in WebGL2](media/mature/rt-winter.webp) |

## Leaf colour

The summer presets use broad visible bands from the
[ANGERS dataset](https://gitlab.com/jbferet/myshareddata/-/tree/master/LOP/ANGERS).
Some species use proxy measurements.

| Form | Sample numbers | Measurement | Relationship |
| --- | --- | --- | --- |
| Linden | 230, 231 | Tilia tomentosa | Same genus |
| Oak | 232, 233 | Quercus palustris | Same genus |
| Horse chestnut | 216, 217 | Juglans regia | Compound leaf proxy |
| Plane | 248, 249 | Liquidambar styraciflua | Lobed broadleaf proxy |
| Birch | 228, 229 | Alnus glutinosa | Same family proxy |
| Beech | 212, 213 | Castanea sativa | Same family proxy |
