# Mature broadleaf regression captures

Compare the two images for a species and season at native resolution. Each
64 × 64 view uses the same orthographic framing on both sides of the comparison.
The first three columns use WebGL2 and the last three use WebGPU. Within each
set the levels are near, middle and far. The camera is at (0.28d, height/2, d)
with d set to 24, 65 and 150 metres respectively. Seed 42, no wind, a solid
background and fixed directional and hemisphere lighting isolate geometry,
shading and atlas differences. Both paths use Chromium 148 software rendering
with MSAA. The WebGPU captures use an sRGB render target.

| Row | Age in years | Height in metres |
| --- | ---: | ---: |
| 1 | 1 | 2.1514 |
| 2 | 5 | 4.8107 |
| 3 | 20 | 9.6214 |
| 4 | 70 | 18 |
| 5 | 1 | 0.05 |
| 6 | 1 | 0.5 |
| 7 | 5 | 1.5 |
| 8 | 20 | 2 |

Magenta marks a growth exception on b070587. At 5 cm only oak produced
geometry in that revision. The far view in that row is enlarged to show the
quad. The other views retain the spray scale. Leaf lengths, dead shoots and
spray sheets have physical dimensions independent of tree height. On very
small trees they can dwarf the stem and the far atlas can look rectangular.
Horizontal streaks in some middle views are also visible in the baseline.

[Pixel changes by view](changes.csv) counts pixels with any RGB change
and gives the largest and mean absolute channel differences on a 0–255 scale.
NA indicates that the old tree could not be grown. Each renderer is compared
against its own baseline.

| Species | Spring | Summer | Autumn | Winter |
| --- | --- | --- | --- | --- |
| linden | [before](b070587/linden-spring.png) · [after](linden-spring.png) | [before](b070587/linden-summer.png) · [after](linden-summer.png) | [before](b070587/linden-autumn.png) · [after](linden-autumn.png) | [before](b070587/linden-winter.png) · [after](linden-winter.png) |
| horseChestnut | [before](b070587/horseChestnut-spring.png) · [after](horseChestnut-spring.png) | [before](b070587/horseChestnut-summer.png) · [after](horseChestnut-summer.png) | [before](b070587/horseChestnut-autumn.png) · [after](horseChestnut-autumn.png) | [before](b070587/horseChestnut-winter.png) · [after](horseChestnut-winter.png) |
| plane | [before](b070587/plane-spring.png) · [after](plane-spring.png) | [before](b070587/plane-summer.png) · [after](plane-summer.png) | [before](b070587/plane-autumn.png) · [after](plane-autumn.png) | [before](b070587/plane-winter.png) · [after](plane-winter.png) |
| oak | [before](b070587/oak-spring.png) · [after](oak-spring.png) | [before](b070587/oak-summer.png) · [after](oak-summer.png) | [before](b070587/oak-autumn.png) · [after](oak-autumn.png) | [before](b070587/oak-winter.png) · [after](oak-winter.png) |
| birch | [before](b070587/birch-spring.png) · [after](birch-spring.png) | [before](b070587/birch-summer.png) · [after](birch-summer.png) | [before](b070587/birch-autumn.png) · [after](birch-autumn.png) | [before](b070587/birch-winter.png) · [after](birch-winter.png) |
| beech | [before](b070587/beech-spring.png) · [after](beech-spring.png) | [before](b070587/beech-summer.png) · [after](beech-summer.png) | [before](b070587/beech-autumn.png) · [after](beech-autumn.png) | [before](b070587/beech-winter.png) · [after](beech-winter.png) |

## Results

All 1,152 views rendered. The baseline produced 1,032 views and failed
during growth for 120. Of the paired views, 336 are pixel-identical and
696 changed. All 48 full-grown far views are identical. In WebGL2 the
12 changed full-grown views are leafy oak and horse chestnut at near and
middle range. The middle differences affect at most three pixels per view.
On WebGPU the fixed-detail backface correction affects all 48 full-grown
near and middle views, including winter.

## Controlled shader tests

[Raw readbacks](shader-probes.json) measure red and alpha averaged over a
64 × 64 plane. WebGL2 uses the canvas and WebGPU a linear render target.
Compare within a backend because the colour encodings differ.

| Test | b070587 | Fixed |
| --- | --- | --- |
| Partial coverage, pixels with red above alpha by more than one code value | 4096 on each path | 0 on each path |
| WebGPU far red with only hemisphere light, shadows disabled / enabled | 90 / 62 | 90 / 90 |
| WebGL2 far red with hemisphere light, without / with a shadow-casting spot | 158.5 / 158.5 | 158.5 / 133.5 |
| WebGPU fixed detail red under directional light, front / back | 117 / 99 | 117 / 117 |

The transparent case uses a screen-space coverage threshold to keep the
surviving samples opaque. A solid background retains the original alpha-to-coverage path.
The probe uses a zero-intensity spot to change the shadow configuration
without changing incident light.

The reported age-5 horse chestnut and 2 m linden did not reach zero
visibility on b070587. A 2 m horse chestnut with leaf parameters
[0.12, 0.19, 4] reproduced it. The tests also exercise a 48 cm horse
chestnut with seed 4 after correcting leader height.

## Reproduction

Run from the repository root with dependencies installed. Set CHROMIUM to a
WebGPU-capable Chromium executable if the Playwright browser is unavailable.
The baseline shader probe should fail. It prints all measurements first.

```sh
mkdir -p /tmp/mature-base
git archive b070587 src | tar -x -C /tmp/mature-base
node scripts/mature-grid.mjs /tmp/before /tmp/mature-base/src
node scripts/mature-grid.mjs /tmp/after
node scripts/compare-mature-grid.mjs /tmp/before /tmp/after
node scripts/mature-grid.mjs /tmp/before /tmp/mature-base/src --probe
node scripts/mature-grid.mjs /tmp/after src --probe
node --test test/mature-review.test.mjs
```
