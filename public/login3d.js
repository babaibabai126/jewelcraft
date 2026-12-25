// The login page: a gold necklace on red velvet, hung around the sign-in form.
import { startScene, kit, moonLow, GOLD, RUBY } from "/gold3d.js";

const { cos, max, min, abs, PI } = Math;

// box: the sign-in form's place on the screen; mode: "wrap" (necklace hangs around the form),
// "above" (phones: above the name) or "side" (low, wide screens: beside the form).
function layout(W, H, box, mode) {
  const PENDANT_H = 1.52; // height of the pendant below its joint, in half-widths
  const wrap = mode === "wrap", side = mode === "side";
  const cx = side ? -W / 2 + box.left / 2 : 0, half = side ? box.left / 2 - 12 : W / 2;
  const room = wrap ? H - box.bottom : side ? H - 14 : box.top - 14;
  const top = H / 2 + (wrap ? 26 : 20);
  const w = wrap ? max(40, min(124, room * 0.31)) : max(34, min(120, min(room * 0.2, half * 0.42)));
  // where the pendant joins
  const low = (wrap ? -H / 2 + max(8, room * 0.05) : H / 2 - room) + w * PENDANT_H;
  const k = kit(H / 2, low), { put, ball, glint, group, flower, drop } = k;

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
    const yaw = { group: group(cx, 0, 0) }, y = o[1] - w * 0.12, z = o[2];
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

  const flowers = (r) => Object.assign((o, slope) => flower([o[0], o[1], o[2]], r, slope), { clear: true });
  const drops = (r, len) => (o) => { ball(o, r * 1.35); drop([o[0], o[1] - r * 1.1, o[2]], len); };

  if (wrap) {
    const formLow = H / 2 - box.bottom, r = max(5.4, min(12, w * 0.102));
    const X = min(W * 0.47, 860), need = box.width / 2 + 34;
    // the inner strand must clear the form's lower corners; p is solved from that
    const inLow = min(formLow - 20, low + w * 1.0), inX = X * 0.86;
    const fit = (x, l, y) => max(1.9, min(5, Math.log(max(0.02, (y - l) / (top - l))) / Math.log(min(0.92, x / inX))));
    beads(inX, top, inLow, fit(need, inLow, formLow), r * 0.72, 4, 7, drops(r * 0.72, r * 3.1));
    beads(X, top, low, max(1.9, fit(need, inLow, formLow) * 0.94), r, 0, 9, flowers(r * 2.5), 3);
  } else {
    const r = max(3.6, w * 0.088), full = top - low, X = min(half * 0.98, full * 1.15);
    beads(X * 0.52, top, top - full * 0.44, 2, r * 0.62, 6, 9, flowers(r * 1.5));
    beads(X * 0.78, top, top - full * 0.72, 2, r * 0.72, 3, 7, drops(r * 0.72, r * 2.9));
    beads(X, top, low, 2, r, 0, 9, flowers(r * 2.4), 3);
  }
  pendant([0, low, 4], w);
  return Object.assign(k, { low, calm: wrap ? 0.34 : 0.5 }); // flatter cloth behind the form
}

// options: see startScene. Resolves to the running scene, or null without WebGL2.
export async function startLogin(canvas, form, options) {
  const scene = await startScene(canvas, Object.assign({
    compose(W, H) {
      const r = form.getBoundingClientRect(), c = canvas.getBoundingClientRect();
      const b = { left: r.left - c.left, top: r.top - c.top + form.offsetParent.scrollTop, width: r.width };
      b.bottom = b.top + r.height;
      const mid = b.left + b.width / 2;
      return layout(W, H, b, mid > W * 0.58 ? "side" : W >= 720 && H - b.bottom > 120 ? "wrap" : "above");
    },
    turns: (now, swing, t) => [0, now.x * 0.3 + swing.x * 0.006 + Math.sin(t * 0.6) * 0.05],
  }, options));
  if (scene) scene.show([form]);
  return scene;
}
