# Mature broadleaves

Grow small-leaved linden, horse chestnut, plane, English oak, silver birch
or European beech from a seed.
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
Enable multisampling for fine twigs and leaf edges. Both renderers use
smooth coverage over colour, texture, cube and node backgrounds. A clear
alpha below one with no scene background selects stochastic coverage.

Omit the wind argument to keep the last world-space wind. It starts at
`{x:1,z:0.4}`. Passing a new vector resets any missing component to zero.
Use `{x:0,z:0}` for still air. This wind animates leaves independently of
the `wind:[x,z]` growth bias.

Use **Seed** and **Grow tree** to change the specimen. **Camera** and
**Angle** move around the same mesh. **Leaf** stays 0.4 m from one blade
or a bare winter bud. **Branch collar** shows both cheeks and the top of
a low fork. **Root flare** and the 1, 3 and 10 m stem views turn in 120°
steps. **Crown** keeps the tree 60 m away and narrows the lens to 22°.

Run `node scripts/capture-mature.mjs` on a machine with hardware WebGL2
and WebGPU for paired 1600 × 900 PNGs. It builds the lab, uses installed
Chrome or Edge (or `CHROMIUM`) and writes an index under `test-results/`.
For the four main species, three angles show the leaves, foot, fork,
stem at 1, 3 and 10 m and the crown at 60 m. Winter exposes the forks.
A second seed shows how the gaps in the oak and linden crowns move.

Run `node scripts/capture-mature.mjs --distance` for six summer trees.
The first five views per tree use a fixed 21° lens and a separate
observer to isolate the three WebGPU levels, a mirrored sun at the far
level and a WebGL2 far view. Use these enlargements to inspect detail.

The next row compares both sides of each switch at the same camera
position. The flight strip uses the moving camera for level selection
at 86%, 94%, 100%, 106% and 114% of each cut. Both strips show native
WebGPU crops from a 1920 × 1080 frame with the eye 1.65 m above grade.
The first switch uses an 86° vertical field of view to fit the tall
crowns. The second uses the lab's 54° lens. Each five-frame sequence
keeps its lens fixed. Scroll horizontally for the second switch. The 42 PNGs include all 30 fixed views and 12 strips.
`capture.json` records camera positions, levels, triangle counts, far
texel footprints and timing. The script flags runs of 100 seconds or more.

Run `node scripts/capture-oak.mjs` to compare the summer oak in your
working tree with the last commit, or with the commit in `OAK_BEFORE`,
from 2 to 60 m on a meadow. It also times both versions.

## Growth and placement

Set `height` and `lift` (clear stem) in metres and `age` in years.
Choose a `season` and a `shape` of `natural`, `clipped` or `pollard`.
Growth responds to prevailing wind and neighbouring crowns. On beech
and linden, buds bordering a lost lateral grow towards the opening in
staggered groups. Beech spreads its foliage in layers on arching boughs.
Horse chestnut carries upright spring flowers. Birch bears trailing
shoots along the limbs. At middle distance short and long birch shoots
fan out from the same buds. Gaps between groups of leaves, lighter tips
and different inclinations let neighbouring shoots overlap in depth.

To customise a tree, set `options.form` or change a copy in `matureForms`.
Per-tree values take priority over edits to a registered form. Either can
set the upper leaf colour with `green` throughout the leafy seasons or
tint plate bark with `bark`. A positive `coverage` scales far leaf opacity,
which saturates at one. Seeded growth respects an explicit `leader` or
`floor`. Only natural crowns use `spread`. Clipped and pollarded crowns
have fixed target widths, and pollards grow from a fixed head.

Use `rootOffsets` to grade individual buttresses. With eight guides on
beech, linden or birch, all eight shape the upper flutes. The weakest
flute ends in the trunk wall. The other seven lead into roots.

The resting forms of oak, beech, linden and birch have three to five
uneven buttresses above the root collar. In a live grove, the natural
summer oak develops five to seven supports unless the host supplies
individual offsets. The differences between species are modelling
assumptions. Oak has strong ribs, beech has broad smooth folds, linden
bears burrs and basal shoots, and birch has the smallest flare.
The [section tests](../test/trunk-profile.test.mjs)
cut the wood mesh at 0.5, 1, 1.5, 2 and 3 stem radii above ground. They
use a separate section above the flare for the reference radius and fit
each centre independently so lean does not inflate the largest radius.

### Root depth and terrain contact

Place the origin at local grade with Y up. Beech, linden and birch
have four to seven rounded roots. Their near and middle wood meshes
at unit scale and default grade extend at least **0.25 m below the
ground** on slopes up to 20° with up to 0.10 m of local relief.
At horizontal distance `r = hypot(x, z)` metres, the deepest supported
ground is `y = -r * tan(20°) - 0.10`. The trunk and each root cross a
surface another 0.25 m below that limit before closing. These distances
scale with the tree if the host scales the finished mesh. The far
projection has no physical underside.

The [contact tests](../test/mature-detail.test.mjs) check both meshes
of all four main species for 42 seeds each. On level ground, the wood
has a single closed contour. The tests check connected wood on slopes
up to 20° and on 10 cm waves in eight directions. For beech, linden and
birch they also cut sections every 5 cm from −15 to +30 cm, measure
the radius of each nose against its width at half length and check
the burial limit and the triangulated lab surface.

Use `ground.mound` to blend the host terrain into the foot. The
samples run from +X towards −Z. At each `at` point the
suggested lift is `rise` metres. Ease it to zero over `run` metres
radially outwards and interpolate between neighbouring samples.

For oak on uneven ground, use the larger of this lift and the local
surface variation relative to the same slope. Adding the two can
expose small detached patches of the broad skirt. The tests use this
contact rule for oak and the unmodified waves for the other three
species. The [lab floor](../lab/mature-light.js) connects the samples
to a flat surround in one mesh of 1,080 triangles, separate from the
tree budgets.

Reuse a prototype with a placement's `tree` index, `at` position and
`turn` in radians. Change the seed for a different skeleton. Rebuild the
grove after moving individual trees or changing season. Crown shade is
baked at setup and stays fixed as branches sway. For the standard summer
oak this stores visibility in several directions. A moving light samples
that visibility each frame and the scene shadow map supplies finer shadows.
See the [API reference](API.md#mature-broadleaves) for custom forms and array layouts.

## Cost and limits

Growth and grove creation are synchronous and **block the calling thread**.
Display a loading screen before starting. Grow a few prototypes and reuse
them for many placements. Each distinct prototype needs a separate bake.

One 18 m summer linden (age 70, seed 42, 5,581 shoots) with one placement
took **1.40 s** on an MSI GE76 Raider 11UH (Intel Core i7-11800H,
Windows 11 Pro x64, Node 24.14.0). In the median run of five fresh Node
processes, `growMatureTree` took 106 ms and `createMatureGrove` took
1,297 ms with default settings. Timing began after imports and ended when
the grove returned. This excludes offline wood, GPU upload and shader
compilation. Measure on the target device before choosing a batch size.

| Range at unit scale | Geometry | Maximum triangles per tree |
| --- | --- | ---: |
| Near, to 32 m | Wood and projected sprays | 60,000 |
| Middle, to at least 110 m by default | Main boughs and shoot-aligned foliage | 6,000 |
| Far | Two quads blending directional views | 4 |

Within 8 m of the placement origin in both world and tree space, the
nearest projected shoots can give way to curved blades, stalks and
twigs. Close leaves show two rounded lobes at the linden petiole and
the double teeth of birch.
The default birch and linden blades use 74 triangles each in this pool.
A detailed summer oak shoot has 32 curved blades with 260 triangles each
and 11,568 triangles including its wood, petioles and buds. At most seven
such shoots replace cards at once, adding up to 80,962 triangles.
The oak ranks these shoots by the nearest blade after rejecting distant
shoots by their bounds.
The **entire batch** shares at most 96 detailed shoots, 150,000
additional triangles and 140,000 vertices in the near draw. The value of
`grove.closeTriangles` is the net increase after subtracting replaced
sheets. `grove.triangles` gives the base counts per prototype.
The extra buffers reserve at most 14.6 MiB of vertex and index data,
plus CPU templates and selection tables. The limits apply even with
overlapping canopies. More distant shoots remain projections and the
switch can be visible in dense foliage.

With the default forms at 18 m, age 70, summer, seed 42, the base
counts from `grove.triangles` are as follows.

| Species | Near | Middle | Far |
| --- | ---: | ---: | ---: |
| English oak | 60,000 | 6,000 | 4 |
| European beech | 60,000 | 6,000 | 4 |
| Small-leaved linden | 60,000 | 6,000 | 4 |
| Silver birch | 51,064 | 6,000 | 4 |
| Plane | 49,636 | 6,000 | 4 |
| Horse chestnut | 39,248 | 6,000 | 4 |

In leaf, the middle mesh follows the strongest shoots beyond the solid
boughs with tapered strips. The saved triangles carry more foliage.
Most cards show one, two or four of the tree's own near sprays, oriented
at the bud. Beech keeps the forks that carry its flat fans. Each fan
spreads from a single point on a rendered limb. Birch carries hanging
strands with connected stems. The change to upright shoots is staggered
in the middle projection. On birches taller than 24 m this also affects
the live shoots, reaching full strength at 34 m. Winter keeps the bare
branch framework.

For taller trees the near and middle levels sample across shoot cohorts
when the cards do not all fit. The near cards grow in area to cover omitted
sprays. Basal shoots and detailed blades keep their size. The far bake
uses all sprays and accounts for the wider clusters. Density compensation
is calibrated up to **40 m of generated tree height**, before placement
scaling. Above 40 m the crown can thin out or change density between levels.
Taller trees still cost more to grow and bake at the same triangle budgets.

Far views use the middle bark surface, its normals and a separate mask for
foliage. With a shadow-casting directional light, the visible quads face
the viewer and the caster faces the light. The receiver follows each
light ray to the caster plane. This avoids a straight self-shadow where
the two planes intersect. Other objects still shade the tree and it still
casts a shadow. These views have 248 usable texels across each full-size
projection. Fine twigs merge when enlarged, especially on silver birch.

The default switches use distance to the foot. The first is 32 m.
For the second, the grove budgets 1.5 screen pixels per far texel at
1080p from the start of the 12% overlap. It uses the current camera
projection, the largest placed card in the batch before uniform scaling,
and the packed tile resolution. Zooming in or packing smaller tiles
moves the far switch out. An orthographic view keeps the middle mesh
if a far texel would exceed the budget.

| Height in the distance check | Near to middle | Middle to far | Pixels per far texel at the cut | At 88% of the cut |
| --- | ---: | ---: | ---: | ---: |
| 18 m (standard height) | 32 m | 110 m | 0.87 | 0.99 |
| 24 m (horse chestnut) | 32 m | 114 m | 1.13 | 1.29 |
| 36 m (linden) | 32 m | 170 m | 1.13 | 1.29 |
| 40 m (beech, oak, birch, plane) | 32 m | 189 m | 1.13 | 1.29 |

These footprints use a full tile, unit scale, the 54° camera above and
the most magnified corner of the far quad. For a perspective camera,
let `s` be 1.24 times the tallest tree height including any stretch
(use at least 1 for the stretch), `n` the usable texels per view and
`f` the focal length in pixels at 1080p. The switch is the larger of
110 m and `ceil((f * s / (1.5 * n) + s / 2) / 0.88)`. The half-span
allows for the eye approaching from above. Oblique views can lose
crown coverage. More screen pixels at the same field of view enlarge
the footprint in direct proportion to frame height.

An explicit `reach: [near, far]` overrides both distances, including
the texel budget. Placement scale multiplies both distances. Adjacent
levels both draw within 12% of a switch. One batch uses up to three colour draws and
three caster draws for one directional shadow. The lab floor adds one
colour draw. Additional lights or display passes cost extra.

A batch holds up to 25 prototypes and 64 placements. The grove selects
by distance and submits the whole active range, including offscreen
placements. Let the host cull spatial batches. Each placement stores
96 bytes per vertex plus indices across all three levels.

Four RGBA8 atlases with mipmaps cost about 21.3 MiB per full 1024² tile
slot. A batch with leafy beech, birch or summer oak uses a separate colour atlas
for middle sprays, keeping the near mipmaps intact. This adds 5.3 MiB
per full slot across that batch. The square grid can include empty slots.
Tiles halve until the grid fits `maxTextureSize` (minimum and default 2048). Specify the device
limit for sharper detail in mixed groves. Reuse prototypes to save atlas
space.

Offline wood is generated on first access, including JSON serialization.

## English oak in summer

The live grove evaluates a second growth pass for a natural summer oak.
It estimates the light available to each tip in the original crown.
On open ground the lowest boughs bend under load and turn up at the
tips. Gaps follow the spacing of the forks. An explicit scaffold rise,
a high lift or neighbouring trees constrain this open growth. Exposed
ends carry most of the foliage. Groups of five to eight leaves share
a terminal bud, with a lighter second flush on some shoots.

The base swells around old wounds. Plates of cork split along the grain
and break across it in shorter checks. The bark coordinates continue
through the smaller limbs at a finer scale. Spare near triangles round
their bends. Middle-distance branches share the edges of successive
strips through each fork. Sprays attach to the triangles actually drawn.
The close geometry, intermediate sprays and distant projection use the
same pose. The exported wood and bud transforms keep the resting
scaffold shared by the seasons. A replacement outline or a different
shoot structure keeps the general leaf builder.

A second pass through the loaded crown integrates leaf area along 26
directions. Seventeen paths at or above the horizon contribute to five
overlapping directional samples per shoot. Those samples rotate with
each placement. The grove uses the host's lights, including the sky and
ground colours of a hemisphere light. Transmitted yellow-green light
varies with local blade and vein thickness. A cooler, paler underside
has a wider highlight. Fine projected blades keep their individual
inclinations in the same texture as the bark relief. The shadow of a
bark ridge uses three height samples towards the light, fading out
between 8 and 14 m.

## Leaf colour

Both grove renderers use the same [shadowed direct transmission](API.md#leaf-transmission). Set `translucency` between 0 and 1 on the tree for export or on the grove for display. If both are set, the factors multiply. The default is 1.

We chose sRGB swatches for the upper face, underside and transmitted
light of each species in spring, summer and autumn. These are artistic
choices for this renderer. We convert them to linear RGB, favour green
over red and blue in living foliage, and shift toward gold and copper as
leaves turn. The underside is paler and rougher. Light through a leaf is
yellower and more saturated than light reflected from either face. Before
lighting and projection, the reflected and transmitted fractions on each
side sum to less than one per channel. Birch and beech have thinner, more
translucent blades than oak. Winter shoots carry no blades.
