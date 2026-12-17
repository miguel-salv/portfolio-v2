"""Cross-platform pieces of the film encoders.

macOS keeps the original path: Apple's hevc_videotoolbox for the Safari
.mov, Homebrew cwebp for posters, and the impeccable CLI to embed each
poster's prompt. Elsewhere (the Windows render PC) the .mov uses libx265's
alpha layer, which needs an ffmpeg whose x265 is built with alpha support
(the BtbN builds; the winget Gyan build lacks it). Point FFMPEG / FFPROBE at
specific binaries if the right ones are not first on PATH.
"""
from pathlib import Path
import os
import shutil
import subprocess
import sys

APPLE = sys.platform == 'darwin'
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')
FFPROBE = os.environ.get('FFPROBE') or (
    str(Path(FFMPEG).with_name('ffprobe' + Path(FFMPEG).suffix)) if 'FFMPEG' in os.environ else 'ffprobe')
_checked = False


def tool(command):
    """Swap a leading 'ffmpeg'/'ffprobe' for the configured binaries."""
    head = {'ffmpeg': FFMPEG, 'ffprobe': FFPROBE}.get(command[0], command[0])
    return [head, *command[1:]]


def run(command):
    subprocess.run(tool(command), check=True)


def require_alpha_hevc():
    """Fail early, before any output is replaced, if libx265 cannot write alpha."""
    global _checked
    if APPLE or _checked:
        return
    probe = subprocess.run(tool(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
                                 'color=c=black@0.5:s=64x64:d=0.1,format=yuva420p', '-frames:v', '1',
                                 '-c:v', 'libx265', '-pix_fmt', 'yuva420p', '-f', 'null', '-']),
                           capture_output=True, text=True)
    if probe.returncode:
        raise RuntimeError(
            f'{FFMPEG} cannot encode HEVC with alpha (libx265 without alpha support). Use a BtbN '
            'ffmpeg build: put its bin folder first on PATH, or set FFMPEG to its ffmpeg.exe.\n'
            + probe.stderr.strip())
    _checked = True


def mov_options(alpha_quality, quality, gop):
    """Transparent HEVC for Safari. `alpha_quality`/`quality` are the
    videotoolbox settings; libx265 maps them to a CRF."""
    if APPLE:
        return ['-c:v', 'hevc_videotoolbox', '-allow_sw', '1', '-alpha_quality', str(alpha_quality),
                '-pix_fmt', 'bgra', '-q:v', str(quality), '-g', str(gop), '-tag:v', 'hvc1',
                '-movflags', '+faststart']
    require_alpha_hevc()
    # videotoolbox -q:v 45..55 sits near x265 CRF 24..21.
    crf = round(24 - (int(quality) - 45) * 0.3)
    return ['-c:v', 'libx265', '-pix_fmt', 'yuva420p', '-preset', 'medium', '-crf', str(crf),
            '-g', str(gop), '-x265-params', 'log-level=error', '-tag:v', 'hvc1', '-movflags', '+faststart']


def _ffmpeg_has(encoder):
    listing = subprocess.run(tool(['ffmpeg', '-hide_banner', '-encoders']), capture_output=True, text=True)
    return any(line.split()[1:2] == [encoder] for line in listing.stdout.splitlines())


def webp(source, destination, quality):
    """cwebp if installed, else ffmpeg's libwebp, else Blender's own WebP writer."""
    if shutil.which('cwebp'):
        run(['cwebp', '-quiet', '-q', str(quality), str(source), '-o', str(destination)])
    elif _ffmpeg_has('libwebp'):
        run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source), '-frames:v', '1',
             '-c:v', 'libwebp', '-quality', str(quality), '-pix_fmt', 'yuva420p', str(destination)])
    else:
        try:
            import bpy
        except ImportError:
            raise RuntimeError('No WebP encoder: install cwebp, use an ffmpeg with libwebp, '
                               'or run the encode through Blender') from None
        image = bpy.data.images.load(str(source))
        settings = bpy.context.scene.render.image_settings
        # Restore the render's PNG output afterwards; a later moment may render.
        saved = settings.file_format, settings.color_mode, settings.quality
        settings.file_format, settings.color_mode, settings.quality = 'WEBP', 'RGBA', int(quality)
        try:
            image.save_render(str(destination), scene=bpy.context.scene)
        finally:
            settings.file_format, settings.color_mode, settings.quality = saved
            bpy.data.images.remove(image)


def _impeccable():
    found = os.environ.get('IMPECCABLE_CLI') or shutil.which('impeccable')
    if found:
        return found
    scripts = Path.home() / '.agents/skills/impeccable/scripts'
    for name in (('impeccable.cmd',) if os.name == 'nt' else ('impeccable',)):
        if (scripts / name).exists():
            return str(scripts / name)
    return None


def embed_prompt(destination, prompt):
    """Record the authored-render prompt. For WebP the impeccable CLI only
    writes the .webp.json sidecar, which the encoders also write themselves,
    so a missing CLI changes nothing."""
    cli = _impeccable()
    if not cli:
        return
    try:
        subprocess.run([cli, 'embed-prompt', str(destination), '--prompt', prompt], check=True)
    except (OSError, subprocess.CalledProcessError) as error:
        print(f'NOTE: impeccable embed-prompt skipped for {Path(destination).name}: {error}', flush=True)
