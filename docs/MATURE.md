# Mature broadleaves

[Tree and grove API](API.md#mature-broadleaves) · [Cycles export](API.md#cycles-export) · [Distance measurement](../scripts/measure-mature.mjs)

The two columns use matching cameras, placements and light directions on a
plain ground plane. For the foot comparison the host uses the same
procedural soil patch and scattered leaf geometry in both renderers.
It reads the pocket and litter data from the tree. The library itself
does not draw the terrain. Open the [synchronized viewer](mature-pairs.html)
locally for all fifteen pairs at 100%. Scroll either side to inspect the same pixels.
The [interactive example](../lab/mature.js) runs at `/mature.html` under `npm run dev`.

| Camera | Cycles on CPU | WebGL2 |
| --- | --- | --- |
| Low sun, 20 m | ![Linden in low sunlight](media/mature/cycles-sun.webp) | ![Near linden](media/mature/rt-sun.webp) |
| Against the light | ![Light through individual leaves](media/mature/cycles-back.webp) | ![Backlit sprays](media/mature/rt-back.webp) |
| Under the crown | ![Looking up the scaffold](media/mature/cycles-below.webp) | ![Near branch geometry](media/mature/rt-below.webp) |
| Trunk, 1 m from centre | ![Furrow relief](media/mature/cycles-trunk.webp) | ![Reduced stem](media/mature/rt-trunk.webp) |
| Raking light, 1 m | ![Linden plate edges](media/mature/cycles-bark1.webp) | ![Displaced bark](media/mature/rt-bark1.webp) |
| Raking light, 3 m | ![Lower stem](media/mature/cycles-bark3.webp) | ![Near relief](media/mature/rt-bark3.webp) |
| Raking light, 10 m | ![Stem profile](media/mature/cycles-bark10.webp) | ![Baked relief](media/mature/rt-bark10.webp) |
| Root flare | ![Buttresses descending into soil](media/mature/cycles-foot.webp) | ![Root geometry](media/mature/rt-foot.webp) |
| First fork in winter | ![Collars and saddles](media/mature/cycles-fork.webp) | ![Connected scaffold](media/mature/rt-fork.webp) |
| Five individuals | ![Linden variants](media/mature/cycles-individuals.webp) | ![Five middle crowns](media/mature/rt-individuals.webp) |
| Twelve lindens | ![Twin rows](media/mature/cycles-avenue.webp) | ![Near and middle levels](media/mature/rt-avenue.webp) |
| Six species, 150 m | ![Mixed planting](media/mature/cycles-mixed.webp) | ![Far projections](media/mature/rt-mixed.webp) |
| Autumn | ![Autumn tint by exposure](media/mature/cycles-autumn.webp) | ![Autumn sprays](media/mature/rt-autumn.webp) |
| Winter | ![Leafless branches](media/mature/cycles-winter.webp) | ![Bare shoot geometry](media/mature/rt-winter.webp) |

## Paired image measurements

Run `node scripts/compare-mature.mjs` with `CHROMIUM` pointing to a browser.
The [script](../scripts/compare-mature.mjs) specifies a fixed rectangle
per camera. All values use the decoded 8-bit display images. Δ means
WebGL2 minus Cycles. Mean RGB excludes sky in crown views. Sky is any
pixel within 65 RGB units of (201, 209, 215) by Euclidean distance.
Coverage is the remaining fraction in percent, followed by its change in
percentage points. This includes visible wood. For wood close-ups the
mean includes the full crop and crown coverage is undefined.

Contrast is the root mean square of luma differences between pixels
separated by 1, 8 and 32 pixels horizontally and vertically. It includes
sky gaps. Fine contrast includes noise in the path-traced reference.
These statistics measure appearance in the same framing. They cannot
detect every misplaced leaf or predict temporal shimmer.

| Pair | Reference RGB | Δ RGB | Cover / Δ | Reference contrast | Δ contrast |
| --- | --- | --- | --- | --- | --- |
| sun | 67.8 / 79.3 / 55.7 | -3.7 / -3.3 / -5.5 | 48.4 / -2.9 | 32.6 / 44.1 / 54.7 | 2.2 / -0.2 / 1.7 |
| back | 56.2 / 69.5 / 50.4 | 5.9 / 5.3 / -0.9 | 48.4 / -3.0 | 33.5 / 45.2 / 57.1 | 0.5 / -1.6 / -0.3 |
| autumn | 131.9 / 101.3 / 49.2 | 1.0 / -0.2 / 3.6 | 48.6 / -2.8 | 29.6 / 39.5 / 47.5 | 1.9 / 0.3 / 1.2 |
| winter | 123.9 / 121.5 / 115.6 | -10.6 / -12.2 / -16.1 | 18.1 / 1.2 | 22.2 / 34.8 / 40.2 | 11.7 / 10.9 / 10.5 |
| avenue | 56.2 / 65.7 / 43.6 | 6.4 / 9.0 / 5.5 | 49.6 / -1.3 | 30.2 / 39.2 / 46.3 | -1.3 / -3.7 / -2.4 |
| below | 49.5 / 58.8 / 38.8 | 0.1 / 1.3 / -4.7 | 65.7 / -1.8 | 36.8 / 62.1 / 67.9 | -5.0 / -12.3 / -10.4 |
| individuals | 76.1 / 88.1 / 64.9 | -3.7 / -3.4 / -4.0 | 26.1 / -0.9 | 25.0 / 32.2 / 44.7 | 3.0 / 1.7 / -0.4 |
| mixed | 84.7 / 97.3 / 75.2 | -8.9 / -9.7 / -9.4 | 30.1 / -2.9 | 28.9 / 38.1 / 46.6 | 6.8 / 5.1 / 3.1 |
| strip | 77.2 / 89.7 / 65.7 | -5.1 / -4.6 / -5.9 | 18.7 / -0.5 | 21.8 / 27.8 / 39.5 | -0.5 / 0.3 / -0.4 |
| trunk | 98.6 / 91.2 / 77.4 | -7.4 / -8.3 / -8.5 | — | 12.8 / 22.4 / 34.0 | -5.3 / -2.4 / -2.4 |
| bark1 | 71.3 / 70.4 / 63.1 | 5.7 / 1.1 / -3.0 | — | 14.0 / 18.3 / 24.8 | -8.6 / -3.0 / 0.4 |
| bark3 | 90.1 / 89.2 / 80.9 | -0.6 / -3.5 / -5.7 | — | 21.0 / 31.9 / 43.1 | -11.7 / -2.8 / 1.9 |
| bark10 | 103.0 / 106.2 / 91.3 | 7.9 / 6.2 / 8.1 | — | 23.7 / 39.4 / 57.8 | -4.1 / -0.9 / -0.4 |
| foot | 124.8 / 121.3 / 104.1 | 0.5 / 0.5 / 0.4 | — | 12.1 / 22.1 / 30.9 | -5.3 / -0.8 / 3.5 |
| fork | 159.6 / 161.8 / 153.5 | 0.9 / 0.0 / -0.2 | — | 22.1 / 36.8 / 46.8 | 7.0 / 5.0 / 4.4 |

The winter crown shows the largest short-range contrast excess.
Fine strokes survive but separate into dark dots against bright sky.
From below, the smaller sprays still merge at their bases. At one metre
the bark has similar contrast across 32 pixels but less at one pixel.
Part of that gap comes from sampling noise in the reference. The mixed
view remains darker at 150 m.

## Distance

The camera retreats along +Z from 10 to 200 metres. Each panel changes
focal length to keep a 16.8 m wide field at the tree. The 100 m view is
inside the middle-to-far transition. The reference keeps all the leaves.

![Cycles at 10, 25, 50, 100 and 200 metres](media/mature/cycles-strip.webp)

![WebGL2 at 10, 25, 50, 100 and 200 metres](media/mature/rt-strip.webp)

### Moving camera

![Oblique dolly through the middle to far transition](media/mature/rt-dolly.webp)

Run `node scripts/measure-mature.mjs --dolly` with the same browser
setting as below. The camera moves from 90 to 130 m in 81 half-metre
steps along the horizontal direction (0.28, 0.96). It stays at 1.65 m
and tracks a point at 8.05 m. The numerical test uses a fixed 15° field.
The strip samples the same path every 10 m with a 31° vertical field to
fit the narrow panels. Normalized area scales the pixel count by
(distance / 110)² to compensate for the retreat.

| Distance | Normalized pixels | Mean luma |
| ---: | ---: | ---: |
| 90 m | 15,698 | 74.39 |
| 100 m | 15,593 | 75.08 |
| 110 m | 15,087 | 74.67 |
| 120 m | 14,407 | 73.76 |
| 130 m | 14,352 | 73.13 |

The WebGL2 shadow pass follows the viewing camera's fade. Across the
80 intervals the largest step was 0.58% in luma, 0.74% in any colour
channel and 0.89% in normalized area. Normalized area fell by about
8.6% over the full path. The oblique projection loses coverage
gradually. This test does not rule out individual pixels flickering or
jumps along other paths.

### Measurements

Changing perspective changes the visible area even at full detail. For a
separate level comparison, keep the render camera at 50 m and select each
level with a second camera. Use the same light, 1024² directional shadow
map and transparent background for all three frames. Count covered pixels
in the whole tree including wood. Average each display RGB channel over
those pixels. Brightness here means display luma with weights 0.2126,
0.7152 and 0.0722.

The percentages below are maximum absolute relative changes from the near
level, across the two other levels. Colour reports the worst channel.
Run `node scripts/measure-mature.mjs` with a local browser executable in
`CHROMIUM` to print all five measurements separately.

| Seed 42, summer | Near triangles | Middle | Far | Area | Colour | Luma |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Linden | 52,864 | 4,782 | 4 | 4.04% | 2.65% | 1.66% |
| Horse chestnut | 35,580 | 5,024 | 4 | 3.62% | 3.77% | 3.43% |
| Plane | 44,334 | 6,000 | 4 | 1.25% | 4.16% | 3.70% |
| Oak | 59,580 | 6,000 | 4 | 1.87% | 3.16% | 2.72% |
| Birch | 56,834 | 3,290 | 4 | 3.67% | 3.30% | 1.97% |
| Beech | 59,998 | 4,698 | 4 | 2.04% | 3.47% | 2.13% |

These are calibration results for one view per species on a software
WebGL2 backend. The test does not bound individual pixel error, different
lighting, other seeds, WebGPU or different seasons. During transitions
the renderer submits both levels. A 25-tree view spanning all three levels used seven draws with one
directional shadow and a ground plane. The WebGPU example performs AgX
and display conversion in the material. The grove updates the existing
attribute arrays, uniforms and draw ranges in place. Renderer internals
and initial compilation are outside this allocation claim. The bare
winter linden uses 37,654, 6,000 and 4 triangles.

## Leaf optics and lighting

The source is the [ANGERS leaf optical properties dataset](https://gitlab.com/jbferet/myshareddata/-/tree/master/LOP/ANGERS).
The measurements and processing are described in
[2008](https://doi.org/10.1016/j.rse.2008.02.012),
[2017](https://doi.org/10.1016/j.rse.2017.03.004) and
[2020](https://doi.org/10.1016/j.rse.2020.112173).
For each sample, average the directional hemispherical reflectance
and transmittance separately over 600–680, 500–595 and 420–495 nm.
Take the median across each pair of samples and round to four decimal
places. These broad bands approximate linear RGB. They are not a spectral
rendering transform.

| Form | Sample numbers | Measurement | Relationship |
| --- | --- | --- | --- |
| Linden | 230, 231 | Tilia tomentosa | Same genus |
| Oak | 232, 233 | Quercus palustris | Same genus |
| Horse chestnut | 216, 217 | Juglans regia | Compound leaf proxy |
| Plane | 248, 249 | Liquidambar styraciflua | Lobed broadleaf proxy |
| Birch | 228, 229 | Alnus glutinosa | Same family proxy |
| Beech | 212, 213 | Castanea sativa | Same family proxy |

Four forms still need direct species measurements. Summer tint starts
from the sum of the two bands of scattered energy per channel. Cycles
uses the green-band transmission fraction for its thin-sheet mix.
The real-time approximation accounts for lost light inside sprays,
accumulates projected area above each shoot and darkens the interior
by radial depth. A small leaf highlight remains. Directional transmission
peaks looking into the light and falls to zero facing away.

The fixed reference uses linear RGB (0.22, 0.235, 0.12) for the soil,
(1.12, 1.42, 1.86) for the sky, and (1, 0.81, 0.56) for the sun at
strength 6. The [example setup](../lab/mature-light.js) uses those values,
zero stops of exposure and the same light directions. The sky clear colour
uses the displayed reference sample (201, 209, 215). Both paths use AgX.
Their display transforms and indirect lighting differ. The hemisphere
approximates ground bounce. Directional shadow filtering approximates the
0.07 radian solar disc at a 3 m blocker distance. It cannot reproduce
distance-dependent penumbrae. Sunlit ground still looks lighter in real time.

## Distant geometry

At construction the grove projects the actual branches and blades onto
13 orthographic views. They sample eight horizon directions, four at
45° and one at the zenith. The absolute coordinate sum maps the view
direction to a subdivided octahedron. Barycentric weights choose three
frames, distributed by complementary screen masks across two quads.
Linear depth shifts the sampling position and the stored normals respond
to the light. The slots are 256 pixels square. Empty depths, silhouettes
and disocclusions limit the single-step reprojection. Directions below the
equator clamp to the horizon. The camera-facing geometry cannot reproduce
a full volumetric shadow or a view from directly underneath.

## Wood

The silhouette sheet isolates the wood below the crown. The top row shows
linden, horse chestnut and plane. The lower row shows oak, birch and beech.
Each panel has the same orthographic scale.
Some short side shoots still resemble thorns in silhouette, especially
on horse chestnut and oak.

![Six lower stem silhouettes](media/mature/cycles-silhouette.webp)

Branch growth still uses the shared colonisation targets and pipe radii.
The largest child continues the current sweep. Each side limb takes a sector
out of the parent wall and shares the boundary corners. The open perimeter
runs up one saddle edge and back down the other. The same operation joins
the roots. Relaxation and edge subdivision precede displacement. The base
and terminal rings have caps. Flattening into arrays happens last.

Tests pair every directed edge with its reverse and check the Euler
characteristic at near and middle detail for all six forms and five ages.
They also verify the height of each buried root tip on uneven ground.
These tests cannot rule out every local self-intersection in an acute fork.

## Close views and growth history

The main roots have individual shoulder heights from 0.6 to 1.2 m,
a curved run, a smaller fork and a buried tip. The height field used
for bark falls away along the root. Stretched growth centres compete
for the surface. The nearest two determine the seam. A second finer set
splits the plates locally. A tilted lip creates a raised edge without
detaching geometry. The nominal old lime and oak relief is about 2–5 cm.
Filtering, age and branch radius reduce the actual displacement.
The offline stem retains it everywhere. The real-time vertex displacement
is full through 6 m and fades to zero by 8 m. A shared height field supplies
the tangent slope, height and cavity texture beyond that range.
The other fields use scaly edges, three plate colours, dark basal cracks under
horizontal bands, or small folds around eye marks. Pigment and normal
variation share the displacement field. Weathering favours local −X.
The bark patterns approximate species traits. Eye marks, for example,
do not record the positions of actual lost branches.

Natural growth varies the colonisation volume and scaffold by seed.
The five individuals show a lateral gap, a young raised crown,
a spent leader, an older raised crown and two competing leaders.
The two trees with high lift have trained stems.
A spent axis keeps its wood and loses its leaf placements. A short
overlap seats each petiole inside the arm and extends it into the blade.
The petioles now use the wood material. These small intersecting parts
are independent meshes, so the stem topology tests do not cover them.

The local shoot has six shortening main internodes and four lateral
shoots. Each lateral has eight alternate buds or four opposite pairs
on horse chestnut. Age reduces upward vigour. Birch weights the shoot
direction downward. Winter masks follow these segments in the same eight twig
projections. Near trees can carry one cutout per shoot within the budget.
The middle range subsamples shoots and the far views accumulate projected
bud positions. Very thin lines still break under minification.

## Real-time review at 100%

Each strip shows the same 480 × 320 crop of a 1600 × 900 frame.
Cycles is on the left. Open a strip directly for native pixels on narrow
screens. All Cycles frames and the source geometry are unchanged.

1. With the new lighting the lit plate edges were too smooth and bright.
   Faint checks survived but disappeared on the crest.

   ![Initial raking comparison](media/mature/checks/1.webp)

2. Signed central differences at 1 mm spacing and height-based cavity
   shading recovered texture. The long ridges still read as rounded.
   The final shader also samples a finer octave, removes bark highlights
   and bounds close parallax to the tile border.

   ![Fibre and cavity comparison](media/mature/checks/2.webp)

3. In the summer view, the brightest outer groups still formed a continuous
   edge. Radial lighting concealed too much of each shoot's orientation.

   ![Thick groups in the upper crown](media/mature/checks/3.webp)

4. Projecting every winter shoot made the twigs too heavy. Reducing
   stroke width and opacity brought gaps back into the crown.

   ![Winter strokes before thinning](media/mature/checks/4.webp)

5. One folded spray admitted more sky, but darkened the crown severely.
   The tint needed to account for the area lost to the mask.

   ![Single folded spray test](media/mature/checks/5.webp)

6. Correcting projected colour recovered green. The fan shapes still
   stood out against the sky, particularly with orange foliage.

   ![Light balance in the same summer crown](media/mature/checks/6.webp)

7. Splitting the linden spray between two smaller planes softened those
   fans. Clear sky remains visible between the boughs. Clumps are still
   easier to distinguish than in the reference, especially from below.

   ![Smaller paired sprays](media/mature/checks/7.webp)

## Earlier geometry study log

1. **Raking light at one metre.** The plate boundaries split and rejoin,
   but the narrowest seams on the lit edge produced triangular dashes.
   Filter the displacement over adjacent corners before moving the mesh.
2. **Fine checks.** The first cross-grain pass read like a screen of
   parallel scratches. Shorter, weaker cross cuts and a quieter smooth
   bark material helped.
3. **Repeat in low light.** Raised edges survived filtering. The shadow
   side still loses definition, and the plate spacing looks too uniform
   in places. The extra relief makes clear why the stem needs a budget
   separate from the terminal twigs.
4. **Real-time stem and crown.** The baked surface looked waxy when
   magnified. A first grain pass was too noisy. Both materials now sample a fine
   swatch of directional fibres with short checks. The first
   distant crown filled too many gaps. Smaller projected blade footprints
   and adjusted opacity reduced the area error.
5. **Winter fork.** The zigzag shoots removed many straight radial lines.
   Dense knots of fine twigs still appear where several bud cohorts leave
   the same short branch. Thin wood aliases in the sky.
6. **Foot and light.** The first soil patch still showed a coarse grid.
   Irregular sampling and continuous vertex colours soften that grid.
   The host scatters small grass blades, moss patches and curled litter
   between roots. The rest of the ground remains a simple plane.
7. **Oblique dolly.** A nearly constant average brightness hid speckling
   over entire leaf groups. Ranking texels by the number of projected
   blade centres in their neighbourhood concentrates the gaps in sparse
   areas. The 200 m magnification still resolves fewer fine shoots than
   Cycles. Dither is most apparent on the oblique silhouette.

## Capture notes

Blender 4.3.2 Cycles used the CPU, two bounces and up to seven samples for most
views. The foot used up to twelve and the closest bark views up to fourteen.
The upward, distance and avenue views used up to six samples.
Silhouettes used up to three. No denoiser was available. Sampling noise is most visible through
overlapping foliage. The WebGL2 views use still air and a directional shadow map.
All panels are generated from geometry and procedural materials. The
silhouette panels stop at ground level. The WebGPU check used a 320 × 180
frame on software Vulkan, including a 25-placement draw count.
The pair statistics use WebGL2. The two backends share atlas data and
lighting parameters but can differ in shadow filtering and edge samples.

The 18 m linden uses seed 42, eight twig meshes, 5,581 placements and
178,592 leaves in summer. Its offline stem has 845,988 triangles. A
direct JSON export took about 436 MiB. The supplied importer produced a
60 MiB Blender file with shared twigs. Autumn retains the full summer count. The five
individuals use the inputs below. The individual view
spaces them 15 m apart at 85 m with a 29° vertical field of view.
The oldest crown divides into two main lobes. Age, pruning and seed change
together, so the row cannot isolate the effect of age alone.

| Seed | Age in years | Nominal height in m | Crown lift in m |
| ---: | ---: | ---: | ---: |
| 42 | 70 | 18 | 0 |
| 7 | 40 | 16 | 5.2 |
| 92 | 120 | 19 | 0 |
| 209 | 165 | 17 | 4.7 |
| 108 | 200 | 20 | 0 |

The avenue uses five 78-year-old lindens. Heights are 18, 17.6, 18.3,
18.5 and 17.9 m. The corresponding lifts are 4.1, 4.7, 4.3, 4.9 and
4.5 m with seeds 18, 33, 51, 63 and 94. The spacing allows neighbouring
crowns to touch. For example, the first prototype uses
`growTree('linden',{detail:'mature',seed:18,age:78,height:18,lift:4.1})`.

The main camera is at (0, 1.65, 20), looking at (0, 8.05, 0) with a 54°
vertical field of view. The upward camera looks from (1, 1.6, 1.5) to
(0, 12, 0) at 78°. The trunk camera is at (0, 1.15, 1) looking horizontally
at 65°. The three bark cameras are at 1.2 m above grade,
looking horizontally at 56° with raking light from the left.
The foot view uses (0.8, 0.85, 2.8) at 41°, and the fork uses
(1, 3.8, 5) at 48°. The avenue uses rows at ±5.4 m, spaced 9.3 m apart,
looking toward (0, 8, −12) at 58°. The distant view looks from
(0, 2, 150) to (0, 8, 0) at 18°. The planting order runs left to right
in the order of the measurement table.
