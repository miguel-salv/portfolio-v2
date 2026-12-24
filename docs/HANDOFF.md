# Current handoff

Updated 2026-12-24. This file holds only current state, open checks and things that are easy to break. When work is finished, remove its entry here instead of adding another one; git keeps the history. The full log up to this date is in [HANDOFF-2026-12-21.md](archive/HANDOFF-2026-12-21.md). Everything in `docs/archive/` is history, not instructions, and much of it describes designs that have been replaced.

## Homepage redesign: committed in c335a4c, later refinements and the car button uncommitted

The idea is agreement: the matcher's two inks come into register, the car's two lamps flash 15.5 µs apart, and "Say hi." clicks into place. Everything else stays quiet. On 2026-12-22 the owner asked for the page to be finished without further questions.

**Ink**

- [ink-press.js](../src/scripts/ink-press.js) is the shader: blue and copper plates that multiply back to the exact render (dark mode adds them as light). Its alpha must cover the brightest channel, or adding the page overflows and shows green.
- [ink-register.js](../src/scripts/ink-register.js) is the movement: a soft start, a quick middle and a tiny overshoot, both plates overlapping. Moving them one after the other looked jerky, and a plain spring lurched at the start. [hero-ink.js](../src/scripts/hero-ink.js), [tune-ink.js](../src/scripts/tune-ink.js) and [say-hi.js](../src/scripts/say-hi.js) use it or the press.
- Hovering never parts the hero's plates; the owner disliked it. Dragging does, and a theme change slips them once. The opening starts the plates at `START` (.3 of full travel) and holds them for `HOLD` (120 ms). At .6 the light theme's first frame was a striped shape with no readable machine, and at full travel they looked like two machines. If WebGL2 is missing or loading takes 1.8 s, the plain render shows. If the page scrolls before the plates meet, they close fast and follow the carried machine: on desktop the canvas sits on `<body>`, because inside the hero its bottom was cut off, and it leaves without a fade, which used to show as a ghost.
- In Tune, `platesAt()` maps each capacitor's distance from 72° / 108° to one plate. The matcher controller still drives everything.
- The ball on Tune's plot is dragged by where it is drawn (`nearestDeg` in [field3d.js](../src/scripts/demos/impedance-matcher/field3d.js)). Casting a ray at the sheet froze it past the edge and made it impossible to pick up there. On a phone only the ball itself takes a touch; the rest of the plot scrolls the page.

**Car**

- The lamp scene is a button now (`data-lamp-play`); the owner prefers it to the scroll version. [slow-time.js](../src/scripts/slow-time.js) plays it on a clock (`slowTime(ms)`), and [lamps.css](../src/styles/lamps.css) turns the page near-black through `data-lights="out"` on `<html>`. Scrolling is never held.
- On the pinned layout the stage shares the film's box and keeps the chapter rail. Everywhere else it is a fixed full-screen stage under the header.
- The car keeps its camera angle when the light goes out; the owner found any change of view jarring. `POSES` in slow-time.js lists the film frames rendered dark, the same list as in the render script, and the page loads only the one nearest the film. From the front the rear lamp itself is hidden and its light shows behind the car. Off the pinned layout the car still moves to the middle of the screen, behind a fully black moment.
- Keep the on-screen note that each real lamp was a small LED; the modeled headlights are an interpretation.
- Reduced motion and no JavaScript hide the button and show a still, the words and the reading in the page.
- The scroll version is kept in `.impeccable/prototypes/2026-12-23-car-scroll/` (local). `drive-by-wire-lamps-studio.webp` and its line in the encoder are only used by it.
- `data-spans` on the journey track sets each chapter's share of the scroll.
- [render_drive_by_wire_lamps.py](../reel/render_drive_by_wire_lamps.py) `--part lamps` renders three light passes per pose, and [encode_drive_by_wire_lamps.py](../reel/encode_drive_by_wire_lamps.py) turns them into page images. Its `PAGE` color must match the dark background in `lamps.css`.
- **Never run Blender on the owner's Mac.** A full-quality render overloaded it on 2026-12-23. Use [lamps_colab.sh](../reel/lamps_colab.sh) on Google Colab with a T4 GPU, driven from the terminal by Google's Colab CLI (`colab`, installed and signed in on the owner's Mac). Its first lines list the commands. Always finish with `colab stop`.
- The scope picture is cropped to its screen in CSS. The flash on screen is 450 ns apart with the rear first, and 15.50 µs is its Max reading, so keep the words that say this.

**Lower sections**

- No lower section has an opening. The Kirby split was removed on 2026-12-24 because the owner found the split itself cheap; ideas that move the portrait or keychain across the page were turned down too. Don't add a replacement unless asked.
- `#contact` is the homepage `<footer>`.
- The journey's "More projects" link goes to the RTOS entry (`#project-vehicle`), so it no longer skips that project. The Kirbys follow it.

**Checked in WebKit (Safari's engine) at 60 fps:** both themes at 1440 × 900 and 390 × 844; light at 820 × 1180 and 1280 × 600; reduced motion; header links, deep links, Back and reload. Films are transparent in both themes. Old and new pages were compared end to end.

**Checked in the built-in Chromium browser only:** the same-angle lamp pictures and the clock's new place, at 1440 × 900, 1280 × 600, 1101 × 760, 844 × 390, 820 × 1180, 390 × 844 and 360 × 640. They were made after the WebKit pass, so WebKit and reduced motion need another look.

**Not checked:** Safari itself on Mac or iPhone, Firefox, a real phone or touch, forced colors, print, and Chrome at full speed (the built-in browser pane was hidden and ran at about 12 fps).

The owner found the climbing holds too big for what they are; keep them a small aside, beside "Say hi." on a phone.

Prototypes, clips and the turned-down directions are local in `.impeccable/prototypes/2026-12-22/`.

## Project pages: all six rebuilt and trimmed, committed in c335a4c, waiting for the owner's look

Each page now leads with the outcome, explains the hard part with a working demo, then shows evidence and limits. Scrolling is normal and section text no longer fades in. The first rebuild felt overwhelming to the owner, so the text was cut by about 40% and each page now has one main demo, plus the small display on the matcher page and the context-switch steps on the RTOS page. The rules for these pages are under "Project pages" in [DESIGN.md](../DESIGN.md). Source paths and evidence notes are in `.impeccable/project-pages/audit.md` (local).

- **Where things live:** section ids and titles in `src/data/chapters/`, one file per project. Hero, card and metric text in [projects.ts](../src/data/projects.ts). Each demo has a pure model with its own tests (`tests/*-page.test.mjs`, `tests/drive-by-wire.test.mjs`) and loads only near the screen.
- **Matcher:** the tuning demo shows the map from the start and follows the public firmware's step rule, and that rule is tested against the logged motor moves. The chamber chart is real data from the moment the plasma lit, extracted by `src/scripts/demos/matcher-log/extract-log.py`. The tuning demo's plasma surface is a simplified model. Its dot can be dragged: a mouse works anywhere on the map, a finger only on the dot so the page still scrolls.
- **Drive-by-Wire:** the counts in the text (any one wire, 12 of 15 pairs) are tested against the lab's 64-step fault walk. The demo shows no event log, and a scope photo appears only when the bench had the same fault; the scope photos are the only timing evidence.
- **RTOS:** the demo has the car’s own three threads in their real order, with one control: how long PID takes. Budgets and periods come from the final `main.c`. LCD ranks above UART, so don't call the car rate-monotonic. Never publish kernel source: it is coursework for a course the owner teaches.
- **Robot:** the demo shows what the robot does first and the message bits below it, including an error the checksum misses. The camera demo was removed because it invented detections.
- **Companion:** its firmware file contains a live API key and Wi-Fi credentials. Never publish or quote that file.
- **Keychain:** counts come from the netlist (54 pulses, about 5.5 s). The battery life is calculated, not measured, and the page says so.

**Checked in WebKit (Safari's engine):** overflow at 360, 390, 820, 1280 and 1440 px, all six pages by eye on desktop and phone (dark theme only for the RTOS, Companion and keychain pages on a phone since the trim), the five demos that changed operated by script, reduced motion, and lazy loading on the built site (28 to 34 KB of scripts before a demo is reached). Old and new pages were compared side by side.

**Not checked:** Safari itself, Chrome, Firefox, a real phone or touch, a screen reader, visible focus rings, forced colors, print, and a page with JavaScript fully off.

**Owner to confirm**

- Matcher: whether the logged session was the 95–100 W run, and the "60+ minute" line on the homepage and resume (the log shows 45 minutes lit).
- Drive-by-Wire: whether the custom board is still unpowered. The bench photo's sticky note may show a teammate's name.
- RTOS: the source of the "less than 10%" speed error.
- Robot: whether 18 of 20 was detection only, and what the Arduino did after a bad checksum.
- Keychain: the ordered finish (the page says HASL, the board file says ENIG).

**Leftover:** the section-reveal code in `portfolio-core.js` no longer matches anything. It is tied into scroll restoration, so it was left alone. `src/assets/keychain-back.jpg` is unused.

## Open checks

- **iPhone, homepage films.** The matcher and robot `.mov` files may come from the Windows `libx265` alpha encoder. They are transparent in WebKit on the Mac, but not checked on an iPhone. If the background is black, follow section 6 of [WINDOWS-RENDER.md](WINDOWS-RENDER.md).
- **By eye at full frame rate:** photo flights, chapter-cut text and scroll pacing were only measured, mostly in a hidden browser pane.
- **Deployed site:** no check of the live deployment is recorded for the December work.
- **Drive-by-Wire page:** have a first-time visitor try `/project-drive-by-wire.html` without coaching. Can they identify the starting leader, finish both bench tests and find the bench photos? The custom PCB's powered test and physical fit are also unverified.

## Easy to break

**Homepage and navigation**

- The photo flight is the only page transition. `stageTraverseHandoff` must be registered before `installProjectMotion`. On browser back or forward it runs only when the saved `scrollY` is at most `RESTORE_MIN`, so a deeper saved position wins.
- The journey pacer ([journey-transition.js](../src/scripts/journey-transition.js)) may hold an unfinished chapter for one beat (`maxHold`, 450 ms), forward only. Upward scrolling is never paced, and films aren't guaranteed to reach their last frame. Each chapter holds once per page load, and none hold after the page has been below the stage; re-holding froze the page at the robot/RTOS edge. A correction may never move the page backward, and never pulls it back over the stage's end, where the next section is already moving. Wheel events that can't be cancelled are left to the browser, or the gesture is applied twice. If the reader turns back down while the robot is partway out, it finishes sliding as the stage leaves; resetting the transition there snapped it across in view.
- The journey's glide moves the page every frame, and each move ends a scroll. `scrollend` is stopped until it arrives, because Safari blocks history (and the next link) after 100 saves in ten seconds.
- Run `node scripts/bake-matcher-highlight.mjs` after changing the matcher assembly or landscape camera.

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
- **Homepage:** keep the bordered Kirby cards and the "Say hi." close.

## Source material

Drive-by-Wire lab notes and scope originals: `/Users/miguelsalvacion/Documents/School/4-fall/18449/lab5/`. Review scenes and frames are local in `.impeccable/renders/` (gitignored). Reel work has its own [handoff](../reel/world/HANDOFF.md).
