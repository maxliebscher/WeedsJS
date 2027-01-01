# Changelog

## Unreleased

- Smoothed close beech leaves and the bases of serrated leaves. Softened glare behind the nearest shoot. Broadleaf limbs now limit cumulative turns across forks. Shaded shoots are shorter, with side growth and clearance from thick wood.

- Added tapered shoots, petioles, species-specific buds and annual scars to close broadleaf views. Heavy branches curve more gradually. Close leaves have folded surfaces, raised veins, light transmission and a waxy upper face. Inspect a shoot or limb with [the close cameras](docs/BROADLEAVES.md#close-views). `CanopyInfo.twigTriangles` reports the extra local geometry.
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
