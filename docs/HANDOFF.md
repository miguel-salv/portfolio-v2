# Current handoff

Updated 2026-12-21. This file holds only current state, open checks and things that are easy to break. When work is finished, remove its entry here instead of adding another one; git keeps the history. The full log up to this date is in [HANDOFF-2026-12-21.md](archive/HANDOFF-2026-12-21.md). Everything in `docs/archive/` is history, not instructions, and much of it describes designs that have been replaced.

## In progress: section openings

Uncommitted in the working tree on `main`. Each lower homepage section opens with an object from it or its neighbor:

- **RTOS to Two Kirbys:** a gold star opens as a star-shaped iris, then the title's own star lands.
- **Two Kirbys to About:** the two cards slide apart to reveal the portrait at about card size. It slides into place and draws a large "I'm Miguel." out from behind it. As the name shrinks to its heading, it uncovers the bio and links one whole line at a time.
- **About to Experience:** the grounds blend and each employer badge rolls in from the window's left edge while its rule draws. The job text is always visible. About fills the window to cover the Kirbys, so the script pulls Experience up over any space its content leaves empty.
- **Experience to Say hi:** the yellow page rises over Experience as a climbing wall, and its four holds turn tight on their bolts. On these screens the holds spread across the wall but stay narrower than the heading, so it leads; elsewhere they keep their small corner size. They are Blender renders from [render_climbing_holds.py](../reel/render_climbing_holds.py), and CSS casts their shadow so it does not swing with the turn. This replaced a paper plane that looked like stock art.

[section-seams.js](../src/scripts/section-seams.js) owns layout, scroll and focus. [seam-geometry.js](../src/scripts/seam-geometry.js) holds the pure shapes and timing. [section-seams.css](../src/styles/section-seams.css) sets each opening's length (`--seam-star`, `--seam-portrait`, `--seam-wall`).

- Section ids stay on the static scroll tracks, with the pinned stage inside. Never move an id onto a sticky element. A negative `scroll-margin-top` makes a link land after its opening.
- `#contact` is now the homepage `<footer>`. `hashScrollY` in [portfolio-core.js](../src/scripts/portfolio-core.js) resolves targets inside a pinned stage. [header-selection.js](../src/scripts/header-selection.js) gives the marker to the later of two overlapping sections once it is mostly open (`OPENED`).
- Openings run at 901 × 640 or larger with motion allowed and no forced colors. Otherwise the wrappers are ordinary blocks.

Checked in headless Chromium in both themes at desktop sizes, plus header links, deep links, reload mid-opening, project and back, and Tab focus both ways. Wheel scrolling at 2x held a 16.7 ms median but dropped three single frames per run, where the previous version dropped none.

## Open checks

- **Safari and iPhone, homepage films.** The matcher and robot films were re-rendered and installed on 2026-12-17 (`ec92cfb`). Their `.mov` files were expected to come from the Windows `libx265` alpha encoder, and no check of that in Safari is recorded. If the background is black, follow section 6 of [WINDOWS-RENDER.md](WINDOWS-RENDER.md). The Drive-by-Wire film was encoded on the Mac.
- **Section openings:** Safari, Firefox, touch tablets and print.
- **By eye at full frame rate:** photo flights, chapter-cut text and scroll pacing were only measured, mostly in a hidden browser pane.
- **Deployed site:** no check of the live deployment is recorded for the December work.
- **Drive-by-Wire page:** have a first-time visitor try `/project-drive-by-wire.html` without coaching. Can they identify the starting leader, finish both fault sequences and find the bench photos? The custom PCB's powered test and physical fit are also unverified.

## Easy to break

**Homepage and navigation**

- The photo flight is the only page transition. `stageTraverseHandoff` must be registered before `installProjectMotion`. On browser back or forward it runs only when the saved `scrollY` is at most `RESTORE_MIN`, so a deeper saved position wins.
- The journey pacer ([journey-transition.js](../src/scripts/journey-transition.js)) may hold an unfinished chapter for one beat (`maxHold`, 450 ms), forward only. Upward scrolling is never paced, and films aren't guaranteed to reach their last frame.
- Lower-section rises in [bench-craft.js](../src/scripts/bench-craft.js) are timed from `offsetTop`, because it ignores translate.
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
- **Homepage:** keep the bordered Kirby cards and the "Say hi." close.

## Source material

Drive-by-Wire lab notes and scope originals: `/Users/miguelsalvacion/Documents/School/4-fall/18449/lab5/`. Review scenes and frames are local in `.impeccable/renders/` (gitignored). Reel work has its own [handoff](../reel/world/HANDOFF.md).
