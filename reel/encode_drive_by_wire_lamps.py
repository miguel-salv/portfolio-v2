"""Turn the lamp passes into page layers, and join the swing onto the film.

Run with a Python that has numpy (Blender's own works):
  python encode_drive_by_wire_lamps.py <renders-dir> [<film-frames-dir>]

The passes stay separate and the page adds them with a screen blend, so each
lamp can come on by itself. Their edges fade out before the picture ends.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import encode_tools  # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "public/assets/stories/moments/catalogue"
W, H = 2304, 1620
PAGE = (12, 12, 12)


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32) / 255


def blur(image, radius):
    """Three box passes, close to a gaussian."""
    for axis in (0, 1):
        for _ in range(3):
            pad = [(radius + 1, radius) if a == axis else (0, 0) for a in range(3)]
            total = np.cumsum(np.pad(image, pad), axis=axis)
            size = image.shape[axis]
            upper = np.take(total, np.arange(2 * radius + 1, 2 * radius + 1 + size), axis=axis)
            image = (upper - np.take(total, np.arange(size), axis=axis)) / (2 * radius + 1)
    return image


def light(path, glow):
    image = load(path)
    if glow:
        hot = np.clip(image - .82, 0, 1) * np.array([1, .52, .16], np.float32) * 5
        image = 1 - (1 - image) * (1 - np.clip(blur(hot, 9) * .8 + blur(hot, 40) * 2.2 + blur(hot, 120) * 4, 0, 1))
    x, y = np.linspace(0, 1, W)[None, :, None], np.linspace(0, 1, H)[:, None, None]
    ramp = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    image = image * ramp(np.minimum(x, 1 - x) / .16) * ramp(y / .1) * ramp((1 - y) / .22)
    if not glow:
        # The base layer fades into the page's own dark, set in lamps.css.
        image = 1 - (1 - image) * (1 - np.array(PAGE, np.float32) / 255)
    lit = image.max(axis=2, keepdims=True) > (12.6 / 255 if not glow else .6 / 255)
    noise = np.random.default_rng(4).random((H, W, 1), np.float32) - .5
    return (np.clip(image + noise * lit * 1.6 / 255, 0, 1) * 255 + .5).astype(np.uint8)


def main(renders, film):
    with tempfile.TemporaryDirectory() as scratch:
        for source in sorted((renders / "lamps").glob("lamps-*.png")):
            name = source.stem.removeprefix("lamps-")  # film frame, then light
            png = Path(scratch) / f"{name}.png"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-i", "-",
                            str(png)], input=light(source, not name.endswith("ambient")).tobytes(), check=True)
            subprocess.run(["cwebp", "-quiet", "-q", "90", "-sharp_yuv", str(png), "-o", str(OUT / f"drive-by-wire-lamps-{name}.webp")], check=True)
        print("lamps encoded")
        if not film:
            return
        frames = sorted(film.glob("frame-*.png")) + sorted((renders / "swing").glob("frame-*.png"))
        assert len(frames) == 118, f"expected 84 film and 34 swing frames, found {len(frames)}"
        for index, frame in enumerate(frames, 1):
            (Path(scratch) / f"film-{index:04d}.png").symlink_to(frame.resolve())
        # The shadow matte from render_catalogue_loops.py.
        matte = ("geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(alpha(X,Y),250),pow(alpha(X,Y)/255,1.8)*255*"
                 "min(1,min(min(X,W-1-X),min(Y,H-1-Y))/(0.075*min(W,H))),alpha(X,Y))'")
        base = ["ffmpeg", "-v", "error", "-y", "-framerate", "24", "-i", f"{scratch}/film-%04d.png", "-vf", matte, "-an"]
        encode_tools.run(base + ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-deadline", "good",
                                 "-cpu-used", "3", "-row-mt", "1", "-crf", "31", "-b:v", "0", "-g", "1", str(OUT / "drive-by-wire.webm")])
        encode_tools.run(base + encode_tools.mov_options(".75", 45, 1) + [str(OUT / "drive-by-wire.mov")])
        for frame, name in ((frames[0], "poster"), (frames[-1], "lamps-studio")):
            still = Path(scratch) / f"{name}.png"
            encode_tools.run(["ffmpeg", "-v", "error", "-y", "-i", str(frame), "-vf", matte, "-frames:v", "1", str(still)])
            encode_tools.webp(still, OUT / f"drive-by-wire-{name}.webp", 88)
    record = OUT / "drive-by-wire-render.json"
    data = json.loads(record.read_text())
    data["frameCount"] = len(frames)
    data["encoding"]["webm"] = "libvpx-vp9 yuva420p, CRF 31"
    data["sources"] = ["drive-by-wire-cad.glb", "reel/render_drive_by_wire.py", "reel/render_drive_by_wire_lamps.py"]
    data["swing"] = ("Frames 85-118 continue to a side view. drive-by-wire-lamps-*.webp light numbered film frames with the "
                     "studio off: simulated lamps in illustrative positions, one image per light.")
    record.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print("film encoded")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else None)
