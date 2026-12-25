// The login page's gold necklace on red velvet: real 3D, drawn with WebGL2 and no library.
// app.js loads this only while the login page is showing and stops it after sign-in.
//
// Units are CSS pixels: x right, y up, z towards the viewer, (0,0,0) in the middle of the screen,
// so the necklace can be fitted around the sign-in form at any screen size (see layout()).

const GOLD = 0, RUBY = 1;
const CLOTH_Z = -34; // how far the cloth lies behind the necklace

/* ---------- shapes ---------- */
// Builds a closed surface from f(u, v) -> [x, y, z], u and v in 0..1, normals pointing outwards.
function surface(f, nu, nv) {
  const pos = [], nrm = [], idx = [], e = 1e-3;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = Math.min(Math.max(i / nu, 2e-3), 1 - 2e-3), v = j / nv;
    const p = f(u, v), a = f(u + e, v), b = f(u - e, v), c = f(u, v + e), d = f(u, v - e);
    const s = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], t = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
    let n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
    const l = Math.hypot(...n) || 1;
    pos.push(...p); nrm.push(n[0] / l, n[1] / l, n[2] / l);
  }
  const w = nv + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * w + j, b = a + w;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { pos, nrm, idx };
}
const PI = Math.PI, TAU = PI * 2, { sin, cos, abs, min, max, sqrt } = Math;

const SHAPES = {
  // unit ball
  ball: surface((u, v) => { const a = u * PI, b = v * TAU, s = sin(a); return [s * cos(b), s * sin(b), cos(a)]; }, 14, 20),
  // petal from the origin along +y, length 1, pointed tip, domed front
  petal: surface((u, v) => {
    const w = 0.34 * Math.pow(sin(PI * Math.pow(u, 0.72)), 0.85), b = -v * TAU;
    return [w * cos(b), u, 0.55 * w * sin(b) + 0.16 * sin(PI * u)];
  }, 12, 14),
  // drop hanging from the origin along -y, length 1, pointed top
  drop: surface((u, v) => {
    const a = u * PI, w = 0.46 * sin(a) * Math.pow(sin(a / 2), 1.1), b = v * TAU;
    return [w * cos(b), -(1 - cos(a)) / 2, 0.62 * w * sin(b)];
  }, 16, 18),
  // ring in the xy plane, radius 1
  ring: surface((u, v) => {
    const a = u * TAU, b = v * TAU, r = 1 + 0.16 * cos(b);
    return [r * cos(a), r * sin(a), 0.16 * sin(b)];
  }, 28, 8),
  // the half-moon body of the pendant: x -1..1, hanging from y = 0
  moon: surface((u, v) => {
    const x = -cos(u * PI), top = -0.1 * (1 - x * x), low = -0.72 * sqrt(max(0, 1 - x * x));
    const c = (top + low) / 2, h = (top - low) / 2, b = -v * TAU;
    return [x, c + h * cos(b), 0.17 * Math.pow(max(0, 1 - x * x), 0.4) * sin(b)];
  }, 40, 20),
};
const moonLow = (x) => -0.72 * sqrt(max(0, 1 - x * x));

/* ---------- the necklace ---------- */
// box: the sign-in form's place on the screen; mode: "wrap" (necklace hangs around the form),
// "above" (phones: above the name) or "side" (low, wide screens: beside the form).
function layout(W, H, box, mode) {
  const parts = { ball: [], petal: [], drop: [], ring: [], moon: [] };
  const glints = [];
  let cx = 0, depthTop = H / 2, depthLow = -H / 2;

  // axes: three column vectors; o: position; pivot/swing: what it dangles from; yaw: turns with the pendant
  const put = (shape, o, sx, sy, sz, angle, kind, opt = {}) => {
    const c = cos(angle), s = sin(angle), p = opt.pivot || o;
    const d = max(0, min(1.15, (depthTop - o[1]) / (depthTop - depthLow)));
    parts[shape].push(
      c * sx, s * sx, 0, o[0], -s * sy, c * sy, 0, o[1], 0, 0, sz, o[2],
      p[0], p[1], p[2], opt.pivot ? 1 : 0, kind, (o[0] * 0.021 + o[1] * 0.013) % TAU, d * d, opt.yaw || 0);
  };
  const ball = (o, r, kind = GOLD, opt) => put("ball", o, r, r, r, 0, kind, opt);
  const glint = (o, size, opt = {}) => glints.push(o[0], o[1], o[2], size, Math.random(), Math.random(), 0, opt.yaw || 0);

  const flower = (o, r, angle = 0, opt = {}) => {
    for (let i = 0; i < 8; i++) {
      const a = angle + (i * TAU) / 8;
      put("petal", [o[0] - sin(a) * r * 0.2, o[1] + cos(a) * r * 0.2, o[2]], r * 0.86, r * 0.82, r * 0.9, a, GOLD, opt);
    }
    put("ring", [o[0], o[1], o[2] + r * 0.2], r * 0.31, r * 0.31, r * 0.5, 0, GOLD, opt);
    put("ball", [o[0], o[1], o[2] + r * 0.2], r * 0.28, r * 0.28, r * 0.24, 0, RUBY, opt);
    glint([o[0] - r * 0.08, o[1] + r * 0.1, o[2] + r * 0.5], r * 1.1, opt);
  };
  // gold drop with a ruby in it and a bead under it, hanging from o
  const drop = (o, len, opt = {}) => {
    const q = Object.assign({ pivot: o }, opt), y = o[1] - len * 0.12;
    ball([o[0], o[1] - len * 0.04, o[2]], len * 0.09, GOLD, q);
    put("drop", [o[0], y, o[2]], len, len, len * 0.8, 0, GOLD, q);
    put("drop", [o[0], y - len * 0.3, o[2] + len * 0.13], len * 0.56, len * 0.58, len * 0.62, 0, RUBY, q);
    ball([o[0], y - len * 1.07, o[2]], len * 0.085, GOLD, q);
    if (len > 16) glint([o[0] - len * 0.06, y - len * 0.5, o[2] + len * 0.35], len * 0.75, opt);
  };

  // A strand hangs from (cx ± X, top) down to (cx, low). A larger p makes the bottom rounder.
  const strand = (X, top, low, p, step, each) => {
    const at = (x) => low + (top - low) * Math.pow(abs(x) / X, p);
    const pts = []; // x of each place, measured along the strand from its lowest point
    for (let x = 0, left = step, dx = 0.5; x < X && pts.length < 400; x += dx) {
      if (!pts.length) { pts.push(0); continue; }
      left -= Math.hypot(dx, at(x) - at(x - dx));
      if (left <= 0) { pts.push(x); left += step; }
    }
    pts.forEach((x, i) => {
      for (const s of i ? [-1, 1] : [1]) {
        const slope = Math.atan2(at(x + 1) - at(x), 1) * s;
        each([cx + s * x, at(x), 0], i, slope);
      }
    });
  };
  // big bead, small bead, big bead ... with something special every `every` beads
  const beads = (X, top, low, p, r, z, every, special, skip = 0) => {
    strand(X, top, low, p, r * 1.62, (o, i, slope) => {
      o[2] = z;
      if (i < skip) return;
      if (i % every === 0) { special(o, slope, i); return; }
      if (special.clear && (i % every === 1 || i % every === every - 1)) return;
      if (i % 2) ball(o, r * 0.62); else ball(o, r);
    });
  };

  const pendant = (o, w) => { // o: where it joins the strand, w: half its width
    const yaw = { yaw: 1 }, y = o[1] - w * 0.12, z = o[2];
    put("moon", [o[0], y, z], w, w, w, 0, GOLD, yaw);
    for (let i = -5; i <= 5; i++) { // rubies set in the half-moon
      const x = i / 6.2, yy = moonLow(x) * 0.66 - 0.03, r = w * (0.062 - 0.004 * abs(i));
      const q = [o[0] + x * w, y + yy * w, z + w * 0.15 * Math.pow(1 - x * x, 0.4)];
      ball(q, r, RUBY, yaw); put("ring", q, r * 1.12, r * 1.12, r * 1.6, 0, GOLD, yaw);
      if (i % 2 === 0) glint([q[0], q[1], q[2] + r], r * 3.4, yaw);
    }
    for (let i = 0; i <= 44; i++) { // rows of tiny beads along both edges
      const x = -cos((i / 44) * PI);
      ball([o[0] + x * w, y + moonLow(x) * w, z + w * 0.03], w * 0.036, GOLD, yaw);
      if (abs(x) < 0.94) ball([o[0] + x * w, y - 0.1 * (1 - x * x) * w, z + w * 0.05], w * 0.026, GOLD, yaw);
    }
    const n = 9; // drops along the lower edge, the longest in the middle
    for (let i = 0; i < n; i++) {
      const k = (i - (n - 1) / 2) / ((n - 1) / 2), x = k * 0.93, len = w * (0.5 - 0.24 * abs(k));
      drop([o[0] + x * w, y + moonLow(x) * w - w * 0.02, z], len, yaw);
    }
    flower([o[0], o[1], z + w * 0.2], w * 0.46, 0, yaw);
  };
  const PENDANT_H = 1.52; // height of the pendant below its joint, in half-widths

  const flowers = (r) => Object.assign((o, slope) => flower([o[0], o[1], o[2]], r, slope), { clear: true });
  const drops = (r, len) => (o) => { ball(o, r * 1.35); drop([o[0], o[1] - r * 1.1, o[2]], len); };

  if (mode === "wrap") {
    const top = H / 2 + 26, formLow = H / 2 - box.bottom, room = H - box.bottom;
    const w = max(40, min(124, room * 0.31)), r = max(5.4, min(12, w * 0.102));
    const low = -H / 2 + max(8, room * 0.05) + w * PENDANT_H; // where the pendant joins
    const X = min(W * 0.47, 860), need = box.width / 2 + 34;
    // the inner strand must clear the form's lower corners; p is solved from that
    const inLow = min(formLow - 20, low + w * 1.0), inX = X * 0.86;
    const fit = (x, l, y) => max(1.9, min(5, Math.log(max(0.02, (y - l) / (top - l))) / Math.log(min(0.92, x / inX))));
    depthLow = low;
    beads(inX, top, inLow, fit(need, inLow, formLow), r * 0.72, 4, 7, drops(r * 0.72, r * 3.1));
    beads(X, top, low, max(1.9, fit(need, inLow, formLow) * 0.94), r, 0, 9, flowers(r * 2.5), 3);
    pendant([cx, low, 4], w);
  } else {
    const side = mode === "side";
    const half = side ? box.left / 2 - 12 : W / 2;
    cx = side ? -W / 2 + box.left / 2 : 0;
    const room = side ? H - 14 : box.top - 14, top = H / 2 + 20;
    const w = max(34, min(120, min(room * 0.2, half * 0.42))), r = max(3.6, w * 0.088);
    const low = H / 2 - room + w * PENDANT_H, full = top - low, X = min(half * 0.98, full * 1.15);
    depthLow = low;
    beads(X * 0.52, top, top - full * 0.44, 2, r * 0.62, 6, 9, flowers(r * 1.5));
    beads(X * 0.78, top, top - full * 0.72, 2, r * 0.72, 3, 7, drops(r * 0.72, r * 2.9));
    beads(X, top, low, 2, r, 0, 9, flowers(r * 2.4), 3);
    pendant([cx, low, 4], w);
  }
  return { parts, glints, cx, low: depthLow };
}

/* ---------- shaders ---------- */
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow;`;

const PIECE_VS = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iX; layout(location=3) in vec4 iY; layout(location=4) in vec4 iZ;
layout(location=5) in vec4 iPivot; layout(location=6) in vec4 iInfo;
uniform mat4 uVP; uniform float uTime; uniform vec4 uSway; uniform vec2 uAxis;
out vec3 vP; out vec3 vN; flat out float vKind;
mat2 turn(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
void main(){
  mat3 A = mat3(iX.xyz, iY.xyz, iZ.xyz);
  vec3 p = A*aPos + vec3(iX.w, iY.w, iZ.w);
  vec3 n = mat3(cross(A[1],A[2]), cross(A[2],A[0]), cross(A[0],A[1]))*aNrm;
  if (iPivot.w > 0.) { // dangling drops
    mat2 z = turn(sin(uTime*2.2 + iInfo.y)*.035 + uSway.z), x = turn(sin(uTime*1.7 + iInfo.y*2.)*.06 + uSway.w);
    p -= iPivot.xyz; p.xy = z*p.xy; n.xy = z*n.xy; p.yz = x*p.yz; n.yz = x*n.yz; p += iPivot.xyz;
  }
  if (iInfo.w > 0.) { mat2 y = turn(uAxis.y); p.x -= uAxis.x; p.xz = y*p.xz; n.xz = y*n.xz; p.x += uAxis.x; }
  p.xz += uSway.xy*iInfo.z;
  vP = p; vN = n; vKind = iInfo.x;
  gl_Position = uVP*vec4(p, 1.);
}`;

const LIGHT = `
uniform sampler2DShadow uShadow; uniform mat4 uLightVP; uniform vec3 uKey; uniform float uTexel;
float lit(vec3 p, float blur){
  vec4 q = uLightVP*vec4(p, 1.); vec3 c = q.xyz/q.w*.5 + .5; float s = 0.;
  for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++)
    s += texture(uShadow, vec3(c.xy + (vec2(i, j) - 1.5)*uTexel*blur, c.z - .0012));
  return s/16.;
}
vec3 film(vec3 c){ c = c*(2.51*c + .03)/(c*(2.43*c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1./2.2)); }`;

const PIECE_FS = `${COMMON}
in vec3 vP; in vec3 vN; flat in float vKind; uniform vec3 uEye; out vec4 o;
${LIGHT}
// the room the gold reflects: a lamp that follows the pointer, a window, red cloth all around
vec3 room(vec3 d, float soft){
  vec3 c = mix(vec3(.17,.012,.02), vec3(.34,.2,.11), smoothstep(-.5, .9, d.y));
  c *= mix(.45, 1., smoothstep(-.2, .7, d.z));
  c += vec3(3.4,2.75,1.8)*smoothstep(.84 - soft, .985, dot(d, uKey));
  vec3 w = normalize(vec3(.82, .1, .5));
  float a = smoothstep(.20 + soft, .10, abs(dot(d, normalize(cross(w, vec3(0,1,0)))))) * smoothstep(.0, .25, dot(d, w));
  c += vec3(1.5,1.15,.8)*a*smoothstep(.75, .3, abs(d.y - .1));
  c += vec3(.8,.42,.2)*smoothstep(.45, .8, dot(d, normalize(vec3(-.35,-.8,.45))))*.5;
  return c;
}
void main(){
  vec3 n = normalize(vN), v = normalize(uEye - vP), r = reflect(-v, n), h = normalize(uKey + v);
  float nv = max(dot(n, v), 0.), nl = max(dot(n, uKey), 0.), s = lit(vP + n*1.5, 1.2);
  float hidden = mix(.38, 1., smoothstep(-.75, .55, n.z)); // darker where it turns to the cloth
  vec3 c;
  if (vKind < .5) {
    vec3 f0 = vec3(1., .60, .16), f = f0 + (1. - f0)*pow(1. - nv, 5.)*.6;
    c = room(r, .12)*f*mix(.5, 1., s)*hidden;
    c += f0*nl*s*.13 + mix(f, vec3(1.), .35)*pow(max(dot(n, h), 0.), 130.)*2.6*s;
  } else {
    // ruby: dark red glass, bright on the side away from the lamp, hard white highlight
    float through = pow(max(dot(n, normalize(vec3(-uKey.xy, .55))), 0.), 2.4);
    c = vec3(.16,.002,.012) + vec3(.82,.004,.022)*through*mix(.5, 1., s) + vec3(.22,.002,.012)*nl*s;
    float f = .06 + .94*pow(1. - nv, 5.);
    c = c*hidden + room(r, .03)*f*1.1 + vec3(1.,.95,.9)*pow(max(dot(n, h), 0.), 220.)*4.*s;
  }
  o = vec4(film(c), 1.);
}`;

const CLOTH = `
uniform vec2 uHalf; uniform float uCalm;
float folds(vec2 p){
  vec2 q = p/560.;
  float a = q.x*6.4 + q.y*1.1 + 1.1*sin(q.y*1.25 + q.x*.8) + .5*sin(q.x*2.3 - q.y*1.6 + 1.);
  float b = q.x*13.1 - q.y*2.6 + 1.6*sin(q.y*1.6 + q.x*1.1);
  float f = pow(.5 + .5*sin(a), 1.7)*74. + pow(.5 + .5*sin(b), 2.4)*15.;
  return (f - 50.)*mix(uCalm, 1., smoothstep(.2, 1.05, length(p/uHalf)));
}`;
const CLOTH_VS = `${COMMON}
layout(location=0) in vec2 aPos; uniform mat4 uVP; ${CLOTH} out vec3 vP;
void main(){ vec2 p = aPos*uHalf*1.35; vP = vec3(p, ${CLOTH_Z.toFixed(1)} + min(folds(p)*.6, 14.) - 12.); gl_Position = uVP*vec4(vP, 1.); }`;
const CLOTH_FS = `${COMMON}
in vec3 vP; uniform vec3 uEye; out vec4 o; ${CLOTH} ${LIGHT}
float hash(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x); }
void main(){
  vec2 p = vP.xy;
  float e = 1.5, hx = folds(p + vec2(e,0.)) - folds(p - vec2(e,0.)), hy = folds(p + vec2(0.,e)) - folds(p - vec2(0.,e));
  vec3 n = normalize(vec3(-hx, -hy, 2.*e*1.25)), v = normalize(uEye - vP);
  // running stitch around the edge, like the cover of a khata
  vec2 f = p + uEye.xy*32./uEye.z; // stays near the screen's edge when the camera moves
  vec2 b = abs(f) - (uHalf*(1. + 46./uEye.z) - 13.) + 16.; float d = length(max(b, 0.)) + min(max(b.x, b.y), 0.) - 16.;
  float along = b.x > b.y ? f.y : f.x, k = fract(along/21.);
  float thread = smoothstep(1.9, .9, abs(d))*smoothstep(.0, .07, k)*smoothstep(.64, .57, k);
  float pull = smoothstep(9., 0., abs(d))*.35;
  n = normalize(n - vec3(sign(p)*step(b.yx, b.xy)*sign(d)*pull, 0.)*(1. - thread));
  float nl = dot(n, uKey), s = lit(vP + vec3(0.,0.,1.), 3.4), nv = max(dot(n, v), 0.);
  float grain = .93 + .07*hash(floor(p*1.4)) + .035*sin(p.y*2.2)*sin(p.x*2.2);
  vec2 g = (p - uKey.xy*uHalf*.35)/(uHalf*vec2(1.15, 1.2)); float pool = exp(-dot(g, g)*1.15);
  vec3 c = vec3(.235,.0052,.017)*(.10 + 1.15*pow(max(nl*.72 + .28, 0.), 2.6)*mix(.2, 1., s))*grain;
  c += vec3(.42,.018,.045)*pow(1. - nv, 1.7)*(.25 + .75*s);            // velvet sheen on the folds
  c *= .16 + 1.05*pool;
  c = mix(c, vec3(.62,.42,.40)*(.3 + .7*max(nl, 0.))*mix(.3, 1., s)*(.35 + .8*pool), thread*.9);
  o = vec4(film(c), 1.);
}`;

const GLINT_VS = `${COMMON}
layout(location=0) in vec2 aPos; layout(location=1) in vec4 iPos; layout(location=2) in vec4 iRnd;
uniform mat4 uVP; uniform vec3 uKey; uniform vec4 uSway; uniform vec2 uAxis; uniform float uLow, uTop;
out vec2 vUV; out float vA;
void main(){
  vec3 p = iPos.xyz;
  if (iRnd.w > 0.) { float c = cos(uAxis.y), s = sin(uAxis.y); p.x -= uAxis.x; p.xz = mat2(c,s,-s,c)*p.xz; p.x += uAxis.x; }
  float d = clamp((uTop - p.y)/(uTop - uLow), 0., 1.15); p.xz += uSway.xy*d*d;
  // each stone flashes only when the lamp passes one particular angle
  vec2 a = uKey.xy - (iRnd.xy - .5)*vec2(1.1, .5) - vec2(0., .45);
  vA = exp(-dot(a, a)*150.); vUV = aPos;
  gl_Position = uVP*vec4(p, 1.); gl_Position.xy += (uVP*vec4(aPos*iPos.w*(.5 + vA), 0., 0.)).xy;
}`;
const GLINT_FS = `${COMMON}
in vec2 vUV; in float vA; out vec4 o;
void main(){ vec2 a = abs(vUV); float r = length(vUV);
  float star = max(exp(-a.x*26.)*exp(-a.y*3.6), exp(-a.y*26.)*exp(-a.x*3.6)) + exp(-r*r*46.);
  o = vec4(vec3(1.,.93,.78)*star*vA*smoothstep(1., .6, r), 0.); }`;

/* ---------- small matrix helpers (column-major) ---------- */
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function look(eye, up) { // towards (0,0,0)
  const z = norm(eye), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

/* ---------- running it ---------- */
// Returns { nudge, stop } or null when the device has no WebGL2.
export function startScene(canvas, box) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (!gl) return null;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const phone = matchMedia("(pointer: coarse)").matches;

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const piece = program(PIECE_VS, PIECE_FS), cloth = program(CLOTH_VS, CLOTH_FS), star = program(GLINT_VS, GLINT_FS);
  const caster = program(PIECE_VS, `${COMMON}\nvoid main(){}`);

  const buffer = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  const attribute = (i, size, stride, offset, each) => {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset); if (each) gl.vertexAttribDivisor(i, 1);
  };
  const meshes = {};
  for (const [name, g] of Object.entries(SHAPES)) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    buffer(gl.ARRAY_BUFFER, new Float32Array(g.pos)); attribute(0, 3, 0, 0);
    buffer(gl.ARRAY_BUFFER, new Float32Array(g.nrm)); attribute(1, 3, 0, 0);
    const inst = buffer(gl.ARRAY_BUFFER, new Float32Array(20));
    for (let i = 0; i < 5; i++) attribute(2 + i, 4, 80, i * 16, true);
    buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.idx));
    meshes[name] = { vao, inst, size: g.idx.length, count: 0 };
  }
  const clothVao = gl.createVertexArray(); gl.bindVertexArray(clothVao);
  const NX = 110, NY = 60, grid = [], cells = [];
  for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) grid.push((x / NX) * 2 - 1, (y / NY) * 2 - 1);
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const a = y * (NX + 1) + x, b = a + NX + 1; cells.push(a, a + 1, b, b, a + 1, b + 1); }
  buffer(gl.ARRAY_BUFFER, new Float32Array(grid)); attribute(0, 2, 0, 0);
  buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(cells));
  const starVao = gl.createVertexArray(); gl.bindVertexArray(starVao);
  buffer(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); attribute(0, 2, 0, 0);
  const starInst = buffer(gl.ARRAY_BUFFER, new Float32Array(8)); attribute(1, 4, 32, 0, true); attribute(2, 4, 32, 16, true);
  gl.bindVertexArray(null);

  const SHADOW = phone ? 1024 : 2048;
  const shadowTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const shadowFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  let W = 0, H = 0, D = 1, dpr = min(devicePixelRatio || 1, 2), view = null, stars = 0;
  function measure() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    const r = box.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    const b = { left: r.left - c.left, top: r.top - c.top + box.offsetParent.scrollTop, width: r.width };
    b.bottom = b.top + r.height;
    const mid = b.left + b.width / 2;
    const mode = mid > W * 0.58 ? "side" : W >= 720 && H - b.bottom > 120 ? "wrap" : "above";
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    D = max(1100, max(W, H) * 1.15);
    view = layout(W, H, b, mode);
    view.calm = mode === "wrap" ? 0.34 : 0.5; // flatter cloth behind the form
    for (const [name, m] of Object.entries(meshes)) {
      const data = new Float32Array(view.parts[name]);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); m.count = data.length / 20;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, starInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(view.glints), gl.STATIC_DRAW); stars = view.glints.length / 8;
  }

  /* pointer or phone tilt -> lamp and camera; the necklace follows like something heavy */
  const aim = { x: -0.25, y: 0.1, used: 0 }, now = { x: -0.25, y: 0.1 }, swing = { x: 34, v: 0 };
  const onPointer = (e) => { aim.x = (e.clientX / innerWidth) * 2 - 1; aim.y = 1 - (e.clientY / innerHeight) * 2; aim.used = performance.now(); };
  const onTilt = (e) => {
    if (e.gamma === null) return;
    aim.x = max(-1, min(1, e.gamma / 28)); aim.y = max(-1, min(1, (48 - e.beta) / 32)); aim.used = performance.now();
  };

  function draw(ms, dt) {
    if (!view || gl.isContextLost()) return;
    const t = ms / 1000;
    if (performance.now() - aim.used > 4000) { aim.x = sin(t * 0.42) * 0.75; aim.y = 0.15 + cos(t * 0.31) * 0.4; } // nobody is moving: the lamp wanders
    const k = 1 - Math.exp(-dt * 3.2), was = now.x;
    now.x += (aim.x - now.x) * k; now.y += (aim.y - now.y) * k;
    swing.v += (-swing.x * 9 - swing.v * 1.1 + (now.x - was) / max(dt, 0.004) * 60) * dt;
    swing.x = max(-46, min(46, swing.x + swing.v * dt));

    const key = norm([-0.12 + now.x * 0.62, 0.52 + now.y * 0.24, 0.8]);
    const eye = [now.x * D * 0.09, now.y * D * 0.06, D], f = (2 * D) / H, near = D * 0.3, far = D * 2;
    const proj = new Float32Array([(f * H) / W, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    const vp = mul(proj, look(eye, [0, 1, 0]));
    const R = Math.hypot(W, H) * 0.54, L = R * 1.4;
    const lightVP = mul(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / L, 0, 0, 0, -1, 1]), look(key.map((x) => x * L), [0, 1, 0]));
    const sway = [swing.x + sin(t * 0.9) * 2, sin(t * 0.7) * 3, -swing.v * 0.0016, sin(t * 0.8) * 0.02];
    const axis = [view.cx, now.x * 0.3 + swing.x * 0.006 + sin(t * 0.6) * 0.05];

    const pieces = (prog, matrix) => {
      gl.useProgram(prog.p); const u = prog.u;
      gl.uniformMatrix4fv(u.uVP, false, matrix); gl.uniform1f(u.uTime, t); gl.uniform4fv(u.uSway, sway); gl.uniform2fv(u.uAxis, axis);
      if (u.uShadow) light(u);
      for (const m of Object.values(meshes)) { gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.size, gl.UNSIGNED_SHORT, 0, m.count); }
    };
    const light = (u) => {
      gl.uniform1i(u.uShadow, 0); gl.uniformMatrix4fv(u.uLightVP, false, lightVP); gl.uniform3fv(u.uKey, key);
      gl.uniform1f(u.uTexel, 1 / SHADOW); gl.uniform3fv(u.uEye, eye);
    };

    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    pieces(caster, lightVP);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    pieces(piece, vp);
    gl.useProgram(cloth.p); light(cloth.u); gl.uniformMatrix4fv(cloth.u.uVP, false, vp);
    gl.uniform2f(cloth.u.uHalf, W / 2, H / 2); gl.uniform1f(cloth.u.uCalm, view.calm);
    gl.bindVertexArray(clothVao); gl.drawElements(gl.TRIANGLES, cells.length, gl.UNSIGNED_SHORT, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(star.p); const u = star.u;
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uKey, key); gl.uniform4fv(u.uSway, sway); gl.uniform2fv(u.uAxis, axis);
    gl.uniform1f(u.uLow, view.low); gl.uniform1f(u.uTop, H / 2);
    gl.bindVertexArray(starVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stars);
    gl.bindVertexArray(null);
  }

  let raf = 0, last = 0, stopped = false, frames = 0, spent = 0, frozen = still;
  const once = () => { swing.x = swing.v = 0; draw(2600, 0.016); };
  function frame(ms) {
    raf = 0;
    if (stopped) return;
    const dt = min((ms - (last || ms - 16)) / 1000, 0.05);
    // a slow phone gets fewer pixels first, and a still picture if that is not enough
    if (last && frames++ > 4) spent += ms - last;
    last = ms;
    if (frames === 40) {
      const avg = spent / 35;
      if (avg > 34 && dpr > 1) { dpr = 1; measure(); frames = spent = 0; }
      else if (avg > 60) { frozen = true; once(); return; }
    }
    draw(ms, dt);
    raf = requestAnimationFrame(frame);
  }
  const play = () => { if (!raf && !stopped && !frozen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const pause = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else play(); };
  const refit = () => { measure(); if (frozen) once(); };

  measure();
  const watch = new ResizeObserver(refit); watch.observe(canvas); watch.observe(box);
  document.addEventListener("visibilitychange", pause);
  if (!still) { addEventListener("pointermove", onPointer, { passive: true }); if (phone) addEventListener("deviceorientation", onTilt); }
  if (frozen) once(); else { draw(performance.now(), 0.016); play(); }

  return {
    nudge() { swing.v += 130; }, // a wrong password shakes the necklace
    stop() {
      stopped = true; cancelAnimationFrame(raf); watch.disconnect();
      document.removeEventListener("visibilitychange", pause);
      removeEventListener("pointermove", onPointer); removeEventListener("deviceorientation", onTilt);
      const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
    },
  };
}
