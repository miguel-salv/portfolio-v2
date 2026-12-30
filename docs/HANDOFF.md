# Current handoff

Updated 2026-12-30. This file holds only current state, open checks and things that are easy to break. When work is finished, remove its entry here instead of adding another one; git keeps the history. The full log up to this date is in [HANDOFF-2026-12-21.md](archive/HANDOFF-2026-12-21.md). Everything in `docs/archive/` is history, not instructions, and much of it describes designs that have been replaced.

## Phone and tablet fixes: 2026-12-30, uncommitted on `dev`

- **Tuner:** a finger on the plot scrolls the page at every width; only the ball itself takes a touch. The mouse can still press anywhere.
- **Kirby screen:** its width follows the window's height, so a sideways phone shows all of it with room beside it to scroll. Swipes on the screen itself still belong to the demo.
- **Inside labels:** through 760 px they sit above and below the matcher, and [matcher-exhibit.js](../src/scripts/matcher-exhibit.js) draws their lines from where the labels are.
- **Resume:** through 760 px [ResumeText.astro](../src/components/ResumeText.astro) replaces the PDF preview, which then never loads. The words are in [resume.ts](../src/data/resume.ts). When the PDF changes, change them too; `tests/resume-text.test.mjs` fails until they match.

**Not checked:** a real finger swipe on a real phone or tablet, and Safari. Left alone: "Bare- / Metal RTOS" and "18- / 349" break badly near 768 px.

## Simpler, more personal site: finished 2026-12-28, uncommitted on `dev`

The owner wanted the site to feel personal and less AI-made, "even if its a bit worse". The workbench opening, the ink effects and the pinned scroll journey are gone. They exist only in git (777502b and earlier) and in `.impeccable/prototypes/` (local).

**Homepage now**

- **Opening:** the owner's name, one line about the work and their photo with the Totoro plush. Clicking the sticker makes it say "Shaw!" ([hornet.js](../src/scripts/hornet.js)), in the site font at a light size and her cloak red; it fades out. Drawn lettering (even-width script, then tapered brush strokes) read as AI-made, and the font in bold was too loud. Only replace it with the owner's own handwriting. The magnet photo is retouched at the owner's request: chips, blotches and crumbs removed, edges tidied, colors muted. Keep the real carved eyes and some marks (a cleaner version looked too perfect), and the dress in front of the head. The poster photo moved to a captioned row below Experience, with a climbing podium and things the owner made (`photos` in index.astro). Other people appear or are named in the podium, poster, signed hood and board photos, so the owner should check they're fine with it. [hero.css](../src/styles/hero.css), [WorkshopHero.astro](../src/components/WorkshopHero.astro). The sticker beside the name ([Hornet.astro](../src/components/Hornet.astro)) is the owner's earlier one from before 1c41666, without its cream edge and with softer shading. `.home-story svg` strokes every icon, so the sticker needs its `stroke: none`.
- **The three big projects:** ordinary sections. From 1101 × 760 px their models share one sticky place on the right and crossfade in 280 ms ([workshop-stage.css](../src/styles/workshop-stage.css)). Nothing holds or moves the scroll.
- **Films** play once when reached, and again on a click ([project-films.js](../src/scripts/project-films.js), `.film-replay`). The header robot ignores replays.
- **Matcher:** its display says hi for 1 s, fades in 0.3 s, then it opens ([matcher-exhibit.js](../src/scripts/matcher-exhibit.js)). The words must be gone first, because the display slides out as it opens. The landscape film's camera backs away about 12% as it opens, which the owner disliked, so `matcherFilmZoom` in [matcher-film.js](../src/scripts/matcher-film.js) cancels it on every frame. The closed still and its lettering use the same `scale(.8834)` in [matcher-exhibit.css](../src/styles/matcher-exhibit.css). A new film needs that number checked; a test compares them.
- **Tune** is the original tuner, shared with the matcher's project page through [MatcherTuner.astro](../src/components/MatcherTuner.astro).
- **Car:** the "Turn off the lights" button plays the slowed lamp scene ([slow-time.js](../src/scripts/slow-time.js), [lamps.css](../src/styles/lamps.css)). Keep the note that each real lamp was a small LED, and the words that say 15.50 µs is the scope's Max reading while the flash on screen is 450 ns apart.
- **About:** no headshot, only the climbing photo. **Contact:** "Say hi to me!"
- **The owner has a job.** The site doesn't say they are looking for one, only that they graduate in May 2027.
- **Cursor:** an arrow that lights up over anything clickable, and a matching bar over text. Tweezers and a four-way arrow for dragging were turned down, so the tuner's ball uses the lit arrow. Files in `public/assets/cursors/`, rules at the end of [workshop-identity.css](../src/styles/workshop-identity.css). Use `var(--cursor-point, pointer)` in new styles. Keep them at 32 px.
- **Type:** Bricolage Grotesque, with IBM Plex Mono for measurements.
- The "How I built this site" page is retired.

**Checked on 2026-12-28 in the built-in Chromium browser, on the built site:** all nine pages for sideways scrolling and broken images at 1440, 820 and 375 px; every page by eye at 1440 × 900 in light; the homepage at 375 × 812; the homepage, keychain and Drive-by-Wire pages in dark; the matcher's greeting, opening and replay timed at 60 fps; the car and robot replays; a pulled wire, a keychain pulse from off, and the height each demo reserves.

**Not checked:** Safari, Chrome and Firefox themselves, a real phone or touch, a screen reader, reduced motion by eye, forced colors, print, and most project pages in dark.

**Lamp renders**

- **Never run Blender on the owner's Mac.** Use [lamps_colab.sh](../reel/lamps_colab.sh) on Google Colab, driven by the `colab` command, and always finish with `colab stop`.
- [render_drive_by_wire_lamps.py](../reel/render_drive_by_wire_lamps.py) `--part lamps` renders three light passes per pose, and [encode_drive_by_wire_lamps.py](../reel/encode_drive_by_wire_lamps.py) turns them into page images. Its `PAGE` color must match the dark background in `lamps.css`. `POSES` in slow-time.js lists the film frames rendered dark, and the page loads only the one nearest the film. Don't add light on the floor further behind the car: the owner saw glowing air.
- The finished car ran on the custom PCB. The 15.5 µs is older: the scope photo is from 2026-11-17 on the lab kit, so keep crediting that number to the bench.

## Project pages: rebuilt in c335a4c, simplified again on 2026-12-28 (uncommitted)

Each page now leads with the outcome, explains the hard part with a working demo, then shows evidence and limits. Scrolling is normal and section text no longer fades in. The first rebuild felt overwhelming to the owner, so the text was cut by about 40% and each page now has at most one main demo, plus the small display on the matcher page and the context-switch steps on the RTOS page. On 2026-12-28 the small labels and "What I'd fix next" sections went too. The owner tried a simpler context-switch diagram and asked for the original back. The rules for these pages are under "Project pages" in [DESIGN.md](../DESIGN.md). Source paths and evidence notes are in `.impeccable/project-pages/audit.md` (local).

- **Where things live:** section ids and titles in `src/data/chapters/`, one file per project. Hero, card and metric text in [projects.ts](../src/data/projects.ts). Each demo has a pure model with its own tests (`tests/*-page.test.mjs`, `tests/drive-by-wire.test.mjs`) and loads only near the screen.
- **Matcher:** the original tuner, shared with the homepage; its surface is a simplified model. The firmware's step rule lives in `src/scripts/demos/matcher-log/rule.js` and is tested against the logged motor moves. The chamber chart is real data from the moment the plasma lit, extracted by `extract-log.py` in the same folder.
- **Drive-by-Wire:** the counts in the text (any one wire, 12 of 15 pairs) are tested against the lab's 64-step fault walk. The demo shows no event log, and a scope photo appears only when the bench had the same fault; the scope photos are the only timing evidence.
- **RTOS:** the demo has the car’s own three threads in their real order, with one control: how long PID takes. Budgets and periods come from the final `main.c`. LCD ranks above UART, so don't call the car rate-monotonic. Never publish kernel source: it is coursework for a course the owner teaches.
- **Robot:** no demo. The checksum is explained in words. The camera demo was removed because it invented detections.
- **Companion:** its firmware file contains a live API key and Wi-Fi credentials. Never publish or quote that file.
- **Keychain:** counts come from the netlist (54 pulses, about 5.5 s). The board shows which wires are live, traced from the KiCad file; the owner likes that and turned down a version without it. The battery life is calculated, not measured. The page says "I calculate"; the owner removed the longer caveat.

**Checked in WebKit (Safari's engine):** overflow at 360, 390, 820, 1280 and 1440 px, all six pages by eye on desktop and phone (dark theme only for the RTOS, Companion and keychain pages on a phone since the trim), the five demos that changed operated by script, reduced motion, and lazy loading on the built site (28 to 34 KB of scripts before a demo is reached). Old and new pages were compared side by side.

**Not checked:** Safari itself, Chrome, Firefox, a real phone or touch, a screen reader, visible focus rings, forced colors, print, and a page with JavaScript fully off.

**Owner to confirm**

- Matcher: whether the logged session was the 95–100 W run, and the "60+ minute" line on the homepage and resume (the log shows 45 minutes lit).
- Drive-by-Wire: the bench photo's sticky note may show a teammate's name.
- RTOS: the source of the "less than 10%" speed error.
- Robot: whether 18 of 20 was detection only, and what the Arduino did after a bad checksum.
- Keychain: the ordered finish (the page says HASL, the board file says ENIG).

**Leftover:** the section-reveal code in `portfolio-core.js` no longer matches anything. It is tied into scroll restoration, so it was left alone. These are unused: `src/assets/matcher-highlight.png`, `matcher-shadow.svg` and `scripts/bake-matcher-highlight.mjs` since the hero changed.

## Open checks

- **iPhone, homepage films.** The matcher and robot `.mov` files may come from the Windows `libx265` alpha encoder. They are transparent in WebKit on the Mac, but not checked on an iPhone. If the background is black, follow section 6 of [WINDOWS-RENDER.md](WINDOWS-RENDER.md).
- **By eye at full frame rate:** photo flights were only measured, mostly in a hidden browser pane.
- **Deployed site:** no check of the live deployment is recorded for the December work.
- **Drive-by-Wire page:** have a first-time visitor try `/project-drive-by-wire.html` without coaching. Can they identify the starting leader, finish both bench tests and find the bench photos?

## Easy to break

**Homepage and navigation**

- The photo flight is the only page transition. `stageTraverseHandoff` must be registered before `installProjectMotion`. On browser back or forward it runs only when the saved `scrollY` is at most `RESTORE_MIN`, so a deeper saved position wins.

**Rendering**

- A new matcher film needs a fresh frame directory, because the script refuses to mix frames from older code. `material_realism.py` and `matcher_leads.py` are part of its signature.
- Matcher leads must be baked meshes. As curve objects they vanished after frame 0 under Cycles persistent data.
- Encode catalogue films with the shadow-matte `geq` filter from [render_catalogue_loops.py](../reel/render_catalogue_loops.py). Without it, shadow haze reaches the frame corners.
- [encode_tools.py](../reel/encode_tools.py) picks the encoder: `hevc_videotoolbox` on the Mac, `libx265` with alpha elsewhere. The latter needs a BtbN ffmpeg build.
- The Drive-by-Wire GLB is not in the repo. It is `~/Downloads/drive-by-wire-cad.glb` (SHA-256 `af1210d8…b070`). `load_assembly()` corrects its misplaced rear lid and wing; the CAD itself still has the offset.
- Added wiring, knobs and connectors are photo estimates, not measured parts. Keep the render labels.

## Owner decisions

DESIGN.md records the visual ones. These are the rest; don't reopen them unless asked.

- **Matcher:** keep the older housing layout and the original cool reflections. The newer assembly and the socketed board were compared and set aside. The housing's empty front holes stay empty, as on the real build.
- **Robot:** the collection arms and pickup motion are deliberately redesigned and stay as they are.
- **Project pages:** one main demo each and short text; don’t add the removed demos and tables back (2026-12-23). Drive-by-Wire, RTOS and keychain text was trimmed again the same day: no part numbers, limits or acronyms the reader doesn’t need. No collaborator credits. The RTOS page keeps "I built" and "I developed" (2026-12-23).
- **Homepage:** keep the bordered Kirby cards and the plain "Say hi to me!" close. No oversized portrait, no drawn cover for the RTOS, no decoration beside the close.

## Source material

Drive-by-Wire lab notes and scope originals: `/Users/miguelsalvacion/Documents/School/4-fall/18449/lab5/`. Review scenes and frames are local in `.impeccable/renders/` (gitignored). Reel work has its own [handoff](../reel/world/HANDOFF.md).
