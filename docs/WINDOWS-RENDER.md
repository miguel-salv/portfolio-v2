# Windows render handoff

Render **and encode** two homepage films on the Windows PC, then commit and push from there. Written 2026-12-16. A Claude session on the Windows PC can follow this file as it is.

| Film | Script | Output in `public/assets/` |
| --- | --- | --- |
| Impedance matcher, 180 frames × 2 variants | `reel/render_matcher_film.py` | `matcher/film/` (films, assembly films, chapter stills, `landscape.json`, `portrait.json`) |
| Collection robot, frames 1–62 | `reel/render_catalogue_loops.py --moment robot` | `stories/moments/catalogue/robot-*` (films, posters, `robot-render.json`) |

The Drive-by-Wire car film is already current; don't re-render it.

**Why it changed:** the encoders used to be Mac-only. `reel/encode_tools.py` now picks the tools per platform. On Windows:
- The Safari `.mov` uses `libx265` with an alpha layer.
- Posters use `cwebp` if installed, else ffmpeg's `libwebp`, else Blender's own WebP writer.
- The impeccable prompt tool is skipped. For WebP it only writes the `.webp.json` sidecar, which the scripts write anyway.

The Mac path is unchanged.

## 1. One-time setup

Run everything in **PowerShell**, from the repo folder.

**Get the code.** Every model fix is on `dev`:
```powershell
git checkout dev
```
```powershell
git pull
```

**Blender.** Use the portable Blender 5.3.1 under `C:\Users\alpac\tools`. Find the exe if you don't know its exact folder:
```powershell
Get-ChildItem C:\Users\alpac\tools -Recurse -Filter blender.exe | Select-Object -First 1 FullName
```
Then set it for this PowerShell window, using the path that command printed:
```powershell
$blender = "C:\Users\alpac\tools\<folder>\blender.exe"
```

**ffmpeg must be a BtbN build.** The winget Gyan build can't write transparent HEVC, and the encode stops with a clear error if it finds that build. Locate the BtbN build:
```powershell
Get-ChildItem C:\Users\alpac -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object FullName
```
Point the scripts at its `ffmpeg.exe`. They find `ffprobe.exe` next to it:
```powershell
$env:FFMPEG = "C:\path\to\ffmpeg-master-latest-win64-gpl\bin\ffmpeg.exe"
```
If there's no BtbN build, download `ffmpeg-master-latest-win64-gpl.zip` from github.com/BtbN/FFmpeg-Builds/releases, unzip it under `C:\Users\alpac\tools`, and use its `bin\ffmpeg.exe`.

**Check that ffmpeg keeps transparency.** This must finish with no error:
```powershell
& $env:FFMPEG -hide_banner -loglevel error -f lavfi -i "color=c=black@0.5:s=64x64:d=0.1,format=yuva420p" -frames:v 1 -c:v libx265 -pix_fmt yuva420p -f null -
```
If it prints `Loaded libx265 does not support alpha layer encoding`, it's the wrong build.

`$blender` and `$env:FFMPEG` last only for this PowerShell window. Set them again if you open a new one.

## 2. Matcher film

Move the old frames aside first. The script refuses to mix frames from older code:
```powershell
if (Test-Path .impeccable\renders\matcher-film) { Rename-Item .impeccable\renders\matcher-film "matcher-film-old-$(Get-Date -Format yyyyMMdd-HHmm)" }
```

Render both variants. Near the start, each run should print `Cycles GPU backend: OPTIX` (or `CUDA`). If it doesn't, it's on the CPU: stop it and fix the GPU first.
```powershell
& $blender -b --python reel\render_matcher_film.py -- --variant landscape
```
```powershell
& $blender -b --python reel\render_matcher_film.py -- --variant portrait
```

Encode both variants through Blender's bundled Python, so no separate Python install is needed. This rewrites the films, the assembly films, the chapter stills and both JSON files:
```powershell
& $blender -b --python reel\render_matcher_film.py -- --encode-only
```

## 3. Robot film

This renders, then encodes, in one run. Check for the same GPU line. It ends with `FINISHED robot`.
```powershell
& $blender -b --python reel\render_catalogue_loops.py -- --moment robot
```

If it stops partway, rerun with `--start-frame N` added. Frames already rendered are kept.

## 4. Check the output

**List what changed.** Expect changes only in `public/assets/matcher/film/` and `public/assets/stories/moments/catalogue/robot-*`:
```powershell
git status --short
```

**Check that each `.mov` kept its transparency.** Each command should print a number below 255. If it prints 255, or an error that the stream has no alpha, the transparency was lost:
```powershell
& $env:FFMPEG -hide_banner -v error -i public\assets\stories\moments\catalogue\robot-landscape.mov -frames:v 1 -vf "alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YMIN" -f null - 2>&1 | Select-String YMIN
```
```powershell
& $env:FFMPEG -hide_banner -v error -i public\assets\matcher\film\matcher-landscape.mov -frames:v 1 -vf "alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YMIN" -f null - 2>&1 | Select-String YMIN
```

**Run the site checks** if Node 22.22+ is installed (`node -v`):
```powershell
npm ci
```
```powershell
npm run check
```
```powershell
npm test
```
```powershell
npm run build
```
```powershell
npm run verify
```
If Node isn't installed, run these on the Mac after pulling.

## 5. Commit and push

Commit only the `public/assets` changes:
```powershell
git add public/assets/matcher/film public/assets/stories/moments/catalogue
```
```powershell
git commit -m "Re-render matcher and robot films"
```
```powershell
git push
```

## 6. Check in Safari and on an iPhone (required)

Nobody has confirmed yet that Safari plays a `libx265` alpha `.mov` with a transparent background. On the Mac, pull, run `npm run preview`, and open the homepage in Safari. Then open the deployed page on an iPhone. Check the matcher film (both opening and inside) and the robot film.

- **Transparent:** done. Update `docs/HANDOFF.md` to record that the Windows encode works in Safari.
- **Black or solid background:** copy these three folders from the Windows PC into the same paths on the Mac:
  - `.impeccable\renders\matcher-film\landscape`
  - `.impeccable\renders\matcher-film\portrait`
  - `.impeccable\renders\catalogue-motion\robot`

  The matcher folders include `frames.json` and `signature.txt`, which encoding needs. Then re-encode there with Apple's encoder and commit the result:
  ```bash
  python3 reel/render_matcher_film.py --encode-only
  ```
  ```bash
  python3 reel/render_catalogue_loops.py --moment robot --encode-only
  ```

## Troubleshooting

- **`cannot encode HEVC with alpha`:** `$env:FFMPEG` isn't set, or points at the Gyan build. Redo the ffmpeg setup in section 1.
- **`Render inputs changed; use a fresh frame directory`:** the matcher frame folder came from older code. Rename it as in section 2 and render again.
- **`expected 90 frames, found N`** (robot): the render stopped early. Rerun step 3 with `--start-frame N`.
- **`Refusing to publish an incomplete inspection film`:** a matcher variant is missing frames. Rerun that variant's render.
- **Slow renders with no GPU line:** update the NVIDIA driver, or check Blender's Preferences → System → Cycles render devices.
