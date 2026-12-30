// The paper: one set of facets that folds itself into every shape on the page, under a printed sky.
// Plain WebGL2, no library. All drawing is in here; page.js only says which shape, hour and place.

const N = 300; // facets in every shape
const W = [1, 0.965, 0.89], S = [0.74, 0.78, 0.9], K = [0.03, 0.09, 0.28], R = [0.93, 0.14, 0.11], D = [0.68, 0.05, 0.08], G = [0.97, 0.66, 0.1];

/* ---------- shapes: lists of [a, b, c, color] ---------- */

function fox() {
  const p = {
    T: [0, 340, 40], S: [50, 355, 20], EB: [145, 418, 70], EO: [320, 575, -20], ET: [345, 85, -30], EW: [400, 430, -60],
    C: [425, 722, -70], F: [0, 440, 120], B: [0, 600, 165], MT: [228, 542, 90], MO: [320, 648, 30], MI: [72, 640, 140],
    MB: [16, 735, 185], ML: [95, 767, 150], MW: [235, 750, 80], N: [0, 780, 228], N1: [32, 782, 212], N2: [0, 822, 214],
    CH: [0, 925, 90], CL: [112, 885, 60], BK: [0, 560, -230],
    RT: [322, 145, -22], RO: [360, 435, -45], RF: [262, 403, -95],
    RB: [262, 403, -150],
    Ea: [252, 688, 88], Eb: [216, 657, 107], Ec: [175, 646, 126], Ed: [130, 668, 150], Ee: [83, 736, 174], Ef: [144, 697, 144], Eg: [198, 683, 116],
    Ga: [0, 440, 138], Gb: [18, 502, 152], Gc: [78, 520, 146], Gd: [18, 540, 160], Ge: [0, 602, 180], Gm: [0, 520, 162],
  };
  const half = [
    ["T", "EB", "F", W], ["T", "S", "EB", W], ["F", "EB", "MT", W], ["F", "MT", "MI", W], ["F", "MI", "B", W], ["B", "MI", "MB", W], ["B", "MB", "N", W],
    ["EB", "EO", "MT", S], ["EO", "MO", "MT", W], ["EO", "C", "MO", S],
    ["MT", "MO", "MI", K], ["MO", "MW", "MI", K], ["MW", "ML", "MI", K], ["ML", "MB", "MI", K],
    ["MO", "C", "MW", W], ["C", "CL", "MW", W], ["MW", "CL", "ML", S], ["MB", "ML", "N1", W], ["MB", "N1", "N", W], ["ML", "CL", "N1", W],
    ["N1", "CL", "N2", W], ["N2", "CL", "CH", S], ["N", "N1", "N2", K],
    ["Ea", "Eb", "Eg", W], ["Eb", "Ec", "Eg", W], ["Ec", "Ef", "Eg", W], ["Ec", "Ed", "Ef", W], ["Ed", "Ee", "Ef", W],
    ["Ga", "Gb", "Gm", G], ["Gb", "Gc", "Gm", G], ["Gc", "Gd", "Gm", G], ["Gd", "Ge", "Gm", G],
    ["S", "ET", "RT", W], ["S", "RT", "EB", W], ["ET", "EW", "RT", W], ["EW", "RO", "RT", W], ["EW", "EO", "RO", W],
    ["RT", "RF", "EB", D], ["RT", "RO", "RF", R], ["RO", "EO", "RF", R], ["EO", "EB", "RF", D],
    ["S", "ET", "RB", S], ["ET", "EW", "RB", S], ["EW", "EO", "RB", S], ["EO", "S", "RB", S], ["T", "S", "BK", S], ["S", "EO", "BK", S], ["EO", "C", "BK", S], ["C", "CL", "BK", S], ["CL", "CH", "BK", S],
  ];
  const at = ([x, y, z], side) => [(side * x) / 400, (640 - y) / 400, z / 400], out = [];
  for (const side of [1, -1]) for (const [a, b, c, k] of half) out.push([at(p[a], side), at(p[b], side), at(p[c], side), k]);
  // The scarf hangs to one side, so it is not mirrored.
  const q = {
    A: [-275, 850, -60], A2: [-110, 888, 58], B: [-178, 1005, 60], M: [-3, 935, 112], J: [-38, 1047, 104], K: [227, 850, -40], K2: [112, 888, 58], L: [112, 975, 118],
    U1: [262, 890, 0], U2: [547, 795, -70], U3: [527, 925, -40], U4: [300, 955, 10], V1: [352, 958, 34], V2: [545, 1025, -20], V3: [300, 1122, 24], V4: [157, 1040, 60],
    X1: [-263, 930, -30], X2: [-313, 1010, -10], X3: [-33, 1192, 40], X4: [177, 1060, 20],
  };
  for (const [a, b, c, k] of [
    ["A", "A2", "M", D], ["A", "M", "B", R], ["B", "M", "J", R], ["M", "L", "J", R], ["M", "K2", "L", D], ["K2", "K", "L", R],
    ["K", "U1", "L", D], ["U1", "U2", "U4", R], ["U2", "U3", "U4", D], ["U1", "U4", "L", R],
    ["L", "U4", "V1", R], ["L", "V1", "V4", R], ["V1", "V3", "V4", R], ["V1", "V2", "V3", D],
    ["X1", "X2", "X3", W], ["B", "X1", "X3", W], ["B", "X3", "J", S], ["J", "X3", "X4", S], ["J", "X4", "L", S],
  ]) out.push([at(q[a], 1), at(q[b], 1), at(q[c], 1), k]);
  return out;
}

function plane() {
  const n = [1.85, 0.02, 0], keel = [-1.05, -0.62, 0], out = [];
  for (const s of [1, -1]) {
    const inner = [-1.3, 0.1, 0.13 * s], fold = [-1.38, 0.24, 0.66 * s], tip = [-1.5, 0.12, 1.28 * s];
    out.push([n, fold, inner, W], [n, tip, fold, s > 0 ? W : S], [n, inner, keel, S]);
  }
  return turn(out, 0.62, -0.42, 0.3);
}

/** Convex outline [x, y] pushed out to a slab. */
function slab(pts, depth, front, side) {
  const f = pts.map(([x, y]) => [x, y, depth / 2]), b = pts.map(([x, y]) => [x, y, -depth / 2]), out = [];
  for (let i = 1; i < pts.length - 1; i++) out.push([f[0], f[i], f[i + 1], front], [b[0], b[i], b[i + 1], side]);
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    out.push([f[i], b[i], b[j], side], [f[i], b[j], f[j], side]);
  }
  return out;
}

const prompt = () => turn([
  ...slab([[-1.35, 0.72], [-0.98, 1.08], [0.32, 0], [-0.36, 0]], 0.5, W, S),
  ...slab([[-0.36, 0], [0.32, 0], [-0.98, -1.08], [-1.35, -0.72]], 0.5, W, S),
  ...slab([[0.42, -1.08], [1.5, -1.08], [1.5, -0.66], [0.42, -0.66]], 0.5, R, D),
], -0.2, -0.44, 0);

const pause = () => turn([
  ...slab([[-0.95, -1.12], [-0.27, -1.12], [-0.27, 1.12], [-0.95, 1.12]], 0.55, R, D),
  ...slab([[0.27, -1.12], [0.95, -1.12], [0.95, 1.12], [0.27, 1.12]], 0.55, R, D),
], -0.2, -0.5, 0);

const bubble = () => turn([
  ...slab([[-1.35, -0.45], [-1.1, -0.72], [1.1, -0.72], [1.35, -0.45], [1.35, 0.72], [1.1, 1], [-1.1, 1], [-1.35, 0.72]], 0.4, W, S),
  ...slab([[-0.85, -1.32], [-0.1, -0.72], [-0.85, -0.72]], 0.4, W, S),
  ...[-0.62, 0, 0.62].flatMap((x) => slab([[x - 0.17, 0.14], [x, -0.03], [x + 0.17, 0.14], [x, 0.31]], 0.62, R, D)),
], -0.16, -0.42, 0);

/** An open notebook with a red ribbon. */
const book = () => {
  const page = (s) => [
    ...slab([[0, -0.95], [1.4, -0.95], [1.4, 0.95], [0, 0.95]], 0.26, W, S),
    ...[0.5, 0.12, -0.26].flatMap((y, i) => slab([[0.28, y], [[1.1, 0.95, 0.75][i], y], [[1.1, 0.95, 0.75][i], y + 0.11], [0.28, y + 0.11]], 0.34, K, K)),
  ].map(([a, b, c, k]) => [...[a, b, c].map(([x, y, z]) => [s * x * 0.94, y, z + x * 0.38]), k]);
  return turn([...page(1), ...page(-1), ...slab([[0.02, -1.35], [0.16, -1.22], [0.3, -1.35], [0.3, 0.95], [0.02, 0.95]], 0.5, R, D)], -0.35, -0.3, 0.06);
};

/** Three paper dolls, what a shikigami was first cut as. */
const dolls = () => turn([[-0.98, -0.12, 0.8, W, S, -0.35], [0.98, -0.12, 0.8, W, S, -0.35], [0, 0, 1.08, R, D, 0.25]].flatMap(([x, y, s, front, side, z]) => {
  const at = (pts) => slab(pts.map(([a, b]) => [x + a * s, y + b * s]), 0.2, front, side).map(([a, b, c, k]) => [...[a, b, c].map(([p, q, r]) => [p, q, r + z]), k]);
  return [
    ...at([[-0.26, 0.86], [0, 0.6], [0.26, 0.86], [0.2, 1.14], [-0.2, 1.14]]),
    ...at([[-0.72, 0.28], [-0.62, 0.02], [0.62, 0.02], [0.72, 0.28], [0.16, 0.62], [-0.16, 0.62]]),
    ...at([[-0.5, -1.15], [0.5, -1.15], [0.24, 0.02], [-0.24, 0.02]]),
  ];
}), -0.12, -0.36, 0);

function turn(tris, rx, ry, rz) {
  const c = Math.cos, s = Math.sin;
  const f = ([x, y, z]) => {
    [y, z] = [y * c(rx) - z * s(rx), y * s(rx) + z * c(rx)];
    [x, z] = [x * c(ry) + z * s(ry), -x * s(ry) + z * c(ry)];
    [x, y] = [x * c(rz) - y * s(rz), x * s(rz) + y * c(rz)];
    return [x, y, z];
  };
  return tris.map(([a, b, d, k]) => [f(a), f(b), f(d), k]);
}

/** Exactly N facets: the one with the longest edge is folded in half until there are enough. */
function facets(tris) {
  const len = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const long = ([a, b, c]) => Math.max(len(a, b), len(b, c), len(c, a));
  const list = tris.map((t) => [long(t), t]);
  while (list.length < N) {
    let at = 0;
    for (let i = 1; i < list.length; i++) if (list[i][0] > list[at][0]) at = i;
    let [a, b, c, k] = list[at][1];
    const m = list[at][0];
    if (len(b, c) === m) [a, b, c] = [b, c, a];
    else if (len(c, a) === m) [a, b, c] = [c, a, b];
    const h = a.map((v, i) => (v + b[i]) / 2);
    const one = [a, h, c, k], two = [h, b, c, k];
    list[at] = [long(one), one];
    list.push([long(two), two]);
  }
  list.sort((x, y) => key(x[1]) - key(y[1]));
  const pos = new Float32Array(N * 9), col = new Float32Array(N * 3);
  list.forEach(([, [a, b, c, k]], i) => { pos.set([...a, ...b, ...c], i * 9); col.set(k, i * 3); });
  return { pos, col };
}
const key = ([a, b, c]) => a[0] + b[0] + c[0] + (a[1] + b[1] + c[1]) * 0.35;

/** Where the thread is tied, in the units of the shape. */
const TIE = { plane: [-0.55, -0.42], fox: [0.1, -0.86], prompt: [-0.95, -0.95], pause: [-0.6, -1.12], bubble: [-0.8, -1.2], dolls: [-0.9, -0.98], book: [0.1, -1.2] };

/* ---------- shaders ---------- */

const SKY_V = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const SKY_F = "#version 300 es\nprecision highp float;" + String.raw`
uniform vec2 uRes; uniform float uTime, uDay, uScroll; uniform vec2 uMouse; uniform vec3 uDisc;
out vec4 o;
float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 hour(vec3 dusk, vec3 night, vec3 dawn){ return uDay < 1. ? mix(dusk, night, uDay) : mix(night, dawn, uDay - 1.); }
// Union of round puffs along a line, solid below. Distance in screen heights, positive inside.
float puffs(vec2 p, float cell, float seed, float amp){
  float i = floor(p.x / cell), d = -9.;
  for (float k = -2.; k <= 2.; k++) {
    float c = i + k, r = cell * (.62 + .55 * h1(c + seed));
    float swell = sin((c + seed) * .55) * .6 + sin((c + seed) * .23 + 2.) * .8;
    vec2 q = vec2((c + .5 + .4 * (h1(c * 3.1 + seed) - .5)) * cell, amp * swell);
    d = max(d, r - length(p - q));
    d = max(d, min(q.y - p.y, cell * .7 - abs(p.x - q.x)));
  }
  return d;
}
float ridge(float x, float seed){
  float y = 0., a = 1.;
  for (int i = 0; i < 4; i++) { float c = floor(x), f = x - c; y += a * mix(h1(c + seed), h1(c + 1. + seed), f); x = x * 2.1 + 7.; a *= .42; }
  return y;
}
float spark(vec2 p, float r){ p = abs(p); return smoothstep(r, r * .7, pow(sqrt(p.x) + sqrt(p.y), 2.)); }
void main(){
  float asp = uRes.x / uRes.y;
  vec2 uv = gl_FragCoord.xy / uRes, p = vec2((uv.x - .5) * asp, uv.y);
  float px = 1.5 / uRes.y, night = 1. - abs(uDay - 1.);
  vec3 top = hour(vec3(.10,.13,.38), vec3(.014,.04,.16), vec3(.55,.75,.92));
  vec3 mid = hour(vec3(.47,.20,.36), vec3(.035,.105,.34), vec3(.86,.90,.92));
  vec3 low = hour(vec3(1.,.57,.20), vec3(.13,.27,.60), vec3(1.,.80,.55));
  float g = uv.y + (h2(floor(gl_FragCoord.xy)) - .5) * .05;
  vec3 c = mix(low, mid, smoothstep(.12, .52, g)); c = mix(c, top, smoothstep(.45, 1.02, g));

  if (night > .01) {
    vec2 q = (p + uMouse * .006 + vec2(0., uScroll * .05)) * 5.5, id = floor(q); float s = h2(id);
    if (s > .5) {
      vec2 off = vec2(h2(id + 3.), h2(id + 7.)) * .7 + .15;
      float tw = .65 + .35 * sin(uTime * (1. + s * 2.) + s * 40.);
      c = mix(c, vec3(1., .96, .82), spark(q - id - off, (s > .93 ? .15 : .045) * (.8 + .2 * tw)) * tw * night * smoothstep(.3, .5, uv.y) * max(smoothstep(-.05, .1, p.x), smoothstep(.84, .9, uv.y)));
    }
  }
  // One disc behind the paper: the sun, then the moon, then the sun again.
  vec2 dp = p - uDisc.xy; float dd = length(dp);
  vec3 disc = hour(vec3(.98,.36,.16), vec3(.98,.72,.26), vec3(.98,.45,.27));
  c += disc * .30 * exp(-max(dd - uDisc.z, 0.) * 5.);
  float wash = .92 + .08 * smoothstep(uDisc.z, -uDisc.z, dp.y) ;
  c = mix(c, disc * wash, smoothstep(px, -px, dd - uDisc.z));

  vec3 haze = low;
  for (int i = 0; i < 2; i++) {
    float f = float(i), sp = .02 + f * .03;
    float y = .10 + .02 * f + ridge((p.x + uMouse.x * sp + 9.) * (1.5 + f * .7), 11. + f * 17.) * (.15 - f * .035) + uScroll * sp;
    vec3 m = i == 0 ? hour(vec3(.55,.25,.36), vec3(.07,.17,.46), vec3(.66,.72,.86)) : hour(vec3(.29,.16,.36), vec3(.04,.105,.33), vec3(.46,.55,.77));
    m = mix(haze, m, smoothstep(-.02, .20, p.y - .02 * f));
    c = mix(c, m, smoothstep(px, -px, p.y - y));
  }
  for (int i = 0; i < 4; i++) {
    float f = float(i) / 3., sp = .05 + f * .12;
    vec2 q = p + vec2(uTime * (.004 + .010 * f) + uMouse.x * sp * .35 + f * 5.3, 0.);
    float base = mix(.185, -.03, f) + uScroll * sp * .7;
    float d = puffs(q - vec2(0., base), mix(.075, .15, f), 31. + f * 90., mix(.02, .034, f));
    vec3 lit = hour(mix(vec3(1.,.74,.45), vec3(.76,.36,.38), f), mix(vec3(.24,.39,.74), vec3(.07,.15,.42), f), mix(vec3(1.,.95,.88), vec3(1.,.98,.95), f));
    vec3 dim = hour(mix(vec3(.90,.45,.33), vec3(.36,.17,.36), f), mix(vec3(.08,.18,.48), vec3(.02,.06,.22), f), mix(vec3(.98,.78,.66), vec3(.80,.82,.92), f));
    vec3 m = mix(lit, dim, smoothstep(.0, .11, d));
    m = mix(m, lit * 1.16 + .02, smoothstep(.0065, .003, d));
    c = mix(c, m, smoothstep(-px, px, d));
  }
  // Paper: fibres and a little tooth.
  float fib = h2(floor(gl_FragCoord.xy * vec2(.5, .12))) * .5 + h2(floor(gl_FragCoord.xy)) * .5;
  c *= .965 + .07 * fib;
  o = vec4(c, 1.);
}`;

const VIEW = "uniform mat3 uRot;uniform vec3 uPos;uniform float uScale;uniform vec2 uLens;uniform float uEdge;uniform vec2 uShift;";
const MESH_V = "#version 300 es\nprecision highp float;" + VIEW + String.raw`
in vec3 aPos, aNor, aCol; out vec3 vNor, vCol, vBar;
vec4 look(vec3 q, float back){ q = uRot * q * uScale + uPos; q.z -= back; return vec4(q.xy * uLens, (-q.z - 8.) * .04 * 8., -q.z + 8.); }
void main(){
  vec3 b[3] = vec3[3](vec3(1,0,0), vec3(0,1,0), vec3(0,0,1)); vBar = b[gl_VertexID % 3];
  vNor = uRot * aNor; vCol = aCol;
  vec4 c = look(aPos, uEdge > 0. ? .4 * uScale : 0.);
  // The outline is the same paper in ink, a little behind and shifted all round.
  if (uEdge > 0.) { vec4 a = look(aPos, 0.); c.xy = (a.xy / a.w + uShift) * c.w; }
  gl_Position = c;
}`;
const MESH_F = "#version 300 es\nprecision highp float;uniform float uEdge,uDay;in vec3 vNor,vCol,vBar;out vec4 o;" + String.raw`
vec3 hour(vec3 a, vec3 b, vec3 c){ return uDay < 1. ? mix(a, b, uDay) : mix(b, c, uDay - 1.); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main(){
  if (uEdge > 0.) { o = vec4(.012, .045, .17, 1.); return; }
  vec3 n = normalize(vNor); if (n.z < 0.) n = -n;
  float l = max(dot(n, normalize(vec3(-.45, .65, .75))), 0.);
  vec3 c = vCol * mix(hour(vec3(.60,.42,.52), vec3(.62,.68,.92), vec3(.76,.76,.88)), hour(vec3(1.06,.96,.84), vec3(1.05,1.04,1.02), vec3(1.05,1.01,.96)), smoothstep(.25, .95, l));
  vec3 w = fwidth(vBar); float e = min(min(vBar.x / w.x, vBar.y / w.y), vBar.z / w.z);
  c *= 1. - .035 * (1. - smoothstep(0., 1.2, e));
  c *= .97 + .05 * h2(floor(gl_FragCoord.xy * .7));
  o = vec4(c, 1.);
}`;
const LINE_V = "#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const LINE_F = "#version 300 es\nprecision highp float;uniform vec3 uCol;out vec4 o;void main(){o=vec4(uCol,1.);}";

/* ---------- the scene ---------- */

/** `lost` is called when the graphics chip went away and did not come back. */
export function scene(canvas, { still = false, lost } = {}) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (!gl) return null;
  const program = (v, f) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const vao = (prog, attrs, stride) => {
    const a = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    let off = 0;
    for (const [name, n] of attrs) {
      const l = gl.getAttribLocation(prog.p, name);
      if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, off * 4); }
      off += n;
    }
    return { a, b };
  };
  let sky, mesh, line, skyV, meshV, lineV;
  function make() {
    sky = program(SKY_V, SKY_F); mesh = program(MESH_V, MESH_F); line = program(LINE_V, LINE_F);
    skyV = vao(sky, [["p", 2]], 2);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    meshV = vao(mesh, [["aPos", 3], ["aNor", 3], ["aCol", 3]], 9); lineV = vao(line, [["p", 2]], 2);
  }
  make();

  const shapes = Object.fromEntries(Object.entries({ fox, plane, prompt, pause, bubble, dolls, book }).map(([k, f]) => [k, facets(f())]));
  const cur = shapes.plane.pos.slice(), col = shapes.plane.col.slice(), from = cur.slice(), fromCol = col.slice();
  const way = Array.from({ length: N }, () => {
    const a = Math.random() * 6.283, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), b = Math.random() * 6.283, y = Math.random() * 2 - 1, q = Math.sqrt(1 - y * y);
    return { axis: [r * Math.cos(a), r * Math.sin(a), z], out: [q * Math.cos(b), y, q * Math.sin(b)], late: Math.random() * 0.22, turns: Math.random() < 0.5 ? 1 : -1 };
  });
  let shape = "plane", t0 = -99, amp = 1, dirty = true;
  const out = new Float32Array(N * 27);

  const want = { day: 0, x: 0.5, y: 0, size: 1, scroll: 0 }, now = { ...want }, mouse = [0, 0], eased = [0, 0];
  let time = 0, last = 0, sharp = 1.75, slow = 0, w = 1, h = 1, on = true, raf = 0;

  function fold(next, strength = 1) {
    if (next === shape && strength === 1) return;
    from.set(cur); fromCol.set(col);
    shape = next; t0 = time; amp = strength;
    if (still) { cur.set(shapes[shape].pos); col.set(shapes[shape].col); t0 = -99; dirty = true; draw(0); }
  }

  function morph() {
    const to = shapes[shape], dur = 1.75, t = (time - t0) / dur;
    if (t > 1.05) { if (dirty) { cur.set(to.pos); col.set(to.col); } dirty = false; return; }
    dirty = true;
    for (let i = 0; i < N; i++) {
      const v = way[i], k = Math.min(Math.max((t - (i / N) * 0.24 - v.late) / 0.54, 0), 1);
      const e = k * k * k * (k * (k * 6 - 15) + 10), up = Math.sin(Math.PI * e) * amp, a = e * 6.283 * v.turns, ca = Math.cos(a), sa = Math.sin(a), [ax, ay, az] = v.axis, j = i * 9;
      const m = [0, 0, 0], f = [0, 0, 0], g = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        f[c] = (from[j + c] + from[j + 3 + c] + from[j + 6 + c]) / 3;
        g[c] = (to.pos[j + c] + to.pos[j + 3 + c] + to.pos[j + 6 + c]) / 3;
        m[c] = f[c] + (g[c] - f[c]) * e + v.out[c] * up * 0.95;
      }
      for (let n = 0; n < 3; n++) {
        const q = j + n * 3;
        const x = (from[q] - f[0]) * (1 - e) + (to.pos[q] - g[0]) * e, y = (from[q + 1] - f[1]) * (1 - e) + (to.pos[q + 1] - g[1]) * e, z = (from[q + 2] - f[2]) * (1 - e) + (to.pos[q + 2] - g[2]) * e;
        const d = (ax * x + ay * y + az * z) * (1 - ca);
        cur[q] = m[0] + x * ca + (ay * z - az * y) * sa + ax * d;
        cur[q + 1] = m[1] + y * ca + (az * x - ax * z) * sa + ay * d;
        cur[q + 2] = m[2] + z * ca + (ax * y - ay * x) * sa + az * d;
      }
      for (let c = 0; c < 3; c++) col[i * 3 + c] = fromCol[i * 3 + c] + (to.col[i * 3 + c] - fromCol[i * 3 + c]) * e;
    }
  }

  function upload() {
    const p = new Float32Array(9);
    for (let i = 0; i < N; i++) {
      const j = i * 9;
      for (let n = 0; n < 3; n++) {
        const q = j + n * 3;
        let x = cur[q], y = cur[q + 1], z = cur[q + 2];
        if (shape === "fox" && !still) { // the ends of the scarf are in the wind
          const f = Math.min(Math.max((x - 0.55) / 0.8, 0), 1) * (y < -0.36 ? 1 : 0);
          y += Math.sin(time * 3.1 - x * 4.5) * 0.09 * f; z += Math.cos(time * 2.4 - x * 4) * 0.13 * f;
        }
        p[n * 3] = x; p[n * 3 + 1] = y; p[n * 3 + 2] = z;
      }
      const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      for (let n = 0; n < 3; n++) out.set([p[n * 3], p[n * 3 + 1], p[n * 3 + 2], nx / l, ny / l, nz / l, col[i * 3], col[i * 3 + 1], col[i * 3 + 2]], (i * 3 + n) * 9);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, meshV.b);
    gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW);
  }

  /* The red thread: a rope in units of half the window's height, from your edge of the page to the paper. */
  const M = 44, rope = Array.from({ length: M }, (_, i) => ({ x: -2 + i * 0.05, y: -0.8, px: -2 + i * 0.05, py: -0.8 }));
  const strip = new Float32Array(M * 4);
  let tied = false;
  function thread(dt, ex, ey) {
    // It comes in where no words are: above the heading on a phone, else from below, right of the column.
    const asp = w / h, tall = asp < 0.8, ax = tall ? -asp - 0.05 : asp * 0.16, ay = tall ? ey + 0.08 : -1.06, len = (Math.hypot(ex - ax, ey - ay) * (tall ? 1.02 : 1.1)) / (M - 1);
    if (!tied) { rope.forEach((r, i) => { const f = i / (M - 1); r.x = r.px = ax + (ex - ax) * f; r.y = r.py = ay + (ey - ay) * f - Math.sin(f * Math.PI) * 0.22; }); tied = true; }
    const mx = mouse[0] * asp, my = mouse[1], steps = still ? 120 : 2;
    for (let s = 0; s < steps; s++) {
      rope.forEach((r, i) => {
        const vx = (r.x - r.px) * 0.965, vy = (r.y - r.py) * 0.965;
        r.px = r.x; r.py = r.y;
        const wind = still ? 0 : Math.sin(time * 1.3 + i * 0.22) * 0.00016;
        r.x += vx; r.y += vy - 0.00042 + wind;
        const dx = r.x - mx, dy = r.y - my, d = Math.hypot(dx, dy);
        if (!still && d < 0.2 && d > 0) { r.x += (dx / d) * (0.2 - d) * 0.1; r.y += (dy / d) * (0.2 - d) * 0.1; }
      });
      for (let k = 0; k < 14; k++) {
        for (let i = 0; i < M - 1; i++) {
          const a = rope[i], b = rope[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6, f = ((d - len) / d) * 0.5;
          a.x += dx * f; a.y += dy * f; b.x -= dx * f; b.y -= dy * f;
        }
        rope[0].x = ax; rope[0].y = ay; rope[M - 1].x = ex; rope[M - 1].y = ey;
      }
    }
    const half = Math.max(2.1 / h * (h / canvas.clientHeight), 0.0036);
    for (let i = 0; i < M; i++) {
      const a = rope[Math.max(i - 1, 0)], b = rope[Math.min(i + 1, M - 1)], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, r = rope[i];
      strip.set([(r.x - (dy / d) * half) / asp, r.y + (dx / d) * half, (r.x + (dy / d) * half) / asp, r.y - (dx / d) * half], i * 4);
    }
  }

  function draw(dt) {
    const asp = w / h, k = still || dt === 0 ? 1 : 1 - Math.exp(-dt * 2.6), quick = still ? 1 : 1 - Math.exp(-dt * 7);
    for (const n of ["day", "x", "y", "size"]) now[n] += (want[n] - now[n]) * k;
    now.scroll += (want.scroll - now.scroll) * quick;
    for (const i of [0, 1]) eased[i] += (mouse[i] - eased[i]) * (still ? 0 : k);
    morph(); upload();

    const bob = still ? 0 : Math.sin(time * 1.1) * 0.022;
    const cx = now.x * asp, cy = now.y + bob, H = 8 * 0.2679; // half the height seen at the paper, 30 degrees
    const yaw = eased[0] * 0.55 + (still ? 0 : Math.sin(time * 0.55) * 0.1), pitch = -eased[1] * 0.35 + (still ? 0 : Math.sin(time * 0.8) * 0.04);
    const roll = still ? 0 : Math.sin(time * 0.7) * 0.025, sc = now.size * 0.92;

    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.p); gl.bindVertexArray(skyV.a);
    gl.uniform2f(sky.u.uRes, w, h); gl.uniform1f(sky.u.uTime, still ? 20 : time + 20); gl.uniform1f(sky.u.uDay, now.day); gl.uniform1f(sky.u.uScroll, now.scroll);
    gl.uniform2f(sky.u.uMouse, eased[0], eased[1]);
    gl.uniform3f(sky.u.uDisc, cx * 0.5 - eased[0] * 0.02 + 0.03, 0.5 + cy * 0.5 + 0.035 - eased[1] * 0.015, 0.335 * now.size);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const tie = TIE[shape];
    thread(dt, cx + (tie[0] * sc) / H, cy + (tie[1] * sc) / H);
    gl.useProgram(line.p); gl.bindVertexArray(lineV.a); gl.bindBuffer(gl.ARRAY_BUFFER, lineV.b);
    gl.bufferData(gl.ARRAY_BUFFER, strip, gl.DYNAMIC_DRAW);
    gl.uniform3f(line.u.uCol, 0.91, 0.13, 0.1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, M * 2);

    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(mesh.p); gl.bindVertexArray(meshV.a);
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    // Column by column: roll, then yaw, then pitch.
    const c0 = [cr * cyw, sr, -cr * syw], c1 = [-sr * cyw, cr, sr * syw], c2 = [syw, 0, cyw];
    const tilt = ([x, y, z]) => [x, y * cp - z * sp, y * sp + z * cp];
    gl.uniformMatrix3fv(mesh.u.uRot, false, [...tilt(c0), ...tilt(c1), ...tilt(c2)]);
    gl.uniform3f(mesh.u.uPos, cx * H, cy * H, 0); gl.uniform1f(mesh.u.uScale, sc);
    gl.uniform2f(mesh.u.uLens, 1 / 0.2679 / asp, 1 / 0.2679); gl.uniform1f(mesh.u.uDay, now.day);
    const ink = (canvas.clientHeight * 0.0022 + 1.4) * (h / canvas.clientHeight);
    gl.uniform1f(mesh.u.uEdge, 1);
    for (let i = 0; i < 12; i++) { gl.uniform2f(mesh.u.uShift, (Math.cos(i * 0.5236) * ink * 2) / w, (Math.sin(i * 0.5236) * ink * 2) / h); gl.drawArrays(gl.TRIANGLES, 0, N * 3); }
    gl.uniform1f(mesh.u.uEdge, 0); gl.drawArrays(gl.TRIANGLES, 0, N * 3);
  }

  function tick(ms) {
    raf = requestAnimationFrame(tick);
    // A weak graphics chip gets fewer pixels, not fewer frames.
    slow = ms - last > 26 && ms - last < 200 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && sharp > 0.6) { slow = 0; sharp = sharp > 1 ? 1 : sharp * 0.75; size(); }
    const dt = Math.min((ms - last) / 1000, 0.05); last = ms; time += dt;
    draw(dt);
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (on && !still && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function size() {
    const r = Math.min(devicePixelRatio || 1, sharp);
    w = canvas.width = Math.max(1, Math.round(canvas.clientWidth * r)); h = canvas.height = Math.max(1, Math.round(canvas.clientHeight * r));
    tied = false;
    if (still) draw(0);
  }
  // A context can be lost at any time: the driver restarts, a laptop changes its graphics chip.
  let wait = 0;
  const gone = () => { on = false; run(); lost?.(); };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); clearTimeout(wait); wait = setTimeout(gone, 3000); });
  canvas.addEventListener("webglcontextrestored", () => {
    clearTimeout(wait);
    try { make(); size(); run(); } catch (e) { console.error(e); gone(); }
  });
  addEventListener("resize", size);
  document.addEventListener("visibilitychange", run);
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { mouse[0] = (e.clientX / innerWidth) * 2 - 1; mouse[1] = 1 - (e.clientY / innerHeight) * 2; } }, { passive: true });
  size(); run();

  return {
    fold,
    burst: () => { if (!still) fold(shape, 1.35); },
    aim(next) { Object.assign(want, next); if (still) draw(0); },
    jump(next) { Object.assign(want, next); Object.assign(now, next); tied = false; if (still) draw(0); },
    /** Off while the sheet covers it. */
    show(v) { if (v !== on) { on = v; run(); } },
    /** Is this point of the window on the paper? */
    hit(x, y) { const a = innerWidth / innerHeight, dx = ((x / innerWidth) * 2 - 1 - now.x) * a, dy = 1 - (y / innerHeight) * 2 - now.y; return Math.hypot(dx, dy) < 0.55 * now.size; },
  };
}
