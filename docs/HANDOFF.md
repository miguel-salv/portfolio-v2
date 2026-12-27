# Current handoff

Updated 2026-12-26. This file holds only current state, open checks and things that are easy to break. When work is finished, remove its entry here instead of adding another one; git keeps the history. The full log up to this date is in [HANDOFF-2026-12-21.md](archive/HANDOFF-2026-12-21.md). Everything in `docs/archive/` is history, not instructions, and much of it describes designs that have been replaced.

## Hero redesign: approved 2026-12-26, committed in bcb0676

Asked for on 2026-12-25: replace only the homepage hero. The matcher sits on a workbench with its cable feeding a glowing plasma chamber, and "My machine keeps this lit." is carved into the bench's front edge. Scrolling lifts the matcher, the cable pops out, the plasma dies and the matcher travels to its section. Scrolling back plugs it in and strikes the plasma again. [DESIGN.md](../DESIGN.md) (local, gitignored) describes it under "The opening" and lists it as an exception to two fixed rules: no visible render label, and the matcher crossing the headline. Next: the owner commits it and looks at it in Safari, Chrome and on a phone.

**Where things live**

- [hero.css](../src/styles/hero.css): two pictures, each larger than any window, chosen by the window's shape and not by device. `--u` is the size of one picture unit. Without scripts, WebGL or images, the page still shows a complete still or plain text.
- [hero-path.js](../src/scripts/hero-path.js): the matcher's path, in picture units scrolled. The shadow renders follow the same numbers (`night/` below), so a change to `up` or `rest` needs new renders. `crossing` is the arc past the headline and is free to change.
- [hero-lift.js](../src/scripts/hero-lift.js) runs everything, [hero-bench.js](../src/scripts/hero-bench.js) draws the bench in WebGL, and [hero-face.js](../src/scripts/hero-face.js) redraws the display's face from the render's own pixels.
- The bench's rounded lower edge and its shadow on the page are CSS in `hero.css`, not part of the renders. The edge fades in after 3px of scrolling, so the opening view stays as approved. The owner chose it over a thick table lip, which crowded the headline.
- `public/assets/hero/` is 2.6 MB. A desktop loads about 1.9 MB, a phone about 130 KB. The four big pictures (`wide`, `tall`, `lit`, `out`) are AVIF, saved from the full-size renders because WebP smeared the wood grain; the WebP files are the backup for browsers without AVIF. If a render changes, save both: `avifenc -q 78 -s 5 -d 8 -y 444`. `mixk.sh` still brightens the bench's front in the resting shadow; the site's version is flat (127) from row 469 down.
- **One dark hero for both themes (2026-12-26, owner's choice):** the headline can only light up in a dark room, so the light theme uses the same scene and only the page below follows the theme. The light pictures and the code that faded between themes are gone. The last version with both, the new chamber's light pictures included, is in `.impeccable/prototypes/2026-12-26-two-heroes/` (local). At the top of the page the theme button changes little besides its icon; the owner accepted that.
- **New chamber (2026-12-26):** closer to the owner's real one (gauge, gas line, cover, magnetron with the glow under it), now in `public/assets/hero/`. The render left the gauge wire and gas line hanging in mid-air behind the chamber, and Colab had no free card for hours, so `extend-lines.mjs` in `.impeccable/prototypes/2026-12-26-big-render/` (local) carries them down to the bench in the finished pictures (`out/` to `out2/`). The scene script `hero/lab.py` has the same fix for any later render. Then `mix.sh dark` writes `page/dark/`, which is copied over `public/assets/hero/dark/`. `turn-*` and `cold-*` didn't change.
- **Shadow pictures reach the picture's right edge (2026-12-26):** cropped any shorter, the shadow is still about 10% dark where it stops and leaves a vertical line on the wood. The crop in `mix.sh` (`.impeccable/prototypes/2026-12-26-big-render/`, local) and `S` in hero-bench.js must match.
- **Plasma dip:** about 5 s after the page opens and then every 45 to 75 s, at the top of the page only, the glow shrinks toward the magnetron and the matcher tunes it back in under two seconds. Its smile ripples like a wave and the light follows how much (`detune` in hero-path.js, `tuning` in hero-face.js), then it looks proud for a moment. Keep it a face: the owner turned down a shocked look (unclear) and a drawn gauge (lazy next to the other faces). It needs the lift's layout, so phones and reduced motion don't have it.
- **Link preview (2026-12-26):** `public/assets/social-card.jpg` (1200 × 630) is cropped from `wide.webp` and `turn-00.webp`, so remake it if the opening picture changes: `node .impeccable/prototypes/2026-12-26-social-card/card.mjs` (local) from the repo root.
- Render scripts, full-size renders, earlier versions and clips are only on the owner's Mac, in `.impeccable/prototypes/2026-12-25-hero/` (gitignored). `night/night.sh` renders on Colab, and `k-live/render/mixk.sh` turns the results into page images. `stills/final-scroll-light.mp4` and `final-scroll-dark.mp4` show the built version.

**Easy to break**

- The lift runs only in the pinned layout (from 1101 × 760 px, unless the window is tall enough for the tall picture). Phones and tablets stay lit and simply scroll. On phones the matcher section starts 48px below the bench (`workshop-stage.css`), because the matcher opens upward and nearly touched it. A version where the next section slid over the hero was tried and dropped: it covered the headline first.
- The hero takes over from `project-journey.js` only at the top or past the hero. Its canvas sits inside the hero at rest, or the display button's focus ring is hidden, and on `<body>` once the page moves.
- **The header has two sets of colors on the homepage in the light theme:** light words while it lies on the picture, the page's own once it is solid or its menu is open. `hero.css` sets that by overriding the color tokens, so new header parts should use tokens.
- The arc must stay gentle. A faster drop past the headline covered fewer words, but the owner found it jarring. It now peaks at 1.25 times the scroll speed and covers the words for about 300 px. [hero-path.test.mjs](../tests/hero-path.test.mjs) guards against jumps.
- The light is one small main lamp at the front left. With light from above and behind, the owner saw air under the matcher. Judge that on full frames.
- The real `h1` lies under the picture at the same size and place; it shows if the picture fails.

**Don't add back:** a coated slide or a power cable on the bench, the machine coming apart on hover, or labels on the scene.

**What is real:** the matcher is the project's CAD. The chamber is modeled from the Hacker Fab's public [parts list](https://docs.hackerfab.org/home/fab-toolkit/rf-sputtering/bom) and photos, not measured. The picture's text description calls it a render; nothing visible says so.

**Checked after the change to one hero:** WebKit, light and dark at 1440 × 900 (lift, unplugging, handoff, scrolling back, quick theme presses), light at 390 × 740 with the menu open and at 1100 × 760; text and header contrast 4.8 or better at five sizes. **Before it, in WebKit on the built site:** both themes at 1440 × 900 and 390 × 664, down and up, theme change at rest and mid-lift, the theme button pressed 2 to 20 times in quick and random rhythms (also with delayed pictures), Tune and Inside before scrolling up, resume and back, a deep link, scripts off, failed pictures, 60 fps (27 ms worst frame). Text contrast is 5.7 or better at 18 window sizes. The page was resized to 833 windows. Reduced motion, forced colors and print were imitated by rewriting the media queries, not set in the system. **In the built-in Chromium:** dark theme at 1440 × 900 and phone size, keyboard focus, the wink, and quick theme presses at 1440 × 900.

**Not checked:** Safari, Chrome and Firefox themselves, real phones or touch, Save-Data, a screen reader, a slow connection.

**Known limits:** nearly square windows under about 600 px wide push the headline partly below the screen, and there the intro can overlap the chamber. Windows under about 550 px tall and very wide put the matcher's top under the header.

## Homepage redesign: committed in c335a4c, later refinements and the car button uncommitted

The idea is agreement: the matcher's two inks come into register, the car's two lamps flash 15.5 µs apart, and "Say hi." clicks into place. Everything else stays quiet. On 2026-12-22 the owner asked for the page to be finished without further questions.

**Ink**

- [ink-press.js](../src/scripts/ink-press.js) is the shader: blue and copper plates that multiply back to the exact render (dark mode adds them as light). Its alpha must cover the brightest channel, or adding the page overflows and shows green.
- [ink-register.js](../src/scripts/ink-register.js) is the movement: a soft start, a quick middle and a tiny overshoot, both plates overlapping. Moving them one after the other looked jerky, and a plain spring lurched at the start. [tune-ink.js](../src/scripts/tune-ink.js) and [say-hi.js](../src/scripts/say-hi.js) use it or the press.
- The hero no longer uses the ink (2026-12-26).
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
- **Paired lamps (2026-12-26):** two small lamps per end, like the board's four corner LEDs, with the front pair on the black body clear of the grille. The film, poster and all 45 dark pictures on the site have them, off in the film. The full-size renders are in `.impeccable/prototypes/2026-12-26-big-render/out/car/` (local); `python reel/encode_drive_by_wire_lamps.py <that folder> <that folder>/film`, run with Blender's own Python for numpy, writes the site's files in about a minute and a half. The scene's text says "lamps" for the car and "lamp" for the measurement, which used one front and one rear. Don't add light on the floor further behind the car: the owner saw glowing air. The finished car ran on the custom PCB with everything working (owner, 2026-12-26), where links were cut by pulling shunts. The 15.5 µs is older: the scope photo is from 2026-11-17 on the lab kit, and the board's chips were still on the 2026-12-01 pickup list. Keep crediting that number to the bench. The project page's main picture, its homepage thumbnail and its link preview are now the owner's photo of the finished car (`src/assets/drive-by-wire-cover.jpg`); a photo of the board with the body off (`drive-by-wire-board.jpg`) closes the board section. The homepage film is still a CAD render and says so.
- The scope picture is cropped to its screen in CSS. The flash on screen is 450 ns apart with the rear first, and 15.50 µs is its Max reading, so keep the words that say this.

**Lower sections**

- No lower section has an opening. The Kirby split was removed on 2026-12-24 because the owner found the split itself cheap; ideas that move the portrait or keychain across the page were turned down too. Don't add a replacement unless asked.
- `#contact` is the homepage `<footer>`.
- The journey's "More projects" link goes to the RTOS entry (`#project-vehicle`), so it no longer skips that project. The Kirbys follow it.

**Checked in WebKit (Safari's engine) at 60 fps:** both themes at 1440 × 900 and 390 × 844; light at 820 × 1180 and 1280 × 600; reduced motion; header links, deep links, Back and reload. Films are transparent in both themes. Old and new pages were compared end to end.

**Checked in the built-in Chromium browser only:** the same-angle lamp pictures and the clock's new place, at 1440 × 900, 1280 × 600, 1101 × 760, 844 × 390, 820 × 1180, 390 × 844 and 360 × 640. They were made after the WebKit pass, so WebKit and reduced motion need another look.

**Not checked:** Safari itself on Mac or iPhone, Firefox, a real phone or touch, forced colors, print, and Chrome at full speed (the built-in browser pane was hidden and ran at about 12 fps).

"Say hi." is plain on purpose, and only as tall as its words. The climbing holds beside it and the Hornet sticker on the portrait were removed on 2026-12-26: the owner found the holds random and the sticker weird, even after both were reworked. Don't add decoration to either place. `reel/render_climbing_holds.py` is left over from the holds.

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
- Drive-by-Wire: the bench photo's sticky note may show a teammate's name.
- RTOS: the source of the "less than 10%" speed error.
- Robot: whether 18 of 20 was detection only, and what the Arduino did after a bad checksum.
- Keychain: the ordered finish (the page says HASL, the board file says ENIG).

**Leftover:** the section-reveal code in `portfolio-core.js` no longer matches anything. It is tied into scroll restoration, so it was left alone. `src/assets/keychain-back.jpg` is unused, and so are `src/assets/matcher-highlight.png`, `matcher-shadow.svg` and `scripts/bake-matcher-highlight.mjs` since the hero changed.

## Open checks

- **iPhone, homepage films.** The matcher and robot `.mov` files may come from the Windows `libx265` alpha encoder. They are transparent in WebKit on the Mac, but not checked on an iPhone. If the background is black, follow section 6 of [WINDOWS-RENDER.md](WINDOWS-RENDER.md).
- **By eye at full frame rate:** photo flights, chapter-cut text and scroll pacing were only measured, mostly in a hidden browser pane.
- **Deployed site:** no check of the live deployment is recorded for the December work.
- **Drive-by-Wire page:** have a first-time visitor try `/project-drive-by-wire.html` without coaching. Can they identify the starting leader, finish both bench tests and find the bench photos?

## Easy to break

**Homepage and navigation**

- The photo flight is the only page transition. `stageTraverseHandoff` must be registered before `installProjectMotion`. On browser back or forward it runs only when the saved `scrollY` is at most `RESTORE_MIN`, so a deeper saved position wins.
- The journey pacer ([journey-transition.js](../src/scripts/journey-transition.js)) may hold an unfinished chapter for one beat (`maxHold`, 450 ms), forward only. Upward scrolling is never paced, and films aren't guaranteed to reach their last frame. Each chapter holds once per page load, and none hold after the page has been below the stage; re-holding froze the page at the robot/RTOS edge. A correction may never move the page backward, and never pulls it back over the stage's end, where the next section is already moving. Wheel events that can't be cancelled are left to the browser, or the gesture is applied twice. If the reader turns back down while the robot is partway out, it finishes sliding as the stage leaves; resetting the transition there snapped it across in view.
- The journey's glide moves the page every frame, and each move ends a scroll. `scrollend` is stopped until it arrives, because Safari blocks history (and the next link) after 100 saves in ten seconds.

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
