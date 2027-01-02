# Changelog

## Unreleased

- Shrubs, herbs and flowers keep their outline, stems and gaps when they change to the distant model. The model is now taken from the real plant, and every leaf changes on its own instead of the whole plant drawing together. Hazel and blackthorn no longer look like a closed curtain from afar.
- Plants in streamed fields keep their proportions. One that thins out with distance now shrinks into the ground as a whole instead of standing there as a narrow strip, and large plants do so farther away. Set `thinning: 0` to keep every plant of a small planting.
- Walk through low boughs: pass `contacts` to the trees of `weedsjs/canopy` and their twigs bend round each body, keep their length and swing back. Use [`weedsjs/limbs`](docs/API.md#sprung-limbs) for your own trees and bushes, and see the [walk](lab/walk.html).
- Grass, crops, ferns and bushes now swing back after a body has passed instead of standing upright at once. Set the time with `swing` in `createPlantContacts`, or 0 for the former behavior.
- Short grass lies down along the way under a body, at its full length, and rises again.
- Walk in first person without a leaf in front of the eye: `lens` fades fields and trees that come closer than a set distance.
- Leaf shadows stay free of fine parallel lines from close by with `fine` in `treeLight`.
- Wood ferns and reeds are leaf green. They turned turquoise under a blue sky.
- See tapered shoots, petioles, buds and annual scars when you come close to a broadleaf. Leaves are folded, with raised veins and a waxy upper face. Open a shoot or limb with [the close cameras](docs/BROADLEAVES.md#close-views). `CanopyInfo.twigTriangles` reports the extra geometry.
- Give foliage shadowed backlight in WebGL and WebGPU. Set `translucency` from 0 to 1, use the [host helpers](docs/API.md#leaf-transmission) or compare [ten plants](lab/backlight.html).
- Fix black or missing foliage in WebGPU lab builds that loaded Three's shader nodes twice. The build now rejects duplicate copies.
- Grow oaks, beeches, limes and hornbeams with `weedsjs/canopy`: closed crowns with real gaps, split bark, roots in raised soil, fallen leaves, any age and season. Wood resolves to single leaves near the eye and to a picture of the whole tree far away. Runs on WebGPU and its WebGL 2 backend. See [options and costs](docs/BROADLEAVES.md) and the [tree page](lab/broadleaves.html).
- Grow six mature broadleaves with seasonal foliage, pruning, root offsets and responses to wind and neighbouring crowns. Export shared twig meshes or place trees in a WebGL2 or WebGPU grove.
- Inspect continuous root collars, fluted trunks, branch joints and curved leaves in the [tree lab](lab/mature.html). The grove shares a bounded pool of detailed shoots within eight metres.
- Added TypeScript declarations for mature trees, groves and the WebGPU material. See [placement and budgets](docs/MATURE.md).
- Align middle foliage with the original shoots. Keep the distant bark colour and prevent a diagonal self-shadow on far crowns in both renderers.
- Attach middle beech fans to rendered boughs and give birch sprays connected hanging strands. Stagger the upright shoots of tall birches.
- Give summer English oak directional crown light, curved leaves with vein relief and buds, and weathered bark. Open-grown oaks spread low boughs under clusters of terminal leaves. The live trunk has split bark plates, old sockets and five to seven buttresses.
- Adapt the default far switch to the camera and packed resolution at 1080p. Explicit `reach` distances still take precedence.
- Keep the far crown visible at high coverage. Sample all shoot cohorts on tall trees and compensate their projected area up to 40 m of tree height.
- Respect custom leaf colours, fork and leader heights, and plate bark tints. Mature groves retain the last wind and use smooth edge coverage over texture, cube and node backgrounds.
- Document synchronous growth and grove setup with a measured example. Fix non-finite conifer geometry with one whorl and reject invalid whorl counts.
