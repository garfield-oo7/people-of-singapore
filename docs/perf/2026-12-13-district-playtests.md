# Singapore district playtests · 13 December 2026

## Scope

Eight GPT-6.2 Sol reviewers each played one district on the local production build of `8d267d5`. The desktop guest sessions used 960 × 600 or 1280 × 800 windows, mainly at 15:00 SGT in the game, with evening checks in Raffles Place and Kampong Gelam. Reviewers used movement controls for walks and the local position hook to get between widely separated sites. They recorded 188 screenshots. Some switched from the shared browser to local Chromium after pointer lock or frame delivery failed.

The follow-up checks used Chromium against local production builds. Coordinates below are district metres in (x, z) order. Each entry separates observations during the original walks from changes and repeat checks. No authenticated production traffic was involved.

## District findings and fixes

### Raffles Place and Boat Quay

- The river reflected long, bright stripes by day and night. All four waterfront scenes now use a common reflection normal with shorter ripples that fade when the projected waves get too small to resolve. The same river view at (−111, −172.02) showed a calmer surface at both 15:00 and 20:00 SGT.
- Players could walk through a mapped tree at (−111.57, −165.11). A repeat walk now stops at z = −164.31. The circular Progress and Advancement plinth used a square collision boundary. The diagonal walk now ends about 0.51 m from the visible rim, down from 1.73 m. A test checks clearance in 32 directions.
- The overview now prioritises the sculpture label. The two original guided walks completed. The yellow lines remained continuous on the sampled Battery Road bend and crossing.

### Marina Bay

- Looking down under the west deck at (−74.92, −20) filled the screen with concrete. The deck underside and quay rail now constrain the camera separately from walking. The steep view shows the player and paving again. A regression test checks the camera height and lower walking surface.
- The Merlion Fountain walk stopped on a low step with the statue's head cropped. The new stop at (−5, −11) faces the statue from dry paving. The route preview and the view from the stop show the full statue.
- A tree on the sidewalk ramp moved 3.5 m sideways. The Jubilee Bridge minimap now draws the deck over water using its actual footprint. The original walk covered both approaches, the steps, rail and an encounter with a resident.

### Sentosa

- Turning sideways at (1.10, 48) put the camera across the suspension cables. It now stops inside the opposite hanger at x ≈ −1.11. Both ramps and the beach and island limits held in the original walks.
- The towers suggested access to upper floors. The walking route stays at ground level. A continuous timber enclosure marks the solid base and the stop faces both towers from the approach. The upper decks remain scenery.
- The lagoon uses the shared water fix. The settled guest map showed labels for the bridge, towers and Southernmost Point. The initial blank map capture did not reproduce after the opening transition. Labels still depend on space at each zoom.

### East Coast Park

- Crossing x = −102 used to remove the Marine Cove shop block. Building shells, roofs and the covered walkway now remain together while fine details load by distance. Repeat views on either side of the boundary kept the building visible.
- The Raintree Cove water had the same stripes as the river. The near-shore colour now blends into the sea. The guided walk, seating, shoreline and eastern limits worked in the original test.
- The park felt empty in guest mode. Adding synthetic residents would change the city directory and social experience. No additional residents or cyclists were introduced in this fix.

### Kampong Gelam

- The game stopped players on open paving at z = −8. Walking and multiplayer bounds now allow the forecourt, with collision against the angled mosque walls and entrance. The repeated walk from Bussorah Street reached z ≈ −15.15. The matching realtime worker must be released with the client.
- The far end of Bussorah Street now carries a walk-limit message. The mosque's side elevation has arched bays visible from Arab Street. Signed storefronts have framed doors, thresholds and handles, checked at the bakery in Haji Lane. The original walk also crossed the Haji Lane passage and tested a bench.

### Joo Chiat

- The entrance tree hid the Koon Seng Park sign. The sign is legible in repeat views from (−19, −23.8) and (−15.7, −25.1). Shared corners in the path mesh remove a triangular grass notch at (−24, −47).
- The Tembeling back lane label used to disappear near the terrace. It now remains visible at (38, 7) and appears on the map. The original guest test covered gate collision, mouse look and sitting in the park.

### Tiong Bahru

- A close wall turned the view 73–80° away from walking direction. The camera now blends toward the player's gaze as it approaches eye level. At the market stall and Eng Hoon wall the measured horizontal directions were due east and west respectively, including the first step away from the stall.
- The Seng Poh Lane plate intersected a building. The first move cleared the building, but the Bak Kut Teh fascia still hid part of the street name. A lower mounting on the pavement now keeps the complete plate visible from (10, −4.4) and (11, −0.5). Both approaches were rechecked at 15:00 and 20:00 SGT on `5dc3454`. Both ends of street signs in the heritage districts are tested against building footprints and kerbs. The market walk, courtyard and bench worked in the original check.

### Tanjong Pagar

- The market route used to announce arrival beside blank doors at (−30.38, 79.19). It now reaches the signed approach at (−14, 103) and faces the bilingual board. The market label, preview and path endpoint were checked.
- At 960 × 600, the long route name covered the district heading and Find control. The tracker now moves below the heading on narrow desktops. Cook Street shows a walk-limit message. The preview now approaches the market from the signed side. Brief occlusion by individual arcade posts during other flyovers remains possible.
- The original tester used Find, opened a resident profile, sat at the BBQ frontage and checked parked-car collision. Moving traffic was disabled in the tested configuration.

## Rendering checks

During the same 25-frame Raffles Place check at 1280 × 720 on medium quality, the sun shadow target was written 75 times before and 25 times after the fix. The two transparency passes now reuse the complete city shadow map. The shadow resolution stayed at 4096 × 4096. Both checks reported zero WebGL errors. This measures redundant work directly. It does not predict an FPS increase.

On an emulated Pixel 7, the portal loop on `d9cddfd` visited all eight districts, returned to Raffles Place and opened Sentosa by map. The travel test tracked the canvases actually drawn by the minimap and kept references to check they were released. Exactly one retained pixels at each stop. The largest was 5,997,600 pixels. Summing one bitmap per district as the previous cache would have retained gives 28,389,859 pixels. At four bytes per pixel that is a reduction from 108.3 MiB to a peak of 22.9 MiB of minimap pixel storage. These estimates exclude driver overhead and other game memory.

The repeatable check is `node scripts/models/travel-check.mjs http://127.0.0.1:3000 /tmp/district-shots --gpu` against a local production build with Chromium installed. The script also verifies character rigs, both Merlion models, a guided map change and uncaught errors.

## Walking performance

Each row covers two separate nine-second walks from spawn at 15:00 SGT on the district-fix build `97ed777`. One browser ran at a time on a shared Linux host with an RTX 3050 Laptop GPU. Other work, including local builds, could contend for CPU and storage. The desktop viewport was 5120 × 2880 with adaptive 3D resolution, initially 1600 × 900. The phone used a Pixel 7 viewport and touch joystick with 4× CPU throttling, 1.6 Mbps download and 150 ms latency. It used the laptop GPU. FPS counts rendered frames in the last five seconds. P95 is the 95th percentile interval between those frames, in milliseconds. Ready time runs from navigation to the intro becoming playable.

| District | 5K FPS | P95 ms | Ready s | Phone FPS | P95 ms | Ready s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raffles Place | 43.5 | 50.0 | 5.4 | 31.3 | 50.0 | 22.5 |
| Marina Bay | 51.9 | 33.4 | 6.5 | 45.5 | 33.4 | 23.9 |
| Sentosa | 0.6 | 1983.2 | 5.4 | 47.3 | 33.4 | 22.4 |
| Tanjong Pagar | 43.5 | 50.0 | 6.7 | 39.4 | 33.4 | 23.6 |
| Kampong Gelam | 4.6 | 483.2 | 4.4 | 49.9 | 33.4 | 18.5 |
| East Coast Park | 36.6 | 50.1 | 5.0 | 59.2 | 16.8 | 20.2 |
| Tiong Bahru | 31.0 | 66.7 | 5.4 | 57.4 | 16.8 | 21.7 |
| Joo Chiat | 36.4 | 66.7 | 4.4 | 55.8 | 33.3 | 19.8 |

All 16 walks recorded movement and no browser or request errors. Two desktop runs stalled severely. Sentosa recorded only three frames in the measurement window and the player moved just 1.25 m over the walk. Kampong Gelam had frame gaps of nearly half a second. On longer 14-second desktop repeats, the last five seconds measured 50.1 FPS in Sentosa, 53.6 in Kampong Gelam and 42.1 in Raffles Place. Across the entire repeat, Sentosa averaged 31.3 FPS and had a 450 ms pause. The cause of the intermittent stalls remains open. These results fall short of sustained 60 FPS.

The repeats used a startup change that requests the font ranges used by painted signs while the 3D bundle loads. A build test checks the text painted in all eight district scenes. Raffles Place on the emulated phone requested 21 sign font files by the time play was available, down from 30. Transfer at that point fell by 16,827 bytes. Ready time was 18.6 s on the repeat and 22.5 s on the first run. A single pair of timings cannot isolate the contribution of the font change.

On a 400 kbps connection with 400 ms latency and the same CPU throttle, the Raffles Place intro took 40.5 s to become playable. The player walked 24.2 m without a reported error and the final five seconds measured 34.6 FPS. Slow cold starts and physical phone performance still need attention.

To repeat a walk with a local production build, set `CHROME_PATH` to a Chromium executable and run `WALK_SECONDS=9 node scripts/perf/play.mjs 'http://127.0.0.1:3000/?district=raffles&time=15:00' 5k`. The same script accepts `phone` and `slow-phone`. For further profiling, record CPU and GPU frame times on an otherwise idle machine through the first minute of each problem route. Compare repeated cold and warm runs and use a physical phone to measure touch response and thermal throttling.

## Verification and release scope

On client build `d9cddfd`, three guided walks at 960 × 600 used the local position hook to start 10–12 metres from the requested destination. Each map selection completed the flyover, walking and arrival stages. The market, Merlion Fountain and Palawan Viewing Towers each showed the correct arrival label within two metres of their target. No route banner overlapped the tested location, landmark, Find, travel or weather controls. Moving the shorter arrival message into the space between corner controls also cleared the Merlion's head.

The production build, 718 tests across 84 files, client and realtime TypeScript checks, city data checks and shop tenant regeneration check passed. Fresh and upgrade migration tests under both grant configurations and a strict schema replay passed at the merge. No migrations changed during the district fixes.

GPT-6.2 Sol found no release blockers in the merge review of Mac camera controls, cross-tab input and resident interactions. A second review covered district collision, camera placement, minimap cleanup and guided routes. It confirmed that the five reviewed targets were reachable from spawn and portal arrival. Both reviews relied on supplied logs for gameplay results. The subsequent changes to sign placement, font loading and the arrival banner received local tests after the district review.

This pass used guest play on localhost. It did not exercise live authentication, voice, multiplayer or production traffic. Publish the client and matching realtime worker together so room validation accepts the expanded Kampong Gelam forecourt. The walks sampled specific paths and views. They cannot establish that every shop, landmark, camera angle or hardware configuration is accurate.
