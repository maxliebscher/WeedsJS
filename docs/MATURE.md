# Mature broadleaves

[Tree and grove API](API.md#mature-broadleaves) · [Cycles export](API.md#cycles-export) · [Distance measurement](../scripts/measure-mature.mjs)

The two columns use matching cameras, placements and light directions on a
plain ground plane. For the foot comparison the host uses the same
procedural soil patch and scattered leaf geometry in both renderers.
It reads the pocket and litter data from the tree. The library itself
does not draw the terrain. The sky model, tone mapping and shadow filters differ.
Open an image at full resolution to inspect individual leaves and bark.

| Camera | Cycles on CPU | WebGL2 |
| --- | --- | --- |
| Low sun, 20 m | ![Linden in low sunlight](media/mature/cycles-sun.webp) | ![Near linden](media/mature/rt-sun.webp) |
| Against the light | ![Light through individual leaves](media/mature/cycles-back.webp) | ![Backlit sprays](media/mature/rt-back.webp) |
| Under the crown | ![Looking up the scaffold](media/mature/cycles-below.webp) | ![Near branch geometry](media/mature/rt-below.webp) |
| Trunk, 1 m from centre | ![Furrow relief](media/mature/cycles-trunk.webp) | ![Reduced stem](media/mature/rt-trunk.webp) |
| Root flare | ![Buttresses descending into soil](media/mature/cycles-foot.webp) | ![Root geometry](media/mature/rt-foot.webp) |
| First fork in winter | ![Collars and saddles](media/mature/cycles-fork.webp) | ![Connected scaffold](media/mature/rt-fork.webp) |
| Five individuals | ![Linden variants](media/mature/cycles-individuals.webp) | ![Five middle crowns](media/mature/rt-individuals.webp) |
| Twelve lindens | ![Twin rows](media/mature/cycles-avenue.webp) | ![Near and middle levels](media/mature/rt-avenue.webp) |
| Six species, 150 m | ![Mixed planting](media/mature/cycles-mixed.webp) | ![Far projections](media/mature/rt-mixed.webp) |
| Autumn | ![Autumn tint by exposure](media/mature/cycles-autumn.webp) | ![Autumn sprays](media/mature/rt-autumn.webp) |
| Winter | ![Leafless branches](media/mature/cycles-winter.webp) | ![Bare shoot geometry](media/mature/rt-winter.webp) |

## Distance

The camera retreats along +Z from 10 to 200 metres. Each panel changes
focal length to keep a 16.8 m wide field at the tree. The 100 m view is
inside the middle-to-far transition. The reference keeps all the leaves.

![Cycles at 10, 25, 50, 100 and 200 metres](media/mature/cycles-strip.webp)

![WebGL2 at 10, 25, 50, 100 and 200 metres](media/mature/rt-strip.webp)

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
| Linden | 59,998 | 4,480 | 4 | 2.13% | 2.75% | 1.08% |
| Horse chestnut | 32,232 | 4,734 | 4 | 3.47% | 1.40% | 0.67% |
| Plane | 47,574 | 6,000 | 4 | 4.07% | 1.25% | 0.68% |
| Oak | 59,998 | 6,000 | 4 | 3.19% | 2.39% | 0.33% |
| Birch | 59,998 | 3,766 | 4 | 1.55% | 1.98% | 0.94% |
| Beech | 59,996 | 5,064 | 4 | 2.14% | 1.76% | 0.10% |

These are calibration results for one view per species on a software
WebGL2 backend. The test does not bound individual pixel error, different
lighting, other seeds, WebGPU or different seasons. During transitions
the renderer submits both levels. A separate 25-tree view across the three levels used seven
draw calls including the ground and directional shadow pass. The bare
winter linden uses 60,000,
5,996 and 4 triangles respectively.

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
for bark falls away along the root. Two families of winding splits meet
on the linden. Oak adds transverse cuts and deeper relief. The other
fields use scaly edges, three plate colours, dark basal cracks under
horizontal bands, or small folds around eye marks. Pigment and normal
variation share the displacement field. Weathering favours local −X.
The bark patterns approximate species traits. Eye marks, for example,
do not record the positions of actual lost branches.

Natural growth varies the colonisation volume and scaffold by seed.
The five individuals in the gallery use a lateral gap, a dominant axis,
a spent leader, one-sided growth and two competing leaders respectively.
A spent axis keeps its wood and loses its leaf placements. A short
overlap seats each petiole inside the arm and extends it into the blade.
The petioles now use the wood material. These small intersecting parts
are independent meshes, so the stem topology tests do not cover them.

## Study log for this revision

1. **Foot and trunk.** Long furrows replaced most of the pinched dots in
   the first low-resolution Cycles check. The grooves ran almost parallel
   and two straight root ends remained above the soil.
2. **Stem and individuals.** Crossing finer splits broke up the grooves.
   Lowering and turning the second half of each root helped the profile.
   The widest crown ran out of the right side of the five-tree frame.
   The next version narrowed the spread of the competing leaders.
3. **Contact and fork.** The soil pockets and litter made the bottom edge
   less abrupt. The first winter fork looked smoother, though particularly
   small lateral shoots can still disappear against the larger branch.
   A first pass at separating middle sprays lost 23.58% of projected
   area on horse chestnut.
4. **Full-size foot and distance strip.** The larger frame exposed a
   black crease on the left of the stem. A short root could double back
   through the flared wall. The middle trunk also pinched in and the
   plane still lost too much foliage. Increasing stem sides and allowing
   more independently oriented sheets helped within the original limits.
5. **Root opening and level comparison.** Joining the root directly to
   the opening removed the black notch in the repeat view. Some ridges
   still look too regular and the simplified soil has a visible outer edge.
   The table reports the final fixed-camera comparison. Its largest area
   error remains on plane.

The middle projection uses groups of blade centres within radii of
13.6–19.4 cm. The blade edges extend beyond those radii and groups can
overlap in projection. A hard 40 cm limit on connected screen regions
would also split natural overlaps. Radial exposure darkens the interior
at all distances. The far projection adds depth contrast and approximates
the missing interior shadows. The two elevations still lose parallax.
Dither and subpixel leaves can leave isolated pixels, particularly against
a bright sky. Anisotropic filtering depends on renderer support.
The upward view still shows overlapping leaves merging into larger patches.
Close WebGL2 bark is busier than its Cycles counterpart. The trunk at 200 m
is particularly flat in the distance strip, which magnifies the far image.

## Capture notes

Blender 4.3.2 Cycles used the CPU, two bounces and up to eight samples for most
views. The foot and trunk used up to twelve. The upward, distance and avenue views used up to six
samples. Silhouettes
used up to three. No denoiser was available. Sampling noise is most visible through
overlapping foliage. The WebGL2 views use still air and a directional shadow map.
All panels are generated from geometry and procedural materials. The
silhouette panels stop at ground level. The WebGPU check used a 320 × 180
frame on software Vulkan. It checks rendering separately from the WebGL2
measurements above.

The 18 m linden uses seed 42, eight twig meshes, 5,581 placements and
178,592 leaves in summer. Its offline stem has 845,988 triangles. A
direct JSON export took about 435 MiB. The supplied importer produced a
60 MiB Blender file with shared twigs. Autumn retains the full summer count. The five
individuals and the avenue draw from these inputs. The individual view
spaces them 15 m apart at 85 m with a 29° vertical field of view. The
avenue repeats the five prototypes with different rotations.
The oldest crown divides into two main lobes. Age, pruning and seed change
together, so the row cannot isolate the effect of age alone.

| Seed | Age in years | Nominal height in m | Crown lift in m |
| ---: | ---: | ---: | ---: |
| 42 | 70 | 18 | 0 |
| 7 | 40 | 16 | 5.2 |
| 92 | 120 | 19 | 0 |
| 209 | 165 | 17 | 4.7 |
| 108 | 200 | 20 | 0 |

The main camera is at (0, 1.65, 20), looking at (0, 8.05, 0) with a 54°
vertical field of view. The upward camera looks from (1, 1.6, 1.5) to
(0, 12, 0) at 78°. The trunk camera is at (0, 1.15, 1) looking horizontally
at 65°. The foot view uses (0.8, 0.85, 2.8) at 41°, and the fork uses
(1, 3.8, 5) at 48°. The avenue uses rows at ±6 m, spaced 11 m apart,
looking toward (0, 8, −12) at 58°. The distant view looks from
(0, 2, 150) to (0, 8, 0) at 18°. The planting order runs left to right
in the order of the measurement table.
