// Run from the repository root after changing the opening CAD or camera.
// Project all triangles so the controller and motors occlude reflective parts.
// Only the resulting small alpha mask is needed by the browser.
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { OrthographicCamera, Vector3 } from '../src/vendor/three-0.170.0.module.min.js';

const { parts } = JSON.parse(readFileSync('public/assets/matcher/assembly.json'));
const binary = readFileSync('public/assets/matcher/assembly.bin');
const { width, height } = JSON.parse(readFileSync('public/assets/matcher/film/landscape.json'));
const half = 7.8 / 2; // reel/render_matcher_film.py, landscape frame zero
const camera = new OrthographicCamera(-half, half, half * height / width, -half * height / width, .1, 80);
camera.up.set(0, 0, 1);
camera.position.set(8, -12, 9);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

const depth = new Float32Array(width * height).fill(Infinity);
const pixels = Buffer.alloc(width * height * 4, 255);
for (let i = 3; i < pixels.length; i += 4) pixels[i] = 0;

function rasterize(a, b, c, alpha) {
  const area = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
  if (!area) return;
  const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
  const right = Math.min(width - 1, Math.max(a.x, b.x, c.x));
  const top = Math.max(0, Math.ceil(Math.min(a.y, b.y, c.y)));
  const bottom = Math.min(height - 1, Math.max(a.y, b.y, c.y));
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / area;
      const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = u * a.z + v * b.z + (1 - u - v) * c.z;
      const index = y * width + x;
      if (z >= depth[index]) continue;
      depth[index] = z;
      pixels[4 * index + 3] = alpha;
    }
  }
}

for (const part of parts) {
  const positions = new Float32Array(binary.buffer, binary.byteOffset + part.positions[0], part.positions[1]);
  const indices = new Uint32Array(binary.buffer, binary.byteOffset + part.indices[0], part.indices[1]);
  const vertices = Array.from({ length: positions.length / 3 }, (_, i) => {
    const point = new Vector3().fromArray(positions, i * 3).project(camera);
    point.x = (1 + point.x) * width / 2 - .5;
    point.y = (1 - point.y) * height / 2 - .5;
    return point;
  });
  const alpha = part.material.includes('cast aluminum') ? 80 :
    /capacitor aluminum|capacitor frame|brass shaft/.test(part.material) ? 255 : 0;
  for (let i = 0; i < indices.length; i += 3) {
    rasterize(vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]], alpha);
  }
}
await sharp(pixels, { raw: { width, height, channels: 4 } })
  .png({ palette: true }).toFile('src/assets/matcher-highlight.png');
