// What stands in front of the lens. Each scene places soft shapes; the exposure ruins them.

const PRIM_FLOATS = 11;
const TAU = Math.PI * 2;

const SCENES = {
  blobs: 'Random blobs',
  guitar: 'Guitar',
  lights: 'Lights',
  figure: 'Figure',
  flowers: 'Flowers',
  stage: 'Stage',
  cloth: 'Cloth',
};

function buildScene(state, frame) {
  const r = makeRng(state.shapeSeed);
  const out = [];
  const scene = {
    offset: [r.range(-90, 90), r.range(-90, 90)],
    lightAngle: r.range(0, TAU),
    tintAngle: r.range(0, TAU),
    base: [0.25, 0.4, 0.4, 0],
    fold: [r.range(0, TAU), r.range(3, 8), r.range(3, 9)],
  };
  // Shapes are placed in a local space, then moved by the scene's own framing.
  const xf = { x: 0, y: 0, rot: 0, s: state.scale };
  const put = (type, x, y, rot, len, rad, soft, light, tint, opt = {}) => {
    const c = Math.cos(xf.rot), s = Math.sin(xf.rot);
    out.push(
      xf.x + (x * c - y * s) * xf.s, xf.y + (x * s + y * c) * xf.s, rot + xf.rot, type,
      Math.max(len * xf.s, 0.001), Math.max(rad * xf.s, 0.002), Math.max(soft * xf.s, 0.003), opt.shade || 0,
      light, Math.min(1, Math.max(0, tint)), opt.add ? 1 : 0,
    );
  };
  const brush = {
    ellipse: (...a) => put(1, ...a),
    bar: (...a) => put(0, ...a),
    line(x0, y0, x1, y1, rad, soft, light, tint, opt) {
      put(0, (x0 + x1) / 2, (y0 + y1) / 2, Math.atan2(y1 - y0, x1 - x0),
        Math.hypot(x1 - x0, y1 - y0) / 2, rad, soft, light, tint, opt);
    },
  };
  DRAW[state.scene](r, brush, xf, scene, state.density, frame);
  scene.prims = new Float32Array(out);
  scene.count = out.length / PRIM_FLOATS;
  return scene;
}

const DRAW = {
  // No subject at all: a few masses of colour, each grown by a wandering chain of ellipses.
  blobs(r, b, xf, scene, density, frame) {
    const bright = r.chance(0.35);
    scene.base = [bright ? r.range(0.5, 1) : r.range(0.05, 0.3), r.range(0.2, 0.8), r.range(0.3, 1), 0];
    const [w, h] = frame;
    const layout = r.pick(['mass', 'scatter', 'band', 'ring']);
    const lean = r.range(0, TAU);
    const count = layout === 'mass' ? 1 + Math.round(density * 3) : 2 + Math.round(density * 7);
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) - 0.5 : 0;
      let x = r.range(-0.4, 0.4), y = r.range(-0.4, 0.4);
      if (layout === 'scatter') { x = r.range(-1, 1); y = r.range(-1, 1); }
      if (layout === 'band') { x = x * 0.6 + Math.cos(lean) * t * 2.2; y = y * 0.6 + Math.sin(lean) * t * 2.2; }
      if (layout === 'ring') { x = x * 0.4 + Math.cos(lean + t * TAU) * 0.75; y = y * 0.4 + Math.sin(lean + t * TAU) * 0.75; }
      x *= w / xf.s; y *= h / xf.s;
      const size = (layout === 'mass' ? r.range(0.35, 0.65) : r.range(0.12, 0.42));
      const soft = size * r.pick([0.08, 0.2, 0.5]);
      // The first mass always stands out from the backdrop; later ones may cut into it.
      const dark = i === 0 ? bright : r.chance(0.35);
      const light = dark ? r.range(0.01, 0.12) : r.range(0.6, 2.6);
      const tint = r.chance(0.5) ? r.range(0, 0.25) : r.range(0.75, 1);
      let heading = r.range(0, TAU);
      const links = r.int(3, 9);
      for (let j = 0; j < links; j++) {
        const s = size * r.range(0.45, 1.05);
        b.ellipse(x, y, heading, s * r.range(1, 1.7), s * r.range(0.55, 1), soft,
          light * r.range(0.75, 1.25), tint + r.range(-0.12, 0.12), { shade: r.range(-0.45, 0.45) });
        // Threads and flecks: fine detail for the shutter to drag out.
        for (let f = r.int(0, 2 + Math.round(density * 4)); f > 0; f--) {
          const fx = x + r.range(-1, 1) * s, fy = y + r.range(-0.8, 0.8) * s, fr = size * r.range(0.02, 0.07);
          b.bar(fx, fy, heading + r.range(-0.4, 0.4), r.chance(0.5) ? fr : s * r.range(0.2, 0.7), fr, fr * 0.7,
            r.chance(0.3) ? 0.02 : r.range(1.5, 7), r.chance(0.3) ? 1 - tint : tint);
        }
        heading += r.range(-1.1, 1.1);
        x += Math.cos(heading) * s * 0.75;
        y += Math.sin(heading) * s * 0.75;
      }
      // Sometimes a hot spot, which the shutter drags into a streak.
      if (r.chance(0.4)) b.ellipse(x, y, heading, size * 0.3, size * 0.12, size * 0.08, r.range(4, 9), tint, { add: true });
    }
  },

  guitar(r, b, xf, scene, density) {
    scene.base = [r.range(0.1, 0.4), r.range(0.2, 0.8), r.range(0.3, 0.9), r.chance(0.3) ? r.range(0.1, 0.3) : 0];
    xf.rot = r.range(-1.25, 1.25) + (r.chance(0.3) ? Math.PI : 0);
    xf.x = r.range(-0.35, 0.35);
    xf.y = r.range(-0.3, 0.3);
    const t = r.next() * 0.5;
    const body = r.range(0.5, 1.1);
    b.ellipse(-0.75, 0, 0, 0.75, 0.68, 0.06, body, t, { shade: 0.35 });
    b.ellipse(0.0, 0.05, 0, 0.6, 0.55, 0.06, body * 1.1, t + 0.1, { shade: 0.35 });
    b.ellipse(0.42, 0.42, 0.5, 0.36, 0.13, 0.05, body * 1.2, t, { shade: 0.3 });
    b.ellipse(0.4, -0.42, -0.5, 0.3, 0.12, 0.05, body, t, { shade: 0.3 });
    b.ellipse(-0.35, -0.28, 0.2, 0.5, 0.26, 0.03, r.range(1.0, 1.8), 1 - t);      // scratchplate
    b.bar(0.95, 0, 0, 1.25, 0.1, 0.02, r.range(0.05, 0.3), t + 0.3);               // neck
    b.bar(0.95, 0.1, 0, 1.25, 0.012, 0.01, 1.8, 0.7);
    for (let i = 0; i < 12; i++) b.line(0.45 + i * 0.15, -0.09, 0.45 + i * 0.15, 0.09, 0.006, 0.006, 1.6, 0.5);
    for (const x of [-0.75, -0.42, -0.08]) b.bar(x, 0, Math.PI / 2 + r.range(-0.2, 0.2), 0.13, 0.05, 0.015, 0.04, 0.5);
    b.bar(-1.02, 0, Math.PI / 2, 0.14, 0.04, 0.02, 3.2, 0.4);
    for (let i = 0; i < 6; i++) {
      const y = (i - 2.5) * 0.034;
      b.line(-1.05, y * 1.2, 2.2, y, 0.004 + i * 0.0007, 0.004, r.range(2.5, 6), r.next(), { add: true });
    }
    // The strumming hand, seen a few times if it is busy.
    const hands = 1 + Math.round(density * 2.4);
    for (let h = 0; h < hands; h++) {
      const x = r.range(-0.6, 0.2), y = r.range(-0.15, 0.3), a = r.range(-2.1, -1.1);
      const l = r.range(0.9, 1.7);
      b.line(x, y + 0.2, x + r.range(-0.7, -0.2), y + 1.4, 0.13, 0.05, l * 0.8, 1 - t, { shade: 0.4 });
      b.ellipse(x, y + 0.12, a, 0.2, 0.15, 0.04, l, 1 - t, { shade: 0.4 });
      for (let f = 0; f < 4; f++) {
        const fa = a + (f - 1.5) * 0.2;
        const fx = x + (f - 1.5) * 0.08;
        b.line(fx, y, fx + Math.cos(fa) * 0.26, y + Math.sin(fa) * 0.26, 0.036, 0.018, l * r.range(0.9, 1.3), 1 - t, { shade: 0.4 });
      }
    }
  },

  lights(r, b, xf, scene, density, frame) {
    scene.base = [r.range(0.015, 0.1), r.range(0.2, 0.7), 0.9, 0];
    const [w, h] = frame.map((v) => v * 1.25);
    const strings = Math.round(2 + density * 8);
    for (let i = 0; i < strings; i++) {
      const p = [0, 1, 2].map(() => [r.range(-w, w), r.range(-h, h)]);
      const n = r.int(4, 18);
      const tint = r.chance(0.5) ? r.range(0, 0.15) : r.range(0.85, 1);
      const size = 0.012 * 3 ** r.range(-0.3, 1.3);
      const level = r.range(3, 13);
      for (let j = 0; j < n; j++) {
        const t = (j + r.range(-0.2, 0.2)) / n, u = 1 - t;
        const x = u * u * p[0][0] + 2 * u * t * p[1][0] + t * t * p[2][0];
        const y = u * u * p[0][1] + 2 * u * t * p[1][1] + t * t * p[2][1];
        const s = size * r.range(0.6, 1.5);
        b.ellipse(x / xf.s, y / xf.s, 0, s, s, s * 0.5, level * r.range(0.3, 1.4), r.chance(0.12) ? 1 - tint : tint, { add: true });
      }
    }
    // Lamps far out of focus.
    const lamps = r.int(2, 4 + Math.round(density * 8));
    for (let i = 0; i < lamps; i++) {
      const s = r.range(0.1, 0.42);
      b.ellipse(r.range(-w, w) / xf.s, r.range(-h, h) / xf.s, 0, s, s, r.range(0.02, 0.1), r.range(0.08, 0.5), r.next(), { add: true });
    }
  },

  figure(r, b, xf, scene, density) {
    const dark = r.chance(0.35);
    scene.base = [dark ? r.range(0.08, 0.2) : r.range(0.6, 1.3), r.range(0.1, 0.6), r.range(0.2, 0.7), 0];
    const people = r.chance(density * 0.75) ? r.int(2, 3) : 1;
    const s0 = xf.s;
    for (let i = 0; i < people; i++) {
      xf.rot = r.range(-0.45, 0.45);
      const size = r.range(0.85, 1.45) * (people > 1 ? 0.75 : 1);
      xf.x = people > 1 ? (i - (people - 1) / 2) * 0.75 + r.range(-0.12, 0.12) : r.range(-0.35, 0.35);
      xf.y = r.range(-0.15, 0.4);
      xf.s = s0 * size;
      const t = r.next(), hair = r.range(0.01, 0.12), skin = r.range(1.0, 2.0);
      const long = r.chance(0.6), turn = r.range(-0.09, 0.09);
      b.ellipse(turn * -0.8, -0.05, 0, 0.36, long ? 0.62 : 0.42, 0.06, hair, 1 - t);
      b.ellipse(0, -1.15, 0, 0.8, 0.62, 0.07, r.range(0.1, 0.9), 1 - t, { shade: 0.5 });
      b.line(0, -0.25, 0, -0.65, 0.13, 0.04, skin * 0.75, t);
      b.ellipse(turn, 0, 0, 0.25, 0.35, 0.03, skin, t, { shade: 0.25 });
      b.ellipse(turn * 0.3, 0.29, r.range(-0.3, 0.3), 0.3, 0.13, 0.05, hair, 1 - t);
      for (const s of [-1, 1]) {
        b.ellipse(turn * 1.7 + s * 0.1, 0.055, s * 0.1, 0.07, 0.042, 0.04, 0.03, 0.5);
      }
      b.ellipse(turn * 1.9 + 0.03, -0.02, 1.5, 0.12, 0.03, 0.03, skin * 0.6, t);
      b.ellipse(turn * 1.7, -0.17, 0, 0.075, 0.034, 0.03, 0.15, t + 0.3);
      if (long) for (const s of [-1, 1]) {
        b.line(s * 0.27 + turn * 0.3, 0.2, s * r.range(0.27, 0.38), -0.7, 0.07, 0.04, hair, 1 - t);
      }
      if (r.chance(0.4)) {   // an arm raised to the face or the hair
        const s = r.sign();
        b.line(s * 0.85, -0.9, s * 0.62, -0.2, 0.1, 0.03, skin * 0.8, t, { shade: 0.4 });
        b.line(s * 0.62, -0.2, s * 0.24, 0.12, 0.075, 0.03, skin * 0.95, t, { shade: 0.4 });
      }
    }
  },

  flowers(r, b, xf, scene, density, frame) {
    scene.base = [r.range(0.04, 0.5), r.range(0.2, 0.7), r.range(0.4, 0.9), 0];
    const count = 1 + Math.round(density * 6);
    const s0 = xf.s;
    for (let i = 0; i < count; i++) {
      xf.s = s0 * (count === 1 ? r.range(1.1, 1.6) : r.range(0.45, 1.15));
      xf.x = r.range(-0.8, 0.8) * frame[0];
      xf.y = r.range(-0.8, 0.8) * frame[1];
      if (i === 0) { xf.x *= 0.45; xf.y *= 0.45; }
      xf.rot = r.range(0, TAU);
      b.line(0, 0, r.range(-0.4, 0.4), -2.2, 0.022, 0.015, 0.25, 0.9);
      const n = r.int(5, 11), t = r.next(), light = r.range(0.7, 1.8), wide = r.range(0.35, 0.6);
      for (let ring = 0; ring < 3; ring++) {
        const len = 0.42 * (1 - ring * 0.27);
        for (let j = 0; j < n; j++) {
          const a = ((j + ring * 0.5) / n) * TAU + r.range(-0.12, 0.12);
          b.ellipse(Math.cos(a) * len, Math.sin(a) * len * 0.85, a, len * r.range(0.85, 1.1), len * wide, 0.03,
            light * r.range(0.45, 1.25), t + ring * 0.2, { shade: r.range(0.3, 0.8) * r.sign() });
        }
      }
      b.ellipse(0, 0, 0, 0.09, 0.08, 0.04, r.chance(0.5) ? 0.04 : 4, 1 - t);
    }
  },

  stage(r, b, xf, scene, density, frame) {
    scene.base = [r.range(0.1, 0.35), r.range(0.2, 0.6), r.range(0.6, 1), 0];
    const [w, h] = frame;
    const beams = 2 + Math.round(density * 6);
    for (let i = 0; i < beams; i++) {
      const x = r.range(-w, w), t = r.next(), lean = r.range(-0.9, 0.9), l = r.range(0.3, 1.3);
      b.line(x / xf.s, (h * 1.1) / xf.s, (x + lean) / xf.s, (-h * 1.2) / xf.s, r.range(0.05, 0.2), 0.12, l, t, { add: true });
      b.ellipse(x / xf.s, (h * 0.95) / xf.s, 0, 0.07, 0.07, 0.03, 9, t, { add: true });
    }
    const players = 1 + Math.round(density * 3);
    const s0 = xf.s;
    for (let i = 0; i < players; i++) {
      xf.s = s0 * r.range(0.75, 1.25);
      xf.x = ((i + 0.5) / players - 0.5) * 1.7 * w + r.range(-0.2, 0.2);
      xf.y = r.range(-0.45, 0.0);
      xf.rot = r.range(-0.16, 0.16);
      const d = r.range(0.0, 0.05), a = r.range(0.15, 0.6) * r.sign();
      b.ellipse(0.02, 0.5, 0, 0.13, 0.16, 0.02, d, 0.5);
      b.ellipse(0, 0.0, 0, 0.23, 0.42, 0.03, d, 0.5);
      b.line(-0.1, -0.3, -0.18, -1.3, 0.1, 0.03, d, 0.5);
      b.line(0.1, -0.3, 0.2, -1.3, 0.1, 0.03, d, 0.5);
      b.line(-0.55, -0.12 - a * 0.5, 0.75, -0.08 + a, 0.03, 0.015, r.chance(0.5) ? 2.5 : d, 0.3);
      b.ellipse(-0.25, -0.14 - a * 0.25, a, 0.26, 0.17, 0.02, r.chance(0.5) ? r.range(1, 2.4) : d, r.next());
      b.line(-0.2, 0.28, -0.42, 0.0, 0.06, 0.02, d, 0.5);
      b.line(0.2, 0.28, 0.45, 0.05, 0.06, 0.02, d, 0.5);
    }
  },

  cloth(r, b, xf, scene, density, frame) {
    scene.base = [r.range(0.03, 0.25), r.range(0.1, 0.6), r.range(0.2, 0.8), r.range(0.7, 1.5)];
    scene.fold[1] = (2.5 + density * 11) / xf.s;
    scene.fold[2] = r.range(2, 11);
    const n = r.int(1, 4);
    for (let i = 0; i < n; i++) {
      const s = r.range(0.2, 0.6);
      b.ellipse((r.range(-1, 1) * frame[0]) / xf.s, (r.range(-1, 1) * frame[1]) / xf.s, r.range(0, TAU),
        s * r.range(1, 2.2), s, s * 0.6, r.range(0.3, 1.6), r.next(), { add: true });
    }
  },
};

// The path the camera takes while the shutter is open.
function cameraPath(state) {
  const r = makeRng(state.motionSeed);
  const n = PATH_SAMPLES;
  const angle = (state.angle * Math.PI) / 180;
  const waves = [1, 2, 3.3].map((f) => ({ f, a: r.range(0.5, 1) / f, p: r.range(0, TAU), q: r.range(0, TAU) }));
  const pulses = r.int(2, 5), phase = r.next();
  const pts = [];
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const heading = angle + state.curve * Math.PI * 1.5 * (t - 0.5);
    x += (Math.cos(heading) * state.length) / (n - 1);
    y += (Math.sin(heading) * state.length) / (n - 1);
    let sx = 0, sy = 0;
    for (const w of waves) {
      sx += w.a * Math.sin(w.f * TAU * t + w.p);
      sy += w.a * Math.sin(w.f * TAU * t + w.q);
    }
    const flash = (0.5 + 0.5 * Math.cos(TAU * (pulses * t + phase))) ** 10 * 5;
    pts.push([x + sx * state.shake * 0.16, y + sy * state.shake * 0.16,
      ((state.twist * Math.PI) / 180) * (t - 0.5), 1 + (flash - 1) * state.strobe]);
  }
  const mean = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / n);
  const total = pts.reduce((s, p) => s + p[3], 0);
  let travel = 0;
  for (let i = 1; i < n; i++) travel += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  travel += (Math.abs(state.twist) * Math.PI) / 180 + Math.abs(state.zoom);
  const points = new Float32Array(n * 4);
  pts.forEach((p, i) => points.set([p[0] - mean[0], p[1] - mean[1], p[2], p[3] / total], i * 4));
  return { points, step: travel / (n - 1) };
}

function lightLeak(state, frame) {
  const r = makeRng(state.lightSeed);
  const a = r.range(0, TAU);
  return [Math.cos(a) * frame[0] * 1.15, Math.sin(a) * frame[1] * 1.15, r.next(), state.leak];
}
