// Draws gold jewellery on red velvet in real 3D, with WebGL2 and no library.
// login3d.js hangs a necklace around the sign-in form; home3d.js lays out the dashboard's tray.
//
// Units are CSS pixels: x right, y up, z towards the viewer, (0,0,0) in the middle of the canvas,
// so pieces can be placed exactly where the page's own text leaves room for them.

// what a piece is made of; BEAD is gold or dark glass depending on how far a strand is filled
export const GOLD = 0, RUBY = 1, IVORY = 2, BEAD = 3, COIN22 = 4, COIN24 = 5, GEM = 6;
const CLOTH_Z = -34; // how far the cloth lies behind the necklace

/* ---------- shapes ---------- */
const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
// Builds a closed surface from f(u, v) -> [x, y, z], u and v in 0..1, normals pointing outwards.
// loop: u runs around in a circle, so its ends must meet exactly.
function surface(f, nu, nv, loop = false) {
  const pos = [], nrm = [], idx = [], e = 1e-3;
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = loop ? i / nu : Math.min(Math.max(i / nu, 2e-3), 1 - 2e-3), v = j / nv;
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
// Flat, sharp-edged shapes: each polygon keeps its own normal. puff bends them a little towards the
// corners, so a large flat side still catches the light like poured metal.
function facets(polys, puff = 0) {
  const pos = [], nrm = [], idx = [];
  for (const q of polys) {
    const [a, b, c] = q, s = [0, 1, 2].map((i) => b[i] - a[i]), t = [0, 1, 2].map((i) => c[i] - a[i]);
    let n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
    const l = Math.hypot(...n) || 1, mid = [0, 1, 2].map((i) => q.reduce((m, v) => m + v[i], 0) / q.length);
    const out = n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] >= 0 ? 1 : -1, at = pos.length / 3; // shapes surround (0,0,0)
    n = n.map((x) => (x / l) * out);
    q.forEach((v) => { pos.push(...v); nrm.push(...norm(n.map((x, i) => x + v[i] * puff))); });
    for (let i = 1; i < q.length - 1; i++) out > 0 ? idx.push(at, at + i, at + i + 1) : idx.push(at, at + i + 1, at + i);
  }
  return { pos, nrm, idx };
}
// Box of half-size 1 with bevelled edges; taper makes the top (y = 1) smaller, like a gold bar.
function bevelBox(bx, by, bz, taper = 0, puff = 0) {
  const P = (x, y, z) => { const k = 1 - (taper * (y + 1)) / 2; return [x * k, y, z * k]; }, polys = [];
  for (const s of [-1, 1]) {
    polys.push([[s, by - 1, bz - 1], [s, 1 - by, bz - 1], [s, 1 - by, 1 - bz], [s, by - 1, 1 - bz]]);
    polys.push([[bx - 1, s, bz - 1], [1 - bx, s, bz - 1], [1 - bx, s, 1 - bz], [bx - 1, s, 1 - bz]]);
    polys.push([[bx - 1, by - 1, s], [1 - bx, by - 1, s], [1 - bx, 1 - by, s], [bx - 1, 1 - by, s]]);
    for (const t of [-1, 1]) {
      polys.push([[s * (1 - bx), t, bz - 1], [s * (1 - bx), t, 1 - bz], [s, t * (1 - by), 1 - bz], [s, t * (1 - by), bz - 1]]);
      polys.push([[s * (1 - bx), by - 1, t], [s * (1 - bx), 1 - by, t], [s, 1 - by, t * (1 - bz)], [s, by - 1, t * (1 - bz)]]);
      polys.push([[bx - 1, s * (1 - by), t], [1 - bx, s * (1 - by), t], [1 - bx, s, t * (1 - bz)], [bx - 1, s, t * (1 - bz)]]);
      for (const w of [-1, 1]) polys.push([[s, t * (1 - by), w * (1 - bz)], [s * (1 - bx), t, w * (1 - bz)], [s * (1 - bx), t * (1 - by), w]]);
    }
  }
  return facets(polys.map((q) => q.map((v) => P(...v))), puff);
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
  // finger ring standing up: radius 1 in the xy plane, flat inside, rounded outside
  band: surface((u, v) => {
    const a = u * TAU, b = v * TAU, r = 0.93 + 0.12 * max(-0.45, cos(b));
    return [r * cos(a), r * sin(a), 0.19 * sin(b)];
  }, 48, 16, true),
  // coin of radius 1 facing the viewer, with a raised rim
  coin: surface((u, v) => {
    const P = [[0, 0.09], [0.4, 0.09], [0.8, 0.09], [0.84, 0.1], [0.87, 0.15], [0.96, 0.15], [1, 0.11], [1, -0.11], [0.96, -0.15], [0.87, -0.15], [0.84, -0.1], [0.8, -0.09], [0.4, -0.09], [0, -0.09]];
    const k = u * (P.length - 1), i = min(P.length - 2, Math.floor(k)), f = k - i, b = v * TAU;
    const r = P[i][0] + (P[i + 1][0] - P[i][0]) * f, z = P[i][1] + (P[i + 1][1] - P[i][1]) * f;
    return [r * cos(b), r * sin(b), z];
  }, 52, 44),
  // cut stone, table up (+y), widest part of radius 1 at y = 0
  gem: facets((() => {
    const ring = (r, y, off) => Array.from({ length: 8 }, (_, i) => { const a = ((i + off) * TAU) / 8; return [r * cos(a), y, r * sin(a)]; });
    const T = ring(0.56, 0.36, 0), M = ring(0.86, 0.2, 0.5), G = ring(1, 0, 0), L = ring(0.5, -0.42, 0.5), out = [T];
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8, h = (i + 7) % 8;
      out.push([T[i], T[j], M[i]], [T[i], M[i], G[i], M[h]], [G[i], M[i], G[j]], [G[i], G[j], L[i]], [G[i], L[i], [0, -0.82, 0], L[h]]);
    }
    return out;
  })()),
  box: bevelBox(0.07, 0.07, 0.07, 0, 0.1),
  bar: bevelBox(0.05, 0.14, 0.1, 0.26, 0.24),
};
export const moonLow = (x) => -0.72 * sqrt(max(0, 1 - x * x));

/* ---------- jeweller's kit ---------- */
// Collects the pieces of one picture. top/low: where sway starts and where it is full.
export function kit(top, low) {
  const parts = {}, glints = [], groups = [[0, 0, 0, 0]];
  for (const name of Object.keys(SHAPES)) parts[name] = [];

  // o: position (inside its group if it has one), sx/sy/sz: size, angle: turn in the picture plane.
  // opt: pivot = it dangles from there; group = turns with that group; t = place along a filling strand;
  //      flat = lies on its back (its y axis towards the viewer)
  const put = (shape, o, sx, sy, sz, angle, kind, opt = {}) => {
    const c = cos(angle), s = sin(angle), p = opt.pivot || o, g = opt.group || 0;
    const d = max(0, min(1.15, (top - o[1] - groups[g][1]) / (top - low)));
    const axes = opt.flat ? [c * sx, s * sx, 0, 0, 0, sy, s * sz, -c * sz, 0] : [c * sx, s * sx, 0, -s * sy, c * sy, 0, 0, 0, sz];
    parts[shape].push(
      axes[0], axes[1], axes[2], o[0], axes[3], axes[4], axes[5], o[1], axes[6], axes[7], axes[8], o[2],
      opt.t === undefined ? p[0] : opt.t, p[1], p[2], opt.pivot ? 1 : 0, kind, (o[0] * 0.021 + o[1] * 0.013) % TAU, d * d, g);
  };
  const ball = (o, r, kind = GOLD, opt) => put("ball", o, r, r, r, 0, kind, opt);
  const glint = (o, size, opt = {}) => glints.push(o[0], o[1], o[2], size, Math.random(), Math.random(), 0, opt.group || 0);
  // pieces that turn together about a vertical line through (x, y, z), tipped towards the viewer
  const group = (x, y, z, tilt = 0) => groups.push([x, y, z, tilt]) - 1;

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

  return { parts, glints, groups, put, ball, glint, group, flower, drop };
}

/* ---------- shaders ---------- */
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow;`;

const GROUPS = `
uniform vec4 uGroups[12]; uniform float uTurns[12];
mat2 turn(float a){ float c=cos(a), s=sin(a); return mat2(c,s,-s,c); }
vec3 inGroup(vec3 p, int g){ p.xz = turn(uTurns[g])*p.xz; p.yz = turn(uGroups[g].w)*p.yz; return p; }`;

const PIECE_VS = `${COMMON}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 iX; layout(location=3) in vec4 iY; layout(location=4) in vec4 iZ;
layout(location=5) in vec4 iPivot; layout(location=6) in vec4 iInfo;
uniform mat4 uVP; uniform float uTime; uniform vec4 uSway;
out vec3 vP; out vec3 vN; out vec3 vL; out vec3 vAx; out vec3 vAy; flat out float vKind; flat out float vT;
${GROUPS}
void main(){
  mat3 A = mat3(iX.xyz, iY.xyz, iZ.xyz);
  vec3 p = A*aPos + vec3(iX.w, iY.w, iZ.w);
  vec3 n = mat3(cross(A[1],A[2]), cross(A[2],A[0]), cross(A[0],A[1]))*aNrm;
  if (iPivot.w > 0.) { // dangling drops
    mat2 z = turn(sin(uTime*2.2 + iInfo.y)*.035 + uSway.z), x = turn(sin(uTime*1.7 + iInfo.y*2.)*.06 + uSway.w);
    p -= iPivot.xyz; p.xy = z*p.xy; n.xy = z*n.xy; p.yz = x*p.yz; n.yz = x*n.yz; p += iPivot.xyz;
  }
  vAx = normalize(A[0]); vAy = normalize(A[1]);
  int g = int(iInfo.w);
  if (g > 0) { p = inGroup(p, g) + uGroups[g].xyz; n = inGroup(n, g); vAx = inGroup(vAx, g); vAy = inGroup(vAy, g); }
  p.xz += uSway.xy*iInfo.z;
  vP = p; vN = n; vL = aPos; vKind = iInfo.x; vT = iPivot.x;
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
in vec3 vP; in vec3 vN; in vec3 vL; in vec3 vAx; in vec3 vAy; flat in float vKind; flat in float vT;
uniform vec3 uEye; uniform float uFill; uniform sampler2D uStamp; out vec4 o;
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
  vec3 n = normalize(vN), f0 = vec3(1., .60, .16);
  int kind = int(vKind + .5);
  if (kind == 4 || kind == 5) { // coin: the lettering is pressed into the normal
    f0 = kind == 4 ? vec3(1., .64, .22) : vec3(1., .54, .09);
    vec2 q = vL.xy*vec2(vL.z < 0. ? -1. : 1., 1.); float r = length(q), e = .012;
    if (r < .82) {
      vec2 u = vec2(q.x*.25 + (kind == 4 ? .25 : .75), .5 - q.y*.5);
      float x = textureLod(uStamp, u + vec2(e*.25, 0.), 1.2).r - textureLod(uStamp, u - vec2(e*.25, 0.), 1.2).r;
      float y = textureLod(uStamp, u - vec2(0., e*.5), 1.2).r - textureLod(uStamp, u + vec2(0., e*.5), 1.2).r;
      n = normalize(n - (normalize(vAx)*x*(vL.z < 0. ? -1. : 1.) + normalize(vAy)*y)*.95);
      f0 *= mix(.5, 1.15, textureLod(uStamp, u, 1.).r); // letters polished, field matt
    }
  }
  vec3 v = normalize(uEye - vP), r = reflect(-v, n), h = normalize(uKey + v);
  float nv = max(dot(n, v), 0.), nl = max(dot(n, uKey), 0.), s = lit(vP + n*1.5, 1.2);
  float hidden = mix(.38, 1., smoothstep(-.75, .55, n.z)); // darker where it turns to the cloth
  vec3 c;
  if (kind == 0 || kind == 4 || kind == 5 || (kind == 3 && vT <= uFill)) {
    vec3 f = f0 + (1. - f0)*pow(1. - nv, 5.)*.6;
    c = room(r, .12)*f*mix(.5, 1., s)*hidden;
    c += f0*nl*s*.13 + mix(f, vec3(1.), .35)*pow(max(dot(n, h), 0.), 130.)*2.6*s;
  } else if (kind == 2) { // ivory lacquer box
    c = vec3(.80,.60,.44)*(.13 + .95*nl*mix(.25, 1., s))*hidden + room(r, .2)*(.03 + .5*pow(1. - nv, 4.));
  } else if (kind == 3) { // not filled yet: dark glass
    c = vec3(.030,.001,.004) + vec3(.16,.002,.008)*pow(max(dot(n, normalize(vec3(-uKey.xy, .5))), 0.), 2.);
    c += room(r, .02)*(.035 + .5*pow(1. - nv, 5.)) + vec3(1.,.8,.75)*pow(max(dot(n, h), 0.), 160.)*.9*s;
  } else if (kind == 6) { // cut ruby: light broken up by the facets on its far side
    vec3 d = refract(-v, n, .57), q = vL + d*vec3(1.1, .9, 1.1);
    float a = fract(atan(q.z, q.x)*1.27 + .25), w = abs(a - .5)*2., t = fract(length(q.xz)*2.3 - d.y);
    float fire = pow(w, 3.)*.8 + pow(abs(t - .5)*2., 4.)*.55 + .5*pow(max(dot(reflect(d, vec3(0.,1.,0.)), uKey), 0.), 4.);
    c = mix(vec3(.10,.0,.008), vec3(1.05,.012,.045), clamp(fire, 0., 1.))*mix(.55, 1., s) + vec3(.5,.10,.10)*pow(w, 14.);
    c += room(r, .05)*(.07 + .9*pow(1. - nv, 5.)) + vec3(1.,.95,.9)*pow(max(dot(n, h), 0.), 90.)*2.*s;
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
uniform mat4 uVP; uniform vec3 uKey; uniform vec4 uSway; uniform float uLow, uTop; ${GROUPS}
out vec2 vUV; out float vA;
void main(){
  vec3 p = iPos.xyz;
  int g = int(iRnd.w); if (g > 0) p = inGroup(p, g) + uGroups[g].xyz;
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
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function look(eye, up) { // towards (0,0,0)
  const z = norm(eye), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

/* ---------- running it ---------- */
// scene.compose(W, H) returns a kit() with its pieces placed, plus { low, calm }.
// scene.turns(now, swing, t, dt) returns how far each group is turned (index 0 is not a group).
// scene.watch: elements whose size matters. scene.stamp: picture pressed into the coins.
// scene.rest: stop drawing after so many quiet seconds. scene.lost(): the graphics card dropped us.
// Returns the running scene, or null when the device has no WebGL2.
export function startScene(canvas, scene) {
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

  const stampTex = gl.createTexture();
  if (scene.stamp) {
    gl.bindTexture(gl.TEXTURE_2D, stampTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene.stamp);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  let W = 0, H = 0, D = 1, dpr = min(devicePixelRatio || 1, 2), view = null, stars = 0;
  function measure() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    D = max(1100, max(W, H) * 1.15);
    view = scene.compose(W, H);
    view.spots = new Float32Array(48); view.spots.set(view.groups.flat());
    for (const [name, m] of Object.entries(meshes)) {
      const data = new Float32Array(view.parts[name]);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.inst); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); m.count = data.length / 20;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, starInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(view.glints), gl.STATIC_DRAW); stars = view.glints.length / 8;
  }

  /* pointer or phone tilt -> lamp and camera; the necklace follows like something heavy */
  const aim = { x: -0.25, y: 0.1, used: 0 }, now = { x: -0.25, y: 0.1 }, swing = { x: 34, v: 0 }, fill = { now: 0, to: 0 };
  let stirred = performance.now(); // when somebody last touched anything
  const onPointer = (e) => { aim.x = (e.clientX / innerWidth) * 2 - 1; aim.y = 1 - (e.clientY / innerHeight) * 2; aim.used = performance.now(); wake(); };
  const onTilt = (e) => {
    if (e.gamma === null) return;
    const x = max(-1, min(1, e.gamma / 28)), y = max(-1, min(1, (48 - e.beta) / 32));
    if (abs(x - aim.x) + abs(y - aim.y) > 0.12) wake(); // a phone lying on the table is not being used
    aim.x = x; aim.y = y; aim.used = performance.now();
  };

  let raf = 0, last = 0, stopped = false, away = false, frames = 0, spent = 0, frozen = still;
  function draw(ms, dt) {
    if (!view || gl.isContextLost()) return;
    const t = ms / 1000;
    if (performance.now() - aim.used > 4000) { aim.x = sin(t * 0.42) * 0.75; aim.y = 0.15 + cos(t * 0.31) * 0.4; } // nobody is moving: the lamp wanders
    const k = 1 - Math.exp(-dt * 3.2), was = now.x;
    now.x += (aim.x - now.x) * k; now.y += (aim.y - now.y) * k;
    swing.v += (-swing.x * 9 - swing.v * 1.1 + (now.x - was) / max(dt, 0.004) * 60) * dt;
    swing.x = max(-46, min(46, swing.x + swing.v * dt));

    const key = norm([-0.12 + now.x * 0.62, 0.52 + now.y * 0.24, 0.8]);
    const eye = [now.x * min(D * 0.09, 95), now.y * min(D * 0.06, 70), D], f = (2 * D) / H, near = D * 0.3, far = D * 2;
    const proj = new Float32Array([(f * H) / W, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
    const vp = mul(proj, look(eye, [0, 1, 0]));
    const R = Math.hypot(W, H) * 0.54, L = R * 1.4;
    const lightVP = mul(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / L, 0, 0, 0, -1, 1]), look(key.map((x) => x * L), [0, 1, 0]));
    const sway = [swing.x + sin(t * 0.9) * 2, sin(t * 0.7) * 3, -swing.v * 0.0016, sin(t * 0.8) * 0.02];
    const turns = new Float32Array(12); turns.set(scene.turns(now, swing, t, dt));
    fill.now += (fill.to - fill.now) * (frozen ? 1 : 1 - Math.exp(-dt * 2.6));
    if (abs(fill.to - fill.now) < 0.002) fill.now = fill.to;

    const pieces = (prog, matrix) => {
      gl.useProgram(prog.p); const u = prog.u;
      gl.uniformMatrix4fv(u.uVP, false, matrix); gl.uniform1f(u.uTime, t); gl.uniform4fv(u.uSway, sway);
      gl.uniform4fv(u["uGroups[0]"], view.spots); gl.uniform1fv(u["uTurns[0]"], turns);
      if (u.uShadow) { light(u); gl.uniform1f(u.uFill, fill.now); gl.uniform1i(u.uStamp, 1); }
      for (const m of Object.values(meshes)) { gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.size, gl.UNSIGNED_SHORT, 0, m.count); }
    };
    const light = (u) => {
      gl.uniform1i(u.uShadow, 0); gl.uniformMatrix4fv(u.uLightVP, false, lightVP); gl.uniform3fv(u.uKey, key);
      gl.uniform1f(u.uTexel, 1 / SHADOW); gl.uniform3fv(u.uEye, eye);
    };

    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, stampTex);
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
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uKey, key); gl.uniform4fv(u.uSway, sway);
    gl.uniform4fv(u["uGroups[0]"], view.spots); gl.uniform1fv(u["uTurns[0]"], turns);
    gl.uniform1f(u.uLow, view.low); gl.uniform1f(u.uTop, H / 2);
    gl.bindVertexArray(starVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, stars);
    gl.bindVertexArray(null);
  }

    const once = () => { swing.x = swing.v = 0; draw(2600, 0.016); };
  function frame(ms) {
    raf = 0;
    if (stopped || away) return;
    if (scene.rest && performance.now() - stirred > scene.rest * 1000) return;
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
  const play = () => { if (!raf && !stopped && !away && !frozen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const wake = () => { stirred = performance.now(); play(); };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; };
  const pause = () => { if (document.hidden) halt(); else wake(); };
  const refit = () => { if (stopped || away) return; measure(); if (frozen) once(); else if (!raf) draw(performance.now(), 0.016); };
  const onLost = (e) => { if (stopped) return; e.preventDefault(); api.stop(); if (scene.lost) scene.lost(); };

  const watch = new ResizeObserver(refit);
  const api = {
    nudge() { swing.v += 130; wake(); }, // a wrong password shakes the necklace
    wake,
    // share of the BEAD strand that is gold, 0 to 1
    fill(x, quick) { fill.to = x; if (quick) fill.now = x; },
    // the canvas was moved into a freshly drawn page
    show(elements) {
      away = false; watch.disconnect(); [canvas, ...elements].forEach((el) => watch.observe(el));
      measure(); if (frozen) once(); else { draw(performance.now(), 0.016); wake(); }
    },
    hide() { away = true; halt(); watch.disconnect(); },
    stop() {
      stopped = true; halt(); watch.disconnect();
      document.removeEventListener("visibilitychange", pause); canvas.removeEventListener("webglcontextlost", onLost);
      removeEventListener("pointermove", onPointer); removeEventListener("pointerdown", wake); removeEventListener("deviceorientation", onTilt);
      const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
    },
  };
  document.addEventListener("visibilitychange", pause); canvas.addEventListener("webglcontextlost", onLost);
  addEventListener("pointerdown", wake, { passive: true });
  if (!still) { addEventListener("pointermove", onPointer, { passive: true }); if (phone) addEventListener("deviceorientation", onTilt); }
  api.show(scene.watch || []);
  return api;
}
