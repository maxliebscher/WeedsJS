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

The last two columns compare Cycles / WebGL2 percentages in the crown
interior. Count a tree pixel as interior when at least 90% of a centred
17 × 17 window is also classified as tree. This excludes many edges
and sky holes. The mask is computed separately for each renderer and
includes dark wood. For winter it mostly selects dense branches.
The first threshold uses relative luminance below 0.1 after decoding sRGB
to linear RGB. The second uses display luma below 25.5 out of 255 to
isolate the darkest patches. Both use weights 0.2126, 0.7152 and 0.0722.

| Pair | Reference RGB | Δ RGB | Cover / Δ | Reference contrast | Δ contrast | Dark % | Deep % |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sun | 67.8 / 79.3 / 55.7 | -5.1 / -4.6 / -9.2 | 48.4 / -3.3 | 32.6 / 44.1 / 54.7 | 3.6 / 1.0 / 2.8 | 76.2 / 74.0 | 9.4 / 8.4 |
| back | 56.2 / 69.5 / 50.4 | 4.3 / 3.6 / -4.8 | 48.4 / -3.5 | 33.5 / 45.2 / 57.1 | 1.5 / -0.6 / 0.7 | 88.0 / 79.5 | 16.4 / 8.9 |
| autumn | 131.9 / 101.3 / 49.2 | -2.0 / -1.9 / 1.7 | 48.6 / -3.2 | 29.6 / 39.5 / 47.5 | 3.2 / 1.8 / 2.7 | 37.0 / 35.1 | 2.6 / 2.9 |
| winter | 123.9 / 121.5 / 115.6 | 6.1 / 5.1 / 2.2 | 18.1 / 0.2 | 22.2 / 34.8 / 40.2 | -4.0 / -2.5 / -2.8 | 38.7 / 40.1 | 0.3 / 0.3 |
| avenue | 56.2 / 65.7 / 43.6 | -5.3 / -3.6 / -8.1 | 49.6 / -1.6 | 30.2 / 39.2 / 46.3 | 0.5 / -1.5 / 0.4 | 82.9 / 84.9 | 22.8 / 19.6 |
| below | 49.5 / 58.8 / 38.8 | -2.7 / -1.8 / -10.5 | 65.7 / -2.7 | 36.8 / 62.1 / 67.9 | -2.7 / -10.5 / -9.1 | 90.8 / 92.5 | 24.9 / 17.1 |
| individuals | 76.1 / 88.1 / 64.9 | -6.7 / -6.7 / -10.0 | 26.1 / -1.1 | 25.0 / 32.2 / 44.7 | 4.3 / 3.0 / 1.1 | 66.8 / 66.7 | 7.4 / 6.3 |
| mixed | 84.7 / 97.3 / 75.2 | -9.5 / -11.6 / -14.1 | 30.1 / -3.7 | 28.9 / 38.1 / 46.6 | 6.8 / 5.1 / 3.4 | 57.9 / 60.9 | 5.6 / 1.8 |
| strip | 77.2 / 89.7 / 65.7 | -4.0 / -3.6 / -7.9 | 18.7 / -0.8 | 21.8 / 27.8 / 39.5 | -0.1 / 0.5 / -0.6 | 65.9 / 62.6 | 6.4 / 2.3 |
| trunk | 98.6 / 91.2 / 77.4 | -8.5 / -7.4 / -4.2 | — | 12.8 / 22.4 / 34.0 | -2.2 / -1.5 / -7.5 | — | — |
| bark1 | 71.3 / 70.4 / 63.1 | 5.4 / 2.8 / 2.1 | — | 14.0 / 18.3 / 24.8 | -5.5 / -1.5 / -3.3 | — | — |
| bark3 | 90.1 / 89.2 / 80.9 | 0.1 / -0.9 / -0.1 | — | 21.0 / 31.9 / 43.1 | -12.6 / -9.4 / -5.8 | — | — |
| bark10 | 103.0 / 106.2 / 91.3 | 7.8 / 7.1 / 10.2 | — | 23.7 / 39.4 / 57.8 | -4.4 / -3.4 / -3.8 | — | — |
| foot | 124.8 / 121.3 / 104.1 | 0.8 / 1.9 / 3.7 | — | 12.1 / 22.1 / 30.9 | -5.5 / -4.8 / -2.9 | — | — |
| fork | 159.6 / 161.8 / 153.5 | 3.2 / 2.2 / 2.1 | — | 22.1 / 36.8 / 46.8 | -6.1 / -4.8 / -4.9 | — | — |

### Interior shade before and after

The middle value in each group is the former real-time gallery at
`d6b32ba`, measured with the same script. A similar mean can conceal a
substantial change in the proportion of deep shadows.

| View | Dark reference | Former | Current | Deep reference | Former | Current |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| sun | 76.2 | 74.7 | 74.0 | 9.4 | 4.5 | 8.4 |
| back | 88.0 | 79.3 | 79.5 | 16.4 | 4.7 | 8.9 |
| avenue | 82.9 | 77.2 | 84.9 | 22.8 | 5.8 | 19.6 |
| below | 90.8 | 93.2 | 92.5 | 24.9 | 8.5 | 17.1 |
| winter | 38.7 | 55.3 | 40.1 | 0.3 | 2.0 | 0.3 |

The avenue now has slightly more interior pixels below 10% linear
luminance than the reference. The deepest shade still falls short by
3.2 percentage points there and by 7.8 points looking up. In the upward
view the blue channel also falls 10.5 display units below the reference.
The transmission tint leaves this view too warm.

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
| 90 m | 15,592 | 72.51 |
| 100 m | 15,423 | 73.60 |
| 110 m | 14,820 | 73.88 |
| 120 m | 14,001 | 72.83 |
| 130 m | 13,892 | 72.29 |

The WebGL2 shadow pass follows the viewing camera's fade. Across the
80 intervals the largest step was 0.77% in luma, 0.94% in any colour
channel and 0.9% in normalized area. Normalized area fell by about
10.9% over the full path. The oblique projection loses coverage
gradually. Other camera paths may give different results.

### Winter flicker over 60 frames

![Winter dolly at native crop size](media/mature/checks/winter-dolly.webp)

Run `node scripts/measure-mature.mjs --flicker` with `CHROMIUM` set.
Optionally set `FRAMES` to an existing folder to write the PNG frames.
The camera travels from 20 to 20.59 m in 1 cm steps in still air.
The 480 × 320 window starts at (520, 165) in the 1600 × 900 view.
The WebP loops at 20 frames per second. The return to frame zero is
excluded. Measurements use raw WebGL2 pixels before compression.

At every pixel subtract the average of the preceding and following
display lumas from the centre frame. RMS is the root mean square
over the 58 interior frames and the complete window. Spikes are the
percentage of those samples whose absolute residual exceeds 32.
This includes genuine edge motion. The last column gives the maximum
relative step in the number of non-sky pixels over all 59 intervals.

| Version | RMS / 255 | Spikes % | Peak area step % |
| --- | ---: | ---: | ---: |
| Previous | 30.205 | 19.187 | 0.817 |
| Current | 5.022 | 0.169 | 0.385 |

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
| Linden | 52,864 | 4,782 | 4 | 4.61% | 2.09% | 1.96% |
| Horse chestnut | 35,580 | 5,024 | 4 | 3.14% | 3.46% | 3.38% |
| Plane | 44,334 | 6,000 | 4 | 2.17% | 4.09% | 3.69% |
| Oak | 59,580 | 6,000 | 4 | 2.57% | 2.43% | 1.62% |
| Birch | 56,834 | 3,290 | 4 | 2.56% | 3.46% | 3.03% |
| Beech | 59,998 | 4,698 | 4 | 1.22% | 3.06% | 2.76% |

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
During grove construction each prototype deposits estimated projected
blade area at shoot centres on a 36³ lattice. Sweeps from all 26 adjacent
directions integrate optical depth. The upper sky carries the greatest
weight. Trilinear samples at buds and wood vertices estimate available
light. Nearby placements attenuate it further according to the solid
angle of their crown ellipsoids. Direct light retains a larger fraction
than ambient light. The transmission bands attenuate blue more strongly
in shade. The projection gains compensate for lost blade area by form
and level. There are no camera-specific tint settings.

The far atlas carries self-shade in its pigment. Its four corners per
quad only approximate neighbour shade. The bake does not track wind or
trace a solar ray through each placement. Real-time directional shadows
still require a shadow map. Direct transmission peaks looking into the
light and falls to zero facing away.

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
internodes. Width-weighted strokes use alpha-to-coverage in the same
draw as the bark. The stroke centre occupies at least a texel before
filtering. Multisampling resolves fractional widths at the pixel scale.
Extreme minification and edge-on sheets can still lose segments.

## Crown and bark review at 100%

The following are native 480 × 320 crops, reference left and real time
right. Open the strips directly to inspect individual pixels.

1. The first directional bake brought deep shadows back, but removed
   too much blue from some leaves.

   ![Upper crown in low sun](media/mature/checks/light-1.webp)

2. The first neighbour estimate made the avenue interior too dark.
   Reducing the optical depth of neighbouring ellipsoids left room for
   light through the aisle.

   ![First neighbour shade](media/mature/checks/light-2.webp)

3. Switching to width coverage joined the twig strokes. The first
   resolve left white edges on a transparent drawing surface.

   ![Initial coverage resolve with white edges](media/mature/checks/light-3.webp)

4. Separating colour sample selection from destination alpha fixed those
   edges. The outer twigs remain more regular than in the reference.

   ![Corrected stroke resolve](media/mature/checks/light-4.webp)

5. A second growth scale and finer transverse checks broke up broad
   bark cells. The lit crest still looked brown.

   ![Finer bark checks](media/mature/checks/light-5.webp)

6. The outline sampled at texel centres improved tips. The midrib
   disappeared on the brightest blades where the colour atlas clipped.

   ![Initial leaf profile](media/mature/checks/light-6.webp)

7. The full-frame winter check preserved more connected tips. Dense
   bundles can still merge at small scales.

   ![Full-frame winter check](media/mature/checks/light-7.webp)

8. Lighter lichen and a cooler dry crest reduced the colour difference.
   The reference retains finer surface variation.

   ![Final raking comparison](media/mature/checks/light-8.webp)

9. Adjusting the silhouette for the mip chain recovered coverage.
   Close sprays still look broad when seen from underneath.

   ![Coverage after filtering](media/mature/checks/light-9.webp)

10. Signed distance in the spare relief rows restores a narrow vein
    near the viewer. Some adjacent blades still share an edge.

    ![Near leaf detail](media/mature/checks/light-10.webp)

## Earlier real-time review at 100%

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
