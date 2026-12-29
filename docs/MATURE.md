# Mature broadleaves

[Usage, options and offline layout](API.md#mature-broadleaves)

These are diagnostic views on a plain ground plane. The two columns use
the same physical cameras and placements. The light directions match.
The environment lighting, shadow filters and display transforms differ.

| Camera | CPU path tracing | Real time |
| --- | --- | --- |
| Low sun, 20 m | ![Linden in low sunlight](media/mature/cycles-sun.webp) | ![Near linden](media/mature/rt-sun.webp) |
| Against the light | ![Light through individual leaves](media/mature/cycles-back.webp) | ![Backlit sprays](media/mature/rt-back.webp) |
| Under the crown | ![Looking up the scaffold](media/mature/cycles-below.webp) | ![Near branch geometry](media/mature/rt-below.webp) |
| Trunk, 1 m from centre | ![Furrow relief](media/mature/cycles-trunk.webp) | ![Reduced stem](media/mature/rt-trunk.webp) |
| Twelve lindens | ![Twin rows](media/mature/cycles-avenue.webp) | ![Near and middle levels](media/mature/rt-avenue.webp) |
| Six species, 150 m | ![Mixed planting](media/mature/cycles-mixed.webp) | ![Far projections](media/mature/rt-mixed.webp) |
| Autumn | ![Autumn tint by exposure](media/mature/cycles-autumn.webp) | ![Autumn sprays](media/mature/rt-autumn.webp) |
| Winter | ![Leafless branches](media/mature/cycles-winter.webp) | ![Bare shoot geometry](media/mature/rt-winter.webp) |

## Study log

1. **Side view, 131,040 leaves.** The gaps between cushions joined into
   broad streaks of sky. One almost straight bough started just above the
   roots. Raised the minimum scaffold start, lengthened shoots and increased
   the number of placements.
2. **Side and trunk, 190,656 leaves.** The crown closed more convincingly
   around the leader. At one metre the trunk showed long vertical facets
   like fluting. Added intermediate rings and smaller irregular furrows.
3. **Trunk and upward view.** The relief had depth but the grooves still
   ran too evenly. The bottoms of side branches flared to nearly the full
   width of their parent. Reduced the depth, varied the path of the grooves
   and narrowed the base of secondary branches.
4. **Backlight.** The brighter sky and leaf colour kept green visible
   through the edge. The centre was still quite dark. The shoots around
   the lowest boughs formed conspicuous separate balls. The render also
   showed grain where several layers of leaves overlapped.
5. **Autumn.** The exposed top turned orange and the inner branches held
   darker leaves. The change was too synchronous across the lower crown.
   Real lindens also lose leaves unevenly during this stage. This model
   retains summer leaf count until winter.
6. **Distance comparison.** The first pair of intersecting distant planes
   made a vertical seam. Both samples now face the camera with complementary
   coverage. The winter texture turned thin twigs into dense dark clumps.
   The near and middle winter meshes now sample the bare axes directly.

## Capture notes

Blender 4.3.2 Cycles used CPU rendering at 1600 × 900 with ten samples,
two bounces and no denoiser. Linked twig meshes were instanced on points,
using the instance tint and a 32% translucent diffuse component. The
wood shader added procedural noise bump. The real-time column used
WebGL2 with one directional shadow map and still air. The 18 m linden
uses seed 42, eight meshes of 32 leaves and 5,958 placements. The avenue
repeats this tree with rotations to expose repetition. For a less regular
avenue vary seeds and pass the neighbouring crown positions.

The main camera is at (0, 1.65, 20), looking at (0, 8.05, 0) with a 54°
vertical field of view. The upward camera looks from (1, 1.6, 1.5) to
(0, 12, 0) at 78°. The trunk camera is at (0, 1.15, 1) looking horizontally
at 65°. The avenue uses rows at ±6 m, spaced 11 m apart, looking toward
(0, 8, −12) at 58°. The distant view looks from (0, 2, 150) to (0, 8, 0)
at 18°. The planting order below runs left to right.

| Seed 42, summer | Near triangles | Middle | Far |
| --- | ---: | ---: | ---: |
| Linden | 59,996 | 5,000 | 4 |
| Horse chestnut | 30,446 | 5,310 | 4 |
| Plane | 47,858 | 5,408 | 4 |
| Oak | 60,000 | 5,582 | 4 |
| Birch | 53,674 | 4,198 | 4 |
| Beech | 60,000 | 5,358 | 4 |

The first middle-distance pass lost most leaves because the projected
radius was under one texel. The cluster atlas now measures blade radii
in its own texel scale, with a coverage test for both projected clusters.

The real-time trunk loses fine relief. The folded projections are easier
to see from below. Far trees approximate lighting on a curved normal field
and cannot reproduce the depth or exact shadows of individual branches.
Transitions can show dither and density changes. The path-traced views
retain sampling noise, particularly under the crown. The avenue uses twelve trees.

A separate 320 × 180 Cycles smoke test rendered 40 placements of one linked
linden with 238,320 twig instances. Forty unique prototypes were not tested.
A WebGL2 scene with 25 trees from all six forms, three active levels,
a ground plane and one directional shadow map recorded seven renderer calls.
WebGPU also produced a 320 × 180 test frame on software Vulkan. These
checks measure geometry and submission costs. They do not establish a
frame rate on physical hardware or prove allocation behaviour inside the renderer.
