// Every control, and how the dice treat it.

const pct = (v) => `${Math.round(v * 100)}`;
const deg = (v) => `${Math.round(v)}°`;
const signed = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
const slider = (key, label, min, max, fmt = pct, extra = {}) =>
  ({ key, label, min, max, fmt, step: max - min > 20 ? 1 : 0.01, type: 'range', ...extra });

const GROUPS = [
  {
    id: 'subject', label: 'Subject', controls: [
      { key: 'scene', label: 'Scene', type: 'select', options: SCENES, lockTitle: 'Lock: Randomize keeps this scene but draws new shapes' },
      { key: 'shapeSeed', label: 'Shapes', type: 'seed', action: 'New shapes', lockTitle: 'Lock: Randomize keeps this scene and these exact shapes' },
      slider('density', 'Density', 0, 1),
      slider('scale', 'Scale', 0.4, 2.5),
      slider('warp', 'Melt', 0, 1),
    ],
  },
  {
    id: 'photo', label: 'Picture', controls: [
      slider('photoMix', 'Picture over scene', 0, 1),
      slider('photoZoom', 'Zoom', 1, 4),
      slider('photoX', 'Left / right', -2, 2, signed),
      slider('photoY', 'Down / up', -2, 2, signed),
    ],
  },
  {
    id: 'type', label: 'Type', controls: [
      { key: 'words', label: 'Words', type: 'text', rows: 2 },
      { key: 'words2', label: 'Second line', type: 'text', rows: 1 },
      { key: 'face', label: 'Typeface', type: 'select', options: FACE_NAMES, group: (id) => FACES[id].group },
      { key: 'typeCase', label: 'Case', type: 'select', options: CASES },
      { key: 'layout', label: 'Layout', type: 'select', options: LAYOUTS },
      { key: 'typeColour', label: 'Colour', type: 'select', options: TYPE_COLOURS },
      slider('smear', 'Crisp / smeared', 0, 1),
      slider('typeGlow', 'Bleed', 0, 1),
      slider('typeOpacity', 'Opacity', 0.1, 1),
      slider('typeSize', 'Size', 0.1, 1.8),
      slider('size2', 'Second line size', 0.1, 1),
      slider('tracking', 'Letter spacing', -0.12, 1, signed),
      slider('leading', 'Line spacing', 0.6, 1.8),
      slider('typeX', 'Left / right', -1, 1, signed),
      slider('typeY', 'Down / up', -1, 1, signed),
      slider('turn', 'Turn', -90, 90, deg),
    ],
  },
  {
    id: 'motion', label: 'Motion', controls: [
      slider('length', 'Streak', 0, 1.6),
      slider('angle', 'Direction', -90, 90, deg),
      slider('curve', 'Curve', -1, 1, signed),
      slider('shake', 'Shake', 0, 1),
      slider('twist', 'Twist', -60, 60, deg),
      slider('zoom', 'Zoom burst', -0.8, 0.8, signed),
      slider('strobe', 'Strobe', 0, 1),
      slider('flash', 'Flash freeze', 0, 1),
    ],
  },
  {
    id: 'light', label: 'Light', controls: [
      slider('exposure', 'Exposure', -1.5, 3, (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`),
      slider('burn', 'Burning highlights', 0, 1),
      slider('soft', 'Blur', 0, 1),
      slider('glow', 'Glow', 0, 1),
      slider('haze', 'Haze', 0, 1),
      slider('fade', 'Washed out', 0, 1),
      slider('contrast', 'Contrast', 0.4, 1.8),
      slider('leak', 'Light leak', 0, 1),
      slider('edges', 'Edges, bleach / burn', -1, 1, signed),
    ],
  },
  {
    id: 'colour', label: 'Colour', controls: [
      { key: 'inkA', label: 'Colour 1', type: 'color' },
      { key: 'inkB', label: 'Colour 2', type: 'color' },
      { key: 'shadow', label: 'Shadow', type: 'color' },
      { key: 'paper', label: 'Highlight', type: 'color' },
      slider('split', 'Mono / duo', 0, 1),
      slider('drift', 'Colour slip', 0, 1),
    ],
  },
  {
    id: 'film', label: 'Film', controls: [
      slider('grain', 'Grain', 0, 1),
      slider('grainSize', 'Grain size', 1, 5, (v) => v.toFixed(1)),
    ],
  },
];

const CONTROLS = Object.fromEntries(GROUPS.flatMap((g) => g.controls.map((c) => [c.key, c])));

// What the type drawing depends on; everything else only changes how it is exposed.
const TYPE_KEYS = ['words', 'words2', 'face', 'typeCase', 'layout', 'typeSize', 'size2', 'tracking', 'leading', 'typeX', 'typeY', 'turn'];

const DEFAULTS = {
  aspect: '1:1',
  scene: 'guitar', density: 0.4, scale: 1, warp: 0.2, shapeSeed: 1,
  photoMix: 1, photoZoom: 1, photoX: 0, photoY: 0,
  words: '', words2: '', face: 'bold', typeCase: 'typed', layout: 'together', typeColour: 'auto',
  smear: 0.2, typeGlow: 0.2, typeOpacity: 1, typeSize: 0.6, size2: 0.35, tracking: 0, leading: 1,
  typeX: -1, typeY: -1, turn: 0,
  length: 0.3, angle: 0, curve: 0, shake: 0.2, twist: 0, zoom: 0, strobe: 0, flash: 0, motionSeed: 1,
  exposure: 0.6, burn: 0.4, soft: 0.2, glow: 0.3, haze: 0.2, fade: 0.3, contrast: 1, leak: 0, edges: 0, lightSeed: 1,
  inkA: '#e0457b', inkB: '#4a5fd0', shadow: '#3a0a24', paper: '#fff0f2', split: 0.5, drift: 0.1,
  grain: 0.3, grainSize: 1.5,
};

// Values are drawn together, as a photographer's accident would produce them,
// rather than each slider on its own.
const DICE = {
  subject(r) {
    return {
      shapeSeed: newSeed(),
      scene: r.weighted([['blobs', 4], ['guitar', 3], ['lights', 3], ['figure', 2.5], ['flowers', 2.5], ['stage', 2], ['cloth', 1.5]]),
      density: r.range(0.05, 0.95),
      scale: 2 ** r.range(-0.35, 0.8),
      warp: r.chance(0.3) ? r.range(0.35, 0.9) : r.range(0, 0.3),
    };
  },
  photo(r) {
    return {
      photoMix: r.chance(0.55) ? 1 : r.range(0.55, 0.95),
      photoZoom: r.chance(0.5) ? 1 : r.range(1, 2),
      photoX: 0, photoY: 0,
    };
  },
  // Style only: your words are never rolled away.
  type(r) {
    const layout = r.weighted([['together', 5], ['apart', 3], ['repeat', 1.2]]);
    // Mostly the web faces; the plain ones from this computer turn up now and then.
    const face = r.weighted(Object.keys(FACES).map((id) => [id, FACES[id].url ? 1 : 0.4]));
    const spread = r.chance(0.2);
    return {
      face, layout,
      typeCase: r.weighted([['typed', 2], ['lower', 3], ['upper', 1.5]]),
      typeColour: 'auto',
      smear: r.weighted([[0, 3], [r.range(0.08, 0.3), 4], [r.range(0.35, 0.8), 2]]),
      typeGlow: r.chance(0.6) ? r.range(0.1, 0.7) : 0,
      typeOpacity: r.chance(0.75) ? 1 : r.range(0.6, 0.9),
      typeSize: r.weighted([[r.range(0.22, 0.45), 3], [r.range(0.5, 1), 4], [r.range(1.05, 1.3), 0.7]]),
      size2: r.range(0.3, 0.65),
      tracking: spread ? r.range(0.25, 0.8) : r.range(-0.07, 0.03),
      leading: layout === 'repeat' ? r.range(0.75, 1.1) : r.range(0.85, 1.15),
      typeX: r.pick([-1, -1, 0, 0, 1, r.range(-1, 1)]),
      typeY: r.pick([-1, -1, 1, 1, 0, r.range(-1, 1)]),
      turn: r.weighted([[0, 7], [90, 0.8], [-90, 0.8], [Math.round(r.range(-14, 14)), 1]]),
    };
  },
  motion(r) {
    const m = {
      motionSeed: newSeed(),
      length: r.range(0, 0.08), angle: Math.round(r.range(-90, 90)), curve: 0, shake: r.range(0, 0.12),
      twist: 0, zoom: 0, strobe: r.chance(0.3) ? r.range(0.3, 1) : 0, flash: r.chance(0.35) ? r.range(0.08, 0.4) : 0,
    };
    switch (r.weighted([['streak', 5], ['arc', 3], ['shake', 3], ['spin', 1.5], ['burst', 1.2], ['still', 0.8]])) {
      case 'streak': m.length = r.range(0.3, 1.1); m.curve = r.range(-0.15, 0.15); break;
      case 'arc': m.length = r.range(0.35, 1.2); m.curve = r.range(0.3, 1) * r.sign(); break;
      case 'shake': m.shake = r.range(0.3, 1); m.length = r.range(0, 0.3); break;
      case 'spin': m.twist = Math.round(r.range(10, 38) * r.sign()); m.length = r.range(0, 0.3); break;
      case 'burst': m.zoom = r.range(0.2, 0.65) * r.sign(); m.twist = Math.round(r.range(-10, 10)); break;
    }
    return m;
  },
  light(r) {
    return {
      lightSeed: newSeed(),
      exposure: r.range(0.2, 1.5),
      burn: r.range(0.1, 1),
      soft: r.chance(0.2) ? r.range(0.4, 0.65) : r.range(0.05, 0.38),
      glow: r.range(0.1, 0.65),
      haze: r.range(0, 0.45),
      fade: r.range(0.25, 0.85),
      contrast: r.range(0.85, 1.2),
      leak: r.chance(0.35) ? r.range(0.2, 0.8) : 0,
      edges: r.chance(0.5) ? r.range(-0.5, 0.6) : 0,
    };
  },
  colour(r) {
    const hue = r.weighted([
      [r.range(-15, 18), 4.5],     // magenta, rose
      [r.range(22, 45), 2.5],    // red, orange
      [r.range(255, 290), 2],    // blue, violet
      [r.range(300, 340), 1.5],  // purple
      [r.range(195, 235), 1.2],  // cold cyan
      [r.range(60, 85), 0.35],    // sodium yellow
      [r.range(145, 175), 0.6],  // sea green
    ]);
    const mono = r.chance(0.38);
    const other = hue + (mono ? r.range(-18, 18) : r.range(65, 190) * r.sign());
    const chroma = r.chance(0.1) ? r.range(0.02, 0.07) : r.range(0.13, 0.25);
    const level = r.range(0.52, 0.68);
    return {
      inkA: oklch(level, chroma, hue),
      inkB: oklch(level + r.range(-0.08, 0.1), chroma * r.range(0.7, 1), other),
      shadow: oklch(r.range(0.2, 0.42), chroma * r.range(0.3, 0.6), r.chance(0.6) ? hue : other),
      paper: oklch(r.range(0.93, 0.985), r.range(0.01, 0.05), r.chance(0.6) ? hue : other),
      split: mono ? r.range(0, 0.35) : r.range(0.65, 1),
      drift: r.chance(0.5) ? r.range(0.1, 0.9) : r.range(0, 0.1),
    };
  },
  film(r) {
    return { grain: r.range(0.1, 0.48), grainSize: r.range(1, 2.8) };
  },
};
