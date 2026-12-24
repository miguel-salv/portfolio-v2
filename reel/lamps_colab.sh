#!/bin/bash
# Renders and encodes the Drive-by-Wire lamp pictures on Google Colab.
#
# Uses Google's Colab CLI (uv tool install google-colab-cli). On the Mac:
#   cp ~/Downloads/drive-by-wire-cad.glb reel/{render_drive_by_wire*,encode_*lamps,encode_tools,material_realism,vehicle_wiring}.py <pack>/
#   tar -czf car.tar.gz -C <pack> .
#   colab new -s lamps --gpu T4
#   colab upload -s lamps car.tar.gz /content/car.tar.gz
#   colab upload -s lamps reel/lamps_colab.sh /content/lamps_colab.sh
#   echo '!bash /content/lamps_colab.sh setup' | colab exec -s lamps --timeout 900
#   echo '!bash /content/lamps_colab.sh render 12' | colab exec -s lamps --timeout 900   # one pose first
#   echo '!bash /content/lamps_colab.sh render' | colab exec -s lamps --timeout 900      # the rest
#   colab download -s lamps /content/lamps.tar lamps.tar
#   colab stop -s lamps
# Unpack lamps.tar into public/assets/stories/moments/catalogue/.
#
# Colab has CUDA but not OptiX. The first picture takes about three minutes, then about six seconds each.
set -e
cd /content
BLENDER=blender-5.2.1-linux-x64
SHA=a31f524fa99a527d3d52b7f5aaa68c34e1a19d5a1c9473f79c5cc610fd5b10e9
case $1 in
setup)
  mkdir -p site/reel site/public/assets/stories/moments/catalogue out/lamps
  tar -xzf car.tar.gz -C site/reel
  (apt-get -qq update && apt-get -qq install -y webp ffmpeg libxkbcommon0 libxi6 libxrender1 libxfixes3 libxxf86vm1 libsm6 libegl1 libgl1 > /dev/null) &
  # An official mirror; download.blender.org turns scripts away.
  curl -sfL -o $BLENDER.tar.xz https://mirrors.ocf.berkeley.edu/blender/release/Blender5.2/$BLENDER.tar.xz
  echo "$SHA  $BLENDER.tar.xz" | sha256sum -c
  tar -xJf $BLENDER.tar.xz && ln -sfn $BLENDER blender
  wait $!
  nvidia-smi --query-gpu=name --format=csv,noheader ;;
render)
  blender/blender -b --python-exit-code 1 --python site/reel/render_drive_by_wire_lamps.py -- \
    site/reel/drive-by-wire-cad.glb out/lamps --part lamps ${2:+--poses $2} | grep Saved
  CATALOGUE=site/public/assets/stories/moments/catalogue
  python3 site/reel/encode_drive_by_wire_lamps.py out
  tar -cf lamps.tar -C $CATALOGUE . && ls -la lamps.tar ;;
esac
