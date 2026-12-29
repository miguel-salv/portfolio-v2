// Safari plays VP9 but drops its transparency, so Apple browsers get the HEVC file.
export function transparentFilmExtension(probe,vendor=''){
  const hevc=probe.canPlayType('video/mp4; codecs="hvc1"');
  const vp9=probe.canPlayType('video/webm; codecs="vp9"');
  return hevc&&(/Apple/.test(vendor)||!vp9)?'.mov':'.webm';
}
