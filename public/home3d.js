// The dashboard's tray: the shop's own numbers as gold pieces on red velvet.
//   strand  gold beads = money received, dark beads = still to collect
//   coins   today's 22K and 24K rates
//   stages  gold bar -> ring being made -> finished ring -> gift box
// The page leaves an empty <i data-piece="..."> where each piece goes; this file reads those places.
import { startScene, kit, GOLD, RUBY, IVORY, BEAD, COIN22, COIN24, GEM } from "/gold3d.js";

const { sin, cos, PI, min, max, abs, round } = Math, TAU = PI * 2;

// Each piece is drawn around (0,0,0) of its own group g, about r = half its place's height.
const MAKE = {
  coin22: (k, r, g) => coin(k, r, g, COIN22),
  coin24: (k, r, g) => coin(k, r, g, COIN24),
  bar(k, r, g) { // three bars of raw gold
    const bar = (x, y, z, turn) => k.put("bar", [x, y, z], r * 0.8, r * 0.25, r * 0.34, turn, GOLD, { group: g });
    bar(0, -r * 0.3, -r * 0.38, 0); bar(r * 0.05, -r * 0.3, r * 0.36, 0); bar(-r * 0.04, r * 0.2, -r * 0.02, 0);
    k.glint([r * 0.5, r * 0.44, r * 0.24], r * 0.7, { group: g });
  },
  making(k, r, g) { // the ring is bent, its stone still waits
    ring(k, r, g, false);
    stone(k, [0, r * 0.86, 0], r * 0.3, g);
  },
  ring(k, r, g) {
    ring(k, r, g, true);
    stone(k, [0, r * 0.68, 0], r * 0.4, g);
  },
  box(k, r, g) {
    const o = { group: g }, w = r * 0.68, h = r * 0.38, y = -r * 0.32;
    k.put("box", [0, y, 0], w, h, w, 0, IVORY, o);
    k.put("box", [0, y + h + r * 0.1, 0], w * 1.07, r * 0.12, w * 1.07, 0, IVORY, o); // lid
    const thin = r * 0.11;
    k.put("box", [0, y, 0], thin, h * 1.01, w * 1.02, 0, GOLD, o); k.put("box", [0, y, 0], w * 1.02, h * 1.01, thin, 0, GOLD, o); // ribbon
    k.put("box", [0, y + h + r * 0.1, 0], thin, r * 0.135, w * 1.1, 0, GOLD, o); k.put("box", [0, y + h + r * 0.1, 0], w * 1.1, r * 0.135, thin, 0, GOLD, o);
    const top = y + h + r * 0.24;
    for (const s of [-1, 1]) { // bow
      k.put("ring", [s * r * 0.23, top + r * 0.15, 0], r * 0.24, r * 0.15, r * 0.34, s * 0.45, GOLD, o);
      k.put("ring", [s * r * 0.13, top + r * 0.05, r * 0.16], r * 0.17, r * 0.1, r * 0.3, s * 0.3, GOLD, o);
    }
    k.ball([0, top + r * 0.08, 0], r * 0.1, RUBY, o);
    k.glint([r * 0.02, top + r * 0.12, r * 0.12], r * 0.55, o);
  },
};
function coin(k, r, g, kind) {
  k.put("coin", [0, 0, 0], r * 0.94, r * 0.94, r * 0.7, 0, kind, { group: g });
  for (const [x, y] of [[-0.6, 0.62], [0.72, -0.44]]) k.glint([x * r * 0.94, y * r * 0.94, r * 0.12], r * 0.55, { group: g });
}
function ring(k, r, g, closed) {
  const o = { group: g }, y = -r * 0.26, R = r * 0.7;
  k.put("band", [0, y, 0], R, R, r * 0.78, 0, GOLD, o);
  k.put("ball", [0, y + R * 1.06, 0], r * 0.17, r * 0.1, r * 0.17, 0, GOLD, o); // seat of the stone
  for (let i = 0; i < 4; i++) { // claws, open until the stone is set
    const a = PI / 4 + (i * PI) / 2, out = r * (closed ? 0.27 : 0.25);
    k.put("ball", [cos(a) * out * 0.8, y + R * 1.06 + r * 0.12, sin(a) * out * 0.8], r * 0.045, r * 0.17, r * 0.045, closed ? 0 : -cos(a) * 0.5, GOLD, o);
  }
  if (closed) for (const s of [-1, 1]) for (let i = 1; i < 4; i++) { // small rubies down the shoulders
    const a = PI / 2 + s * (0.22 + i * 0.2);
    k.ball([cos(a) * R * 1.03, y + sin(a) * R * 1.03, 0], r * 0.062, RUBY, o);
  }
}
function stone(k, p, r, g) {
  k.put("gem", p, r, r, r, 0, GEM, { group: g });
  k.glint([p[0] - r * 0.2, p[1] + r * 0.4, p[2] + r * 0.7], r * 2.2, { group: g });
}

// Beads from left to right along a shallow curve, with a flower at each end.
function strand(k, at) {
  const r = max(4.6, min(8.5, at.h * 0.13)), X = at.w / 2 - r * 3, sag = at.h * 0.34, z = -14; // resting on the cloth
  const y = (x) => at.y + at.h * 0.2 - sag * (1 - (x / X) ** 2), pts = [];
  if (X < r * 3) return; // no room for even one bead
  let big = true;
  for (let x = -X + r * 2.6; x < X - r * 2.2;) {
    const s = big ? r : r * 0.62; pts.push([x, s]);
    x += (r + r * 0.62) / Math.hypot(1, (2 * sag * x) / (X * X)); big = !big;
  }
  const slip = (X - r * 2.6 - pts[pts.length - 1][0]) / 2; // the same gap at both ends
  pts.forEach(([x, s], i) => k.ball([at.x + x + slip, y(x + slip), z], s, BEAD, { t: (i + 0.5) / pts.length }));
  for (const s of [-1, 1]) k.flower([at.x + s * X, y(X), z], r * 2.3, 0);
}

function stamp() { // what is struck into the coins: 22K on the left half, 24K on the right
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d"); g.fillStyle = "#000"; g.fillRect(0, 0, 1024, 512); g.fillStyle = g.strokeStyle = "#fff";
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  ["22K", "24K"].forEach((name, i) => {
    const x = 256 + i * 512, y = 256;
    g.font = '400 158px "Rozha One", Georgia, serif'; g.fillText(name, x, y + 52);
    for (let n = 0; n < 40; n++) { const a = (n / 40) * TAU; g.beginPath(); g.arc(x + cos(a) * 188, y + sin(a) * 188, 6.5, 0, TAU); g.fill(); }
    for (const s of [-1, 1]) for (let n = -2; n <= 2; n++) { // leaves above and below the letters
      g.save(); g.translate(x + n * 30, y + s * (122 - abs(n) * 9)); g.rotate(n * 0.42 * s + (s > 0 ? PI : 0));
      g.beginPath(); g.moveTo(0, 20); g.quadraticCurveTo(-15, 2, 0, -24); g.quadraticCurveTo(15, 2, 0, 20); g.fill(); g.restore();
    }
  });
  return c;
}

// Keeps one canvas and moves it into each freshly drawn dashboard, so nothing flickers.
// still: one picture without movement.
export function createTray(still = false) {
  const canvas = document.createElement("canvas");
  canvas.className = "tray-3d"; canvas.setAttribute("aria-hidden", "true");
  let tray = null, scene = null, starting = null, order = [], spin = {}, seen = null, next = 0, turn = 0;
  const touch = matchMedia("(hover: none)").matches;

  const compose = (W, H) => {
    const c = canvas.getBoundingClientRect(), k = kit(-9e4, -9e5); // nothing here hangs loose, so no sway
    order = [];
    for (const el of tray.querySelectorAll("[data-piece]")) {
      const b = el.getBoundingClientRect(), name = el.dataset.piece;
      if (!b.width) continue;
      const at = { x: b.left - c.left + b.width / 2 - W / 2, y: H / 2 - (b.top - c.top + b.height / 2), w: b.width, h: b.height };
      if (name === "strand") { strand(k, at); continue; }
      const r = min(at.w, at.h) / 2, flat = name.startsWith("coin");
      MAKE[name](k, r, k.group(at.x, at.y, flat ? 2 : 8, { bar: 0.62, box: 0.46 }[name] || (flat ? 0 : 0.3)));
      order.push(name);
    }
    return Object.assign(k, { low: -9e5, calm: 0.3 });
  };
  const REST = { coin22: 0.16, coin24: -0.16, bar: 0.5, making: 0.55, ring: 0.5, box: 0.62 }; // how each piece is set down
  const turns = (now, swing, t, dt, gentle) => {
    // on a phone nothing hovers, so every few seconds another piece shows itself from all sides
    if (touch && !gentle && order.length && t > next) { if (next) spin[order[turn++ % order.length]].to += TAU; next = t + 3.6; }
    return [0, ...order.map((name, i) => {
      const s = spin[name] || (spin[name] = { now: 0, to: 0 });
      s.now += (s.to - s.now) * (1 - Math.exp(-dt * (touch ? 2.4 : 3.4)));
      return (REST[name] || 0) + now.x * 0.42 + sin(t * 0.55 + i * 1.3) * 0.1 + s.now;
    })];
  };
  const hover = (e) => { // the piece under the pointer turns once around
    const el = e.target.closest("[data-turn]");
    if (!el || (e.relatedTarget && el.contains(e.relatedTarget))) return;
    const s = spin[el.dataset.turn];
    if (s && s.to - s.now < 1) s.to += TAU;
  };

  return {
    canvas,
    // fill: share of all money that has been received, 0 to 1.
    // Resolves to true, to false without WebGL2, or to undefined when the page has moved on meanwhile.
    async mount(el, fill) {
      tray = el; tray.prepend(canvas); tray.addEventListener("pointerover", hover);
      const places = [...tray.querySelectorAll("[data-piece]")];
      if (!scene) {
        starting = starting || startScene(canvas, { compose, turns, still, stamp: stamp(), rest: 25, lost: () => { if (seen) seen.disconnect(); this.lost(); } });
        scene = await starting;
        if (!scene) return false;
        if (tray !== el) return undefined;
      }
      scene.fill(fill); scene.show(places);
      // no drawing while the tray is scrolled out of sight
      if (seen) seen.disconnect();
      let first = true;
      seen = new IntersectionObserver(([e]) => { if (first) { first = false; if (e.isIntersecting) return; } if (e.isIntersecting) scene.show(places); else scene.hide(); });
      seen.observe(tray);
      return true;
    },
    unmount() { if (seen) seen.disconnect(); if (scene) scene.hide(); tray = null; },
    stop() { this.unmount(); if (scene) scene.stop(); canvas.remove(); },
    info: () => (scene ? scene.info() : null),
    lost() {},
  };
}
