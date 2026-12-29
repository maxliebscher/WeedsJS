# Mature broadleaves

[Tree and grove API](API.md#mature-broadleaves) · [Cycles export](API.md#cycles-export) · [Distance measurement](../scripts/measure-mature.mjs)

The two columns use matching cameras, placements and light directions on a
plain ground plane. The sky model, tone mapping and shadow filters differ.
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
| Linden | 59,998 | 3,252 | 4 | 2.53% | 2.90% | 2.74% |
| Horse chestnut | 33,634 | 3,248 | 4 | 1.26% | 3.45% | 0.91% |
| Plane | 46,544 | 3,480 | 4 | 3.07% | 1.55% | 0.75% |
| Oak | 60,000 | 3,566 | 4 | 2.61% | 1.11% | 0.83% |
| Birch | 59,996 | 3,198 | 4 | 1.27% | 1.78% | 1.56% |
| Beech | 59,996 | 3,610 | 4 | 1.91% | 0.85% | 0.63% |

These are calibration results for one view per species on a software
WebGL2 backend. The test does not bound individual pixel error, different
lighting, other seeds, WebGPU or different seasons. During transitions
the renderer submits both levels. The bare winter linden uses 59,998,
5,998 and 4 triangles respectively.

## Wood

The silhouette sheet isolates the wood below the crown. The top row shows
linden, horse chestnut and plane. The lower row shows oak, birch and beech.
Each panel has the same orthographic scale.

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

## Study log

1. **First joined stem.** The old sleeve ended at an abrupt ledge. Shared
   openings removed that ledge. The first roots still stood high like
   spokes, with dark pockets between them.
2. **Foot and fork.** Widening the bottom ring and lowering the outer
   root control points brought the foot into contact with the plane.
   Some roots still look too straight. The summer canopy obscured the
   junction, so the fork comparison uses winter wood.
3. **Bark at one metre.** Broad fluting survived the topology change.
   Finer surface sampling, warped longitudinal grooves and broken seams
   improved it. Early real-time grain produced a diagonal weave. The final
   close shader evaluates fine detail in stem coordinates. The two
   renderers still resolve different scales of relief.
4. **Looking up.** Projecting the axes and edge-on blades into the same
   atlas made dark needles. The new atlas uses the blade outlines with
   a minimum projected width. Foreshortening and overlapping cut-outs can
   still reveal the shape of a spray.
5. **Shadowed levels.** With shadows off the first linden comparison looked
   close. With shadows on, far luma was 131.17 versus 113.37 nearby.
   Bright exposed birch wood also crossed the crown. The revised elevation
   distinguishes small shoots from white bark and accounts for missing
   interior shadow.
6. **Cross-species calibration.** Birch still reached 128.08 versus 119.88
   near. Beech had a red-channel shift above five percent. Adjusting
   projection tint and cluster span reduced the discrepancies.
7. **Distance strip.** Similar mean colours hid flat patches in the far
   canopy. Depth differences now darken recesses and lift protruding shoots.
   Middle cushions tilt independently. The final comparison above still
   shows a loss of fine structure at long range. The two elevations cannot
   supply full parallax.

## Capture notes

Blender 4.3.2 Cycles used the CPU, two bounces and nine samples for most
views. The upward, distance and avenue views used six samples. Silhouettes
used three. No denoiser was available. Sampling noise is most visible through
overlapping foliage. The WebGL2 views use still air and a directional shadow map.
All panels are generated from geometry and procedural materials. The
silhouette panels stop at ground level. The WebGPU check used a 320 × 180
frame on software Vulkan. It checks rendering separately from the WebGL2
measurements above.

The 18 m linden uses seed 42, eight twig meshes, 5,581 placements and
178,592 leaves in summer. Autumn retains the full summer count. The five
individuals and the avenue draw from these inputs. The individual view
spaces them 15 m apart at 85 m with a 29° vertical field of view. The
avenue repeats the five prototypes with different rotations. The comparison
shows gaps opening in the oldest crown. Age, pruning and seed change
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
