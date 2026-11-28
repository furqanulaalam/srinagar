# Landmark research tools

Used to rebuild landmarks from real plans (OSM, satellite imagery, surveys, photographs). Run from the repo root; keep
downloads out of the repo (e.g. in `/tmp/srinagar-research/<landmark>/`).

| Script | What it does |
|---|---|
| `overpass.sh out.json LAT LON [R]` | every OSM feature within R m (default 450), with geometry |
| `local.mjs out.json LAT LON BEARING id…` | prints OSM ways/nodes (`w123`, `n456`, or `all`) in a local frame: u = m along BEARING (° cw from north), v = m to its left |
| `tiles.mjs NAME LAT LON HALF_M ZOOM DIR` | Esri World Imagery tiles stitched into `DIR/NAME.png`; prints centre pixel and m/px (z18 ≈ 0.49 m/px; z19 isn't available over Srinagar) |
| `strip.mjs SRC DST CX CY MPP LAT0 LON0 IMGLAT IMGLON BEARING U0 U1 V0 V1 RES` | resamples a stitched image into the same u/v frame, red ticks every 50 m in u: read terrace lines, tanks, roofs off directly |
| `wstrip.mjs SRC DST CX CY MPP IMGLAT IMGLON X0 X1 N0 N1 RES [overlay.json]` | resamples a stitched image into world coordinates (x east, n north = −z), yellow grid every 500 m, red every 100 m; optional overlay `[[rgb, [[[x, z], …], …]], …]` of world polylines (OSM water, roads, buildings): read off outlines in world coordinates directly |
| `crop.mjs SRC DST X0 Y0 W H [SCALE]` | crop + nearest-neighbour zoom |
| `dem.mjs LAT LON BEARING FROM TO STEP` | baked DEM heights along a line (what the sim's terrain will give) |

Satellite imagery sits 3–7 m off OSM here: trust OSM for positions, imagery for shapes. OSM names and tags can
be wrong (Shalimar's black pavilion is tagged "Diwan-e-Khas"). JPEG → PNG goes through macOS `sips` (or any converter); pngjs is a
devDependency, so no Python imaging library is needed.
