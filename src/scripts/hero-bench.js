// The bench under the matcher, as one canvas that covers exactly what the window shows: the lab with the plasma lit or out,
// the cable where it hangs now, and the matcher's shadow slid to where the matcher is. The shadows are renders divided by
// the empty bench, so they multiply onto it.
const NAMES = ['L', 'U', 'cL', 'cU', 'lA', 'lB', 'uA', 'uB'];
const VERTEX = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
const FRAGMENT = `precision highp float;varying vec2 v;
uniform sampler2D L,U,cL,cU,lA,lB,uA,uB;uniform vec2 dA,dB,eA,eB;uniform float t,w,out_,dip,gone,lip;uniform vec4 V; // V: what the window shows, in picture units
const vec4 C=vec4(680.,-150.,560.,580.),S=vec4(600.,340.,1480.,560.); // where the cable's and the shadows' pictures sit; the shadows reach the picture's right edge, or they end in a line on the wood
vec3 one(sampler2D a,vec2 p){vec2 e=smoothstep(vec2(0.),vec2(40.),min(p-S.xy+vec2(0.,40.),S.xy+S.zw-p));return mix(vec3(1.),texture2D(a,(p-S.xy)/S.zw).rgb*2.007843,e.x*e.y);}
vec3 shade(sampler2D a,sampler2D b,vec2 p,vec2 x,vec2 y,float m){
  return mix(vec3(1.),mix(one(a,p-x),one(b,p-y),m),smoothstep(350.,356.,p.y)*(1.-lip*smoothstep(711.,717.,p.y))*(1.-gone));}
void main(){vec2 p=V.xy+v*V.zw,f=(p+vec2(640.,960.))/vec2(2720.,2020.),q=(p-C.xy)/C.zw,e=smoothstep(vec2(0.),vec2(16.),min(p-C.xy,C.xy+C.zw-p));float k=e.x*e.y;
  vec3 a=mix(texture2D(L,f).rgb,texture2D(cL,q).rgb,k)*shade(lA,lB,p,dA,dB,t),b=mix(texture2D(U,f).rgb,texture2D(cU,q).rgb,k)*shade(uA,uB,p,eA,eB,w);
  // In a dip the light draws back toward the target it comes from, so the room dims more than the plasma does.
  float far=smoothstep(.25,1.6,length((p-vec2(584.,172.))/vec2(120.,72.)));
  gl_FragColor=vec4(mix(a,b,1.-(1.-out_)*(1.-dip*mix(.35,1.,far))),1.);}`;

export function createBench(onLost) {
  const element = document.createElement('canvas'); element.className = 'hero-bench'; element.setAttribute('aria-hidden', 'true');
  const gl = element.getContext('webgl', { alpha: false, antialias: false, depth: false });
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) return null;
  const shader = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a'); gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries([...NAMES, 'dA', 'dB', 'eA', 'eB', 't', 'w', 'out_', 'dip', 'gone', 'lip', 'V'].map(name => [name, gl.getUniformLocation(program, name)]));
  NAMES.forEach((name, i) => gl.uniform1i(at[name], i));
  element.addEventListener('webglcontextlost', onLost);
  let last = '', count = 0;
  const ids = new WeakMap();
  return {
    element,
    texture(image) {
      const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
      ids.set(texture, ++count); return texture;
    },
    free(textures) { Object.values(textures).forEach(texture => gl.deleteTexture(texture)); last = ''; },
    draw({ view, unit, out, dip, lit, unlit, ropeLit, ropeOut, shadeLit, shadeOut, gone, lip }) {
      // One pixel for each the picture has, never more than the screen shows.
      const k = Math.min(devicePixelRatio || 1, 1.5 / unit), width = Math.round(view[2] * unit * k), height = Math.round(view[3] * unit * k);
      if (element.width !== width || element.height !== height) { element.width = width; element.height = height; gl.viewport(0, 0, width, height); last = ''; }
      const textures = [lit, unlit, ropeLit, ropeOut, shadeLit.a, shadeLit.b, shadeOut.a, shadeOut.b];
      const key = [textures.map(texture => ids.get(texture)), out, dip, view, gone, lip, shadeLit.t, shadeOut.t, shadeLit.da, shadeOut.da].join();
      if (key === last) return;
      last = key;
      textures.forEach((texture, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture); });
      gl.uniform2fv(at.dA, shadeLit.da); gl.uniform2fv(at.dB, shadeLit.db); gl.uniform2fv(at.eA, shadeOut.da); gl.uniform2fv(at.eB, shadeOut.db);
      gl.uniform4fv(at.V, view); gl.uniform1f(at.t, shadeLit.t); gl.uniform1f(at.w, shadeOut.t); gl.uniform1f(at.out_, out); gl.uniform1f(at.dip, dip); gl.uniform1f(at.gone, gone); gl.uniform1f(at.lip, lip);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() { element.removeEventListener('webglcontextlost', onLost); element.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
