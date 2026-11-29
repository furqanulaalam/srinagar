# Srinagar

A real-time 3D simulation of Srinagar, Kashmir, built with three.js. It shows the real sky, the live weather, and the actual terrain, lakes and landmarks.

```bash
npm install
npm run dev          # → http://localhost:5173
npm run build        # static build in dist/ (relative paths: host it from any folder, e.g. GitHub Pages)
npm run bake         # re-download & re-bake real-world data (needs internet, ~1–2 min)
npm run check-astro  # print today's sunrise/sunset/moon for Srinagar in IST
```

## What's real

| | Source | Notes |
|---|---|---|
| **Sun, moon, stars** | `astronomy-engine` (VSOP87/ELP) | Positions include refraction and are always computed in IST. The moon is lit at its true phase. The ~5,000 stars from the HYG catalogue turn with local sidereal time. The Milky Way sits on the real galactic plane. |
| **Local sunrise** | baked DEM + earth curvature | Shows when the sun actually clears the Zabarwan ridge as seen from the Boulevard (about an hour after astronomical sunrise in winter), and when it drops behind the hills. |
| **Mountain shadows** | GPU ray-march over the heightmap | Long shadows from Zabarwan at dawn and from the Pir Panjal at dusk. Includes the solar-disc penumbra and curvature. |
| **Weather** | Open-Meteo (live, refreshed every 10 min, cached offline) | Drives temperature, cloud layers (low/mid/high), rain and snow rate, wind speed and direction (clouds, waves, trees, rain slant, the eagle's drift and the thermals it rides, shikara drift), visibility (fog), and snow depth. Thunderstorms bring lightning, with thunder delayed by the speed of sound. |
| **Air quality** | Open-Meteo Air Quality | PM2.5 sets the haze, sun colour and turbidity. Srinagar's winter smog inversion is real. |
| **Terrain** | SRTM via AWS Terrarium tiles | ~31 m grid over 32 × 32 km, plus a 180 km far ring covering the Pir Panjal, Harmukh and Wular. |
| **Lakes, river, roads, buildings** | OpenStreetMap (Overpass) | Dal (four basins and its floating gardens), Nigeen, Anchar and the Jhelum sit at their real surface levels (Dal ≈ 1,581 m). Built-up area is estimated from street density. |
| **Seasons** | Kashmir valley phenology by day of year | Chinars: green → gold → crimson (Harud) → bare. Also poplar and willow colour, paddy / mustard / stubble fields, the Pampore saffron bloom (late Oct–mid Nov), almond blossom at Badamwari (March), the Tulip Garden (April), lotus on the Dal (Jul–Aug), migratory waterfowl (Nov–Mar), the snowline, and Dal ice after a cold spell. |
| **Daily life** | | The floating vegetable market gathers at first light (≈ 04:45–07:45). Windows light up on an evening curve, and houseboat strings and Boulevard lamps come on after dusk. Shikaras wait at the numbered Boulevard ghats. On cold mornings and evenings wood smoke curls from old-city chimneys. Chinar leaves drift down in Harud, almond petals in March, and fireflies come out on summer nights. The Ghanta Ghar clock shows the real time. |
| **Places** | OpenStreetMap positions & footprints | 32 places, including Foreshore Road (a smooth four-lane lakefront drive from Nishat to Hazratbal with a stone-walled promenade, chinars, benches, ghats and lamps), Tyndale Biscoe School and Mallinson Girls School on their shared Sheikh Bagh campus behind the Ghanta Ghar (every school block from its OSM footprint, the boundary wall, both gateways and the playing field), the old city on the Jhelum (Khanqah-e-Moula, Pathar Masjid, Budshah Tomb, Raghunath Mandir, Dastgeer Sahib, Aali Masjid), Nehru Park with the floating post office, and the Boulevard ghats (a stone embankment and promenade from Dalgate to Nehru Park, with all 21 numbered boat stands at their OSM positions: gateway and number board, steps down to the water, a timber landing with its booth, and shikaras moored nose-in). The three Mughal gardens on the Dal are laid out from their OSM plans, checked against satellite imagery: Nishat Bagh (568 × 354 m, twelve terraces, the channel and its tanks, the lower pavilion, the zenana wall of blind arches between octagonal towers), Shalimar Bagh (590 × 250 m on three terraces, the Diwan-e-Aam over its chini khana waterfall, the Diwan-e-Khas platform, the black-marble baradari in its tank) and Cheshme Shahi (the spring house, the two-storey pavilion over the main terrace wall, the entrance stairs). Their terrace levels follow the DEM, chadars carry the water down every wall, and the flower borders bloom from April to October. Hazratbal, Jamia Masjid and the Shankaracharya Temple are rebuilt from their OSM plans, satellite imagery and photographs: Hazratbal’s long hall of marble-jaali arches with the dome on its octagonal drum, the single minaret and the corner kiosks, the tent-roofed prayer ground, the lawns and a lakefront promenade with its two piers, on ground settled level with the shore; Jamia’s 118 m brick square round its garden court and tank, the two-pitched ring of tin roofs, and four gate towers with portals, timber lanterns and spires, the qibla tower tallest; Shankaracharya’s octagonal plinth and stepped-corner sanctum after H. H. Cole’s 1869 survey, facing east up its walled stair, on a walled summit terrace reached by the long stair from the road. Hari Parbat is rebuilt from OSM, imagery and photographs too: the Durrani fort along the summit ridge (its OSM outline with crenellated rubble walls, octagonal towers with timber eaves, the square tower, the north, middle and palace courts on their own levels, the tank, the outer bailey on the south slope and the stepped path up from the north, floodlit at night) on a wooded hill; the surviving stretches of Akbar’s Nagar Nagar wall where OSM maps them, with Kathi Darwaza (its great arch recess, passage arch, inscription panels and blind niches), Sangeen Darwaza and Bachi Darwaza; and Makhdoom Sahib on the south slope (the long arcade on its high stone terrace, the shrine with its tiered green roof and white lantern over the saint’s tomb, Masjid Aisha, the side mosques, Kastoor Pend and the western stairway down the hill). The city centre is rebuilt the same way: the Ghanta Ghar as renovated in 2021 (the red-brick shaft in three stages with arched recesses, the timber clock stage with four Roman-numeral dials that keep real time, the pagoda eave, spire and flag, floodlit in the tricolour at night) at the north-east end of the Lal Chowk square (33 m wide and 120 m long between the rows of shops, as in the satellite imagery: checkered grey paving, benches and planters, timber shelters and kiosks, tall lamps), with the big blue-roofed courtyard block and the teal hall north of it that OSM doesn’t map; the timber Zero Bridge (151 m of plank deck with lattice railings on seven log-crib piers with cantilever beams and fans of struts, carved gabled pavilions over the piers and lantern lamps); and Sher Garhi, the Dogra palace compound on the Jhelum (the L-shaped riverside block that now holds the City Museum, the blue-roofed ranges, the wooded garden and the Gadadhar temple). The Dal’s lived-in half follows the satellite imagery, since OSM maps only its open basins: north-east of the floating gardens the hamlets stand on spines of made land in open water, each with a comb of radh (floating vegetable strips) reaching out from it, loose rafts drifting in the lanes between, brick houses with tin roofs and willows on the banks; to the south and west the demb gardens are long narrow vegetable plots cut by boat channels, green from March and bare in winter; the lotus beds of the northern basin come up in June and flower in July and August. Char Chinar is its OSM islet (a rubble-walled square with corner bastions, a paved walk and parapet, the four chinars at their mapped positions, two red-and-green pavilions, cypresses, lamps and the timber pier north). The Tulip Garden is laid out from its 26 OSM beds, each levelled into the slope as a terrace and planted in long rows in bands of colour that come up in March and bloom in April, with the paved axis and its four fountain roundabouts, cypress-lined cross paths and lamps. Khanqah-e-Moula stands on its OSM footprint by the Jhelum, after the Kashmir Archive’s description and photographs: a dressed-stone plinth, two storeys of dark deodar with brick infill, arcaded galleries all round under green tin roofs, the green three-arched porch of the main entrance on the east and the double-height portico over the river, an upper gallery of arched windows, three stacked pyramidal eaves, the open pavilion and the 38 m green spire with its gilt finial; around it the stone prayer platform, the graveyard with its chinars, the small domed stone mosque and the embankment wall and ghat on the river. Dastgeer Sahib (white plaster, green arched windows, a bracketed eave and a timber lantern on the ridge) and Aali Masjid (a long timber hall behind a pillared verandah under a red hipped roof, with its gabled porch and the park fountain) take their OSM footprints too. So do the three slope shrines of Hari Parbat: Sharika Devi (salmon-red ranges with timber verandahs round a court cut into the slope, the white beehive dome with orange dormers on four pillars, the red canopy over the vermilion Shila, the stone stair up from the west), the ruined Akhund Mullah Shah mosque (grey ashlar on a carved plinth, blind arched panels, corner shafts, the east iwan, the broken drum of its dome, and the rubble-walled grounds with their chinar) and Gurdwara Chatti Patshahi (the white marble front with its porch and corner chhatris, the arcaded upper storeys under the onion dome, two gold Nishan Sahibs, the marble court between red-roofed shelters). On the Jhelum’s left bank, Pathar Masjid takes its OSM footprint opposite the Khanqah: Nur Jahan’s grey stone facade of nine arched bays in framed recesses, the tall flat-topped central pishtaq over its doorway, the low two-step roof, the four-square garden with a chinar in each lawn, and a stair down to a riverside walk with its stone embankment, ghat and pavilion. Budshah’s tomb stands where the satellite imagery shows its domes, in the Mazar-i-Salatin graveyard: brick walls with framed arch panels and lattices, a pent eave, the big dome and four smaller ones on drums of blind arches, and the royal enclosure’s wall of stone niches. The Raghunath Mandir, after a 1912 photograph, has its two-storey arcade on the river wall, the ribbed white shikhara with its gilded kalash and saffron flag, the corner spires, and a ghat. The University of Kashmir’s Hazratbal campus is laid out from its OSM outline, its 41 mapped buildings and about forty more read off the satellite imagery, each block with white walls, rows of framed windows and hipped tin roofs in the colour the imagery shows, on level lawns: the Allama Iqbal Library (the white tower of ribbon windows between solid shafts, with its Urdu name board and roof masts, on a two-storey podium with a crenellated parapet and a grid of pyramidal roof lights, its reading halls lit all night), the Convocation Complex (a fan-shaped hall stepping down from a domed drum inside a ring of grey-green stone wings with cream pilasters and scalloped teal fascias), the Maulana Rumi Gate on Hazratbal Road (a pointed arch of dressed stone between two lantern towers, iron gates, flags along the drive), the red 400 m athletic track with its football pitch, the cricket ground, courts, the central fountain, campus roads and paths with lamps, deodars and cypresses along University Main Road, and Naseem Bagh, Akbar’s chinar garden of 1586, in rows of broad chinars with white-painted trunks. |

## Modes

- **🧭 Explore**: orbit, pan and zoom. Click a landmark label to fly there and read its story.
- **🦅 Eagle**: fly as a Himalayan golden eagle, seen from behind (or through its eyes with V). Look where you want to go (drag, or double-click to lock the mouse) and it banks round in a coordinated turn. W beats the wings, Shift tucks them into a stoop (diving trades height for speed, pulling out trades it back), S flares, and low and slow over a roof, a tree or a rock it lands and perches. Left alone it cruises in bouts of beats and glides. By day thermals rise off sunny slopes and the city (black kites circle in them) and wind blowing up a slope gives ridge lift. C calls. The wing and tail feathers are rebuilt every frame from a shoulder–elbow–wrist skeleton; the head stays level; the city's rooftops are sampled from top-down height renders so it can skim them.
- **🛶 Shikara**: tap W in a steady rhythm to row faster, A/D to steer.
  - Collect 28 floating lanterns.
  - Pick up kahwa from a vendor shikara and deliver it to a named houseboat (E).
  - Race the Char Chinar time trial (T).
  - Find 7 hidden photo spots.
  - Wind pushes you around. Progress is saved.
- **🎬 Tour**: a cinematic guided tour of 18 places.
- **📍 Places (G)**: every place, grouped by area. Click one to fly there and read its story.
- **⏳ Playground (P)**:
  - Live or time machine, with time-lapse up to 1 h/s.
  - Jump to dawn, sunrise, noon, golden hour or night.
  - Weather presets: clear, clouds, overcast, rain, thunderstorm, heavy snow, fog, Dal mist.
  - Season jumps: almond blossom, tulips, summer lotus, Harud chinars, Chillai Kalan freeze.
- **📷 Photo mode (H)**: hides the UI and saves a PNG. **🔊 Sound (M)**: a procedural soundscape (water, wind, rain, birds, crickets, thunder).

URL parameters: `?t=2026-11-26T07:45` (IST), `?weather=storm|snow|fog|mist|rain|overcast|cloudy|clear`, `?mode=eagle|shikara|tour`, `?q=low|medium|high`, `?speed=600`, `?fps`, `?play`, `?fixedres` (turn off adaptive resolution).

## Rendering

- **Image**: everything after bloom happens in one finishing pass. It applies Khronos PBR Neutral tone mapping (true daylight colours and no ACES hue shifts), contrast-adaptive sharpening (AMD CAS), a light grade, a vignette and dithering. Eye adaptation follows the light actually reaching the ground, so golden hour, overcast days and snow are each exposed sensibly.
- **Light**: the terrain gets baked horizon-based ambient occlusion. Sun shadows are texel-snapped and size themselves to the view (crisp up close, still present from the air). Landmarks have procedural world-space surface detail (ashlar, brick, marble panels, deodar planks, tin ribs, mown lawns) that fades out before it can alias. Garden channels mirror the sky.
- **Smoothness**: dynamic resolution keeps the frame rate steady and spends spare GPU time on extra pixels. Landmark meshes are merged into a few hundred draws (from ~4,900). Houses have three levels of detail. Cloud coverage is baked into a texture once per frame instead of evaluating noise per pixel. The lake reflection is skipped when no water is in view, and bloom is skipped by day unless the sun is on screen. The HUD avoids `backdrop-filter`, which re-blurs the live canvas every frame.

## Code map

```
scripts/bake-data.mjs      real-world data → public/data (DEM, land-use masks, OSM vectors, stars)
src/core/                  projection, IST clock, shared uniforms + atmosphere shader chunks, quality presets
src/astro/                 sun/moon/sidereal time, terrain-horizon sunrise
src/weather/               Open-Meteo client, weather state (live → forecast → climate normals → playground)
src/world/                 terrain (+ baked AO), terrain shadows, sky, clouds (+ cloud field), water, lighting,
                           seasons, buildings, vegetation, landmarks (kit, extra places, Mughal gardens, Boulevard ghats, Sheikh Bagh schools, Hazratbal, Jamia Masjid, Shankaracharya, the Jhelum riverfront), Foreshore Road, fountains, ambience
                           (leaves, smoke, fireflies), boats (+ the shikara model, with a coarse stand-in past 150 m), birds, precipitation, night lights, mergeStatic
src/core/post.js           finishing pass (tone map, CAS sharpen, grade) and the dynamic-resolution controller
src/modes/                 explore, eagle, shikara game, guided tour
src/ui/                    HUD, playground, labels, cards;  src/audio/ procedural soundscape
```

Attribution: map data © OpenStreetMap contributors (ODbL). Elevation: Mapzen Terrarium / AWS Open Data (SRTM). Weather: Open-Meteo.com (CC BY 4.0). Stars: HYG Database (CC BY-SA 4.0). Landmark models are procedural interpretations, not survey-accurate replicas. Houseboat names are fictional.

## Contributing

The aim is a Srinagar that people from Srinagar recognise, at eye level and from the air, that runs smoothly on an ordinary laptop. These rules keep it that way.

### Real places, real sources

- **Build from evidence, not from memory.** Every landmark comes from its OpenStreetMap footprint, satellite imagery, survey drawings and photographs. Generic shapes don't count as a rebuild. The tools in `scripts/research/` fetch OSM features, stitch Esri imagery and resample it into a landmark's own frame.
- **OSM for positions, imagery for shapes.** Imagery here sits 3–7 m off OSM. OSM names, tags and even nodes can be wrong (Shalimar's black pavilion is tagged "Diwan-e-Khas", Budshah's tomb node is 12–23 m off its domes), so cross-check them.
- **Check where every photo was taken.** Commons files titled "Pathar Masjid" show Fatehpur Sikri, and one "Raghunath Mandir" is in West Bengal. Read the file's location before using it.
- **Don't commit downloaded material.** Keep imagery, photos and Overpass dumps outside the repo (for example in `/tmp/srinagar-research/<place>/`). Only derived coordinates and measurements go into the code.
- **Credit what you use.** New data sources go into the attribution line above and in the HUD. Respect their licences (OSM is ODbL, HYG is CC BY-SA).
- **Don't hand-edit `public/data/`.** It is generated by `npm run bake`. Change `scripts/bake-data.mjs` and re-bake instead.
- **Treat places with respect.** Most landmarks are living shrines, mosques, temples and a gurdwara. Keep their story cards factual and neutral, and keep anything invented (such as houseboat names) clearly fictional.

### Fitting into the world

- **One place, one module.** A landmark lives in `src/world/landmarks/<place>.js`, is registered in `src/data/landmarks.js` (position, tier, view, story) and is built through `guard()` in `landmarks/index.js`, so a place that throws is logged and left out while the rest of the city still loads.
- **The terrain is a 31 m grid and a surface model.** The DEM includes tree canopies and roofs (it read Naseem Bagh 25 m too high). You can't sculpt detail into it. Give courts and terraces their own floor and level the grid under them with a `plan<Place>()` function that calls `settleUnder` from `kit.js`. Plan functions run in `main.js` *before* the terrain is built.
- **Every lit material goes through `mat()`** (`src/world/materials.js`). A bare `MeshStandardMaterial`, Lambert or Phong material made at runtime renders *nothing*, with no error, because it lacks the shared atmosphere uniforms.
- **Reuse the kit.** `kit.js` has arches, holed walls, Kashmiri roofs, axis frames, prisms and settling helpers. Add to it rather than copying geometry code between modules.
- **Mark moving or per-frame objects `userData.dynamic`.** Everything else is merged by `mergeStatic` into a few hundred draws, and it won't exist under its own name in the scene afterwards.
- **Look at new buildings at eye level from outside.** Hand-built geometry with the wrong triangle winding looks fine from the air and see-through from the street.

### Performance is a feature

- **No frame-rate regressions.** Measure at `?fixedres` with `?fps` on, over several fresh loads, before and after. Differences of 2–3 fps are noise and laptops throttle over long sessions, so interleave the runs.
- **A/B with a temporary URL flag in the code, not by toggling things in the console.** Toggling `castShadow` or `.visible` live gives misleading numbers, and merged meshes can't be found by name.
- **Trees are the expensive part.** A chinar is about 620 triangles and casts shadows. An orchard tree is about 130 and a pine about 50. Dense woods near tour stops should be mostly orchard and pine.
- **Keep the HUD cheap.** No `backdrop-filter` over the canvas, and write label transforms only when they change.

### Effort where it shows

Places are `tier: 1` (the icons most visitors see) or `tier: 2`. Tier 1 places get the full treatment: survey drawings, several photos, fine detail. Tier 2 places get a quick pass: the right position and footprint, overall shape, colours and roof from one good photo.

### Before you open a pull request

- `npm run build` finishes with no errors or warnings.
- A fresh load of the production build (`npm run preview`) shows no console errors.
- Each mode still works: Explore, Eagle, Shikara and Tour. Check the extremes with URL parameters too: `?weather=storm`, `?weather=snow`, a night time with `?t=…`, and `?q=low`.
- Your change has been viewed both from the air and at eye level.
- If you added or rebuilt a place, the README says what it is built from.
- Commits are small and focused, with a subject line that says what changed in plain words.

## Known gaps

Good places to start:

- Roofs never take snow (the shared roof shader tints its snow by the vertex colour).
- Interiors are solid or simple: Jamia Masjid's 378 deodar pillars, the Khanqah's papier-mâché and khatamband work, the Hari Parbat fort courts.
- The Jhelum embankment only exists at Pathar Masjid, Khanqah-e-Moula and Raghunath Mandir, not along the whole river through the old city.
- The Dal's hamlet spines and lotus beds are hand traces, and no shikaras use the lanes between the floating gardens. The four basins have no names on the map.
- The buildings round Lal Chowk are generic OSM blocks. The old city round the Khanqah is thin, and the Gurdwara's neighbourhood is open grass where the imagery shows dense houses.
- Guesses that need better sources: Shankaracharya's stair route, Sharika Devi's stair, a modern photo of Raghunath Mandir, and the Sir Syed Gate at the university.
- Pathar Masjid's terrace is a compromise with the DEM, so its east retaining wall is taller than the real one. At Sher Garhi, the sim's riverbank lies about 20 m east of OSM's.
