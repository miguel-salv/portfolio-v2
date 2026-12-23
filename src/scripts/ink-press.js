// Prints a picture as two ink plates, controller blue and copper, that multiply
// back to the exact render when they are in register. Dark mode adds them as
// light instead. The opening and the Tune view share this press.
const vertex = `#version 300 es
in vec2 a;uniform vec4 quad;uniform vec2 size;out vec2 p;
void main(){p=mix(quad.xy,quad.zw,a);vec2 c=p/size*2.-1.;gl_Position=vec4(c.x,-c.y,0,1);}`;
const fragment = `#version 300 es
precision highp float;in vec2 p;out vec4 o;
uniform sampler2D art;uniform vec4 rect;uniform vec3 at;uniform vec3 paper;uniform float dark,screen,seat,unit;
const vec2 MID=vec2(.55,.47);const float TAU=6.2831853;
vec4 pick(vec2 q){vec2 uv=(q+rect.zw*MID)/rect.zw;return any(lessThan(uv,vec2(0)))||any(greaterThan(uv,vec2(1)))?vec4(0):texture(art,uv);}
vec2 plate(float s){vec2 q=p-rect.xy-rect.zw*MID-s*at.xy+vec2(abs(at.x)*.32,0);float a=-s*at.z,c=cos(a),n=sin(a);return mat2(c,n,-n,c)*q;}
float lines(vec2 q,float turn,float cover){float pitch=6.4*unit;float w=.5+.5*cos(TAU*(q.x*cos(turn)+q.y*sin(turn))/pitch);float soft=clamp(1.3*unit/pitch*3.1416,.08,.45)*.55;return smoothstep(-soft,soft,cover*1.12-.03-w);}
float grey(vec3 c){return dot(c,vec3(.3,.59,.11));}
const vec3 COOL=vec3(.92,.5,.08);
void main(){
  vec2 qa=plate(1.),qb=plate(-1.);vec4 A=pick(qa),B=pick(qb);
  vec3 ia=A.rgb/max(A.a,.001),ib=B.rgb/max(B.a,.001);
  // Ink on paper: transmissions that multiply back to the render.
  vec3 ta=clamp((A.rgb+paper*(1.-A.a))/paper,.045,1.),tb=clamp((B.rgb+paper*(1.-B.a))/paper,.045,1.);
  float ca=lines(qa,2.1,1.-pow(grey(ta),.46)),cb=lines(qb,1.05,1.-pow(grey(tb),.46));
  vec3 la=mix(pow(ta,COOL),mix(vec3(1),vec3(.10,.36,.68),ca*step(.02,A.a)),screen);
  vec3 lb=mix(pow(tb,1.-COOL),mix(vec3(1),vec3(.90,.42,.17),cb*step(.02,B.a)),screen);
  vec3 t=la*lb;float low=min(t.r,min(t.g,t.b));
  vec4 ink=vec4(paper*(t-low),1.-low);
  // Light on graphite: two emissions that add back to the render.
  float ga=pow(grey(ia),.6),gb=pow(grey(ib),.6);
  vec3 ea=mix(A.rgb*(1.-COOL),vec3(.24,.58,1.)*lines(qa,2.1,ga*.92)*A.a*(.35+.75*ga),screen);
  vec3 eb=mix(B.rgb*COOL,vec3(1.,.50,.20)*lines(qb,1.05,gb*.92)*B.a*(.35+.75*gb),screen);
  // Alpha covers the brightest channel, or adding the page overflows and wraps.
  vec3 e=min(ea+eb,1.);vec4 glow=vec4(e,max(A.a*B.a,max(e.r,max(e.g,e.b))));
  o=mix(mix(ink,glow,dark),pick(p-rect.xy-rect.zw*MID),seat);
}`;

export function createPress(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Ink plates unavailable', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  const uniforms = Object.fromEntries(['quad', 'size', 'rect', 'at', 'paper', 'dark', 'screen', 'seat', 'unit'].map(name => [name, gl.getUniformLocation(program, name)]));
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(corner); gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return {
    load(image) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    draw({ width, height, scale, rect, at, error, paper, dark, compact = false }) {
      const w = Math.round(width * scale), h = Math.round(height * scale);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const r = [rect.left, rect.top, rect.width, rect.height].map(value => value * scale);
      const spread = r[2] * .13, reach = compact ? .062 : .085;
      gl.uniform4f(uniforms.quad, r[0] - spread, r[1] - spread, r[0] + r[2] + spread, r[1] + r[3] + spread);
      gl.uniform2f(uniforms.size, w, h);
      gl.uniform4f(uniforms.rect, ...r);
      gl.uniform3f(uniforms.at, at.x * r[2] * reach, -at.x * r[2] * .012, at.r * .062);
      gl.uniform3f(uniforms.paper, ...paper);
      gl.uniform1f(uniforms.dark, dark);
      const s = Math.min(1, Math.max(0, (error - .06) / .62));
      gl.uniform1f(uniforms.screen, s * s * (3 - 2 * s));
      gl.uniform1f(uniforms.seat, Math.max(0, 1 - error / .012));
      gl.uniform1f(uniforms.unit, scale * (compact ? .78 : 1));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    destroy() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export function contained(box, aspect) {
  const width = Math.min(box.width, box.height * aspect), height = width / aspect;
  return { left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2, width, height };
}

// The page's paper and theme, as the shader wants them.
export function inkColors(root = document.documentElement) {
  const [r, g, b] = getComputedStyle(root).getPropertyValue('--paper').trim().match(/[\da-f]{2}/gi)?.map(value => parseInt(value, 16) / 255) || [.97, .96, .93];
  return { paper: [r, g, b], dark: root.dataset.theme === 'dark' ? 1 : 0 };
}
