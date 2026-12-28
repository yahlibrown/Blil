// Sets the words. Drawn white on black at output size; the renderer exposes it like light.

const FACES = {
  grotesk: { label: 'Grotesk', css: '400 100px "Helvetica Neue", Helvetica, Arial, sans-serif' },
  bold: { label: 'Grotesk bold', css: '700 100px "Helvetica Neue", Helvetica, Arial, sans-serif' },
  black: { label: 'Black', css: '900 100px "Arial Black", "Helvetica Neue", Arial, sans-serif' },
  narrow: { label: 'Condensed', css: '400 100px Impact, "Haettenschweiler", "Arial Narrow", sans-serif' },
  geometric: { label: 'Geometric', css: '400 100px "Century Gothic", Futura, "Avenir Next", "Trebuchet MS", sans-serif' },
  serif: { label: 'Serif', css: '400 100px "Times New Roman", Times, serif' },
  italic: { label: 'Serif italic', css: 'italic 400 100px Georgia, "Times New Roman", serif' },
  mono: { label: 'Typewriter', css: '400 100px "Courier New", Courier, monospace' },
};
const FACE_NAMES = Object.fromEntries(Object.entries(FACES).map(([k, f]) => [k, f.label]));
const CASES = { typed: 'As typed', lower: 'lower case', upper: 'UPPER CASE' };
const LAYOUTS = { together: 'Together', apart: 'Opposite ends', repeat: 'Repeated' };
const TYPE_COLOURS = { auto: 'Auto contrast', light: 'Highlight', dark: 'Shadow', inkA: 'Colour 1', inkB: 'Colour 2' };

const hasWords = (state) => !!(state.words.trim() || state.words2.trim());

// Draws into ctx, whose canvas covers the frame plus overscan.
// Returns the main block's box in frame units (y up), and how far it can travel.
function drawType(ctx, state, frame) {
  const { width, height } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const cased = (s) => (state.typeCase === 'upper' ? s.toUpperCase() : state.typeCase === 'lower' ? s.toLowerCase() : s);
  const split = (s) => cased(s.trim()).split('\n').filter((l) => l.trim());
  const css = FACES[state.face].css;
  // Everything is measured once at 100px and scaled.
  const setFont = (px) => {
    ctx.font = css.replace('100px', `${px}px`);
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${state.tracking * px}px`;
  };
  const measure = (text, scale) => {
    const strong = text.match(/[A-Za-z\u00c0-\u024f\u0370-\u05ff\u0600-\u08ff]/);
    const dir = strong && /[\u0590-\u08ff]/.test(strong[0]) ? 'rtl' : 'ltr';
    ctx.direction = dir;
    setFont(100);
    const m = ctx.measureText(text);
    const extra = 'letterSpacing' in ctx ? state.tracking * 100 : 0;
    return {
      text, scale, dir, extra: (extra / 100) * scale,
      w: Math.max(0.05, (m.width - extra) / 100) * scale,
      up: (m.actualBoundingBoxAscent / 100) * scale, down: (m.actualBoundingBoxDescent / 100) * scale,
    };
  };
  let first = split(state.words).map((l) => measure(l, 1));
  let second = split(state.words2).map((l) => measure(l, first.length ? state.size2 : 1));
  if (!first.length) { first = second; second = []; }

  // Stack lines; units are ems of the main line.
  const stack = (lines) => {
    let y = 0;
    lines.forEach((l, i) => {
      if (i) y += (l.scale === lines[i - 1].scale ? 1 : 1.1) * state.leading * Math.max(l.scale, lines[i - 1].scale * 0.45);
      l.y = y;
    });
    const top = lines[0].up, bottom = lines[lines.length - 1].y + lines[lines.length - 1].down;
    return { lines, top, w: Math.max(...lines.map((l) => l.w)), h: top + bottom };
  };
  const apart = state.layout === 'apart' && second.length;
  const main = stack(apart ? first : [...first, ...second]);
  const other = apart ? stack(second) : null;

  const margin = 0.13;
  const turn = (state.turn * Math.PI) / 180;
  const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
  const safe = frame.map((v) => 2 * v - 2 * margin);
  // Size 100 means the words just fill the frame, whichever way they are turned.
  const widest = Math.max(main.w, other ? other.w : 0);
  const em = state.typeSize * Math.min(
    safe[0] / (widest * c + main.h * s), safe[1] / (widest * s + main.h * c));

  const unit = width / (2 * frame[0] * OVERSCAN);
  const align = (state.typeX + 1) / 2;
  const place = (block, tx, ty) => {
    const bw = (block.w * c + block.h * s) * em, bh = (block.w * s + block.h * c) * em;
    const travel = [Math.max(0.2, Math.abs(safe[0] - bw)) / 2, Math.max(0.2, Math.abs(safe[1] - bh)) / 2];
    const x = tx * travel[0], y = ty * travel[1];
    return { x, y, travel, box: [x - bw / 2, y - bh / 2, x + bw / 2, y + bh / 2] };
  };
  const paint = (block, x, y, shift = 0) => {
    ctx.setTransform(1, 0, 0, 1, width / 2 + x * unit, height / 2 - y * unit);
    ctx.rotate(-turn);
    for (const l of block.lines) {
      ctx.direction = l.dir;
      setFont(em * unit * l.scale);
      // Right-to-left text carries its trailing letter space on the left.
      const lead = l.dir === 'rtl' ? l.extra : 0;
      ctx.fillText(l.text, (-block.w / 2 + (block.w - l.w) * align - lead) * em * unit,
        (-block.h / 2 + block.top + l.y + shift) * em * unit);
    }
  };

  const at = place(main, state.typeX, state.typeY);
  if (state.layout === 'repeat') {
    const last = main.lines[main.lines.length - 1];
    const pitch = Math.max(0.3, last.y + state.leading * Math.max(0.6, last.scale));
    const reach = Math.min(60, Math.ceil((2 * OVERSCAN * Math.hypot(...frame)) / (pitch * em)));
    for (let i = -reach; i <= reach; i++) paint(main, at.x, at.y, i * pitch);
    at.box = [at.box[0], -frame[1], at.box[2], frame[1]];
  } else paint(main, at.x, at.y);
  if (other) {
    const far = place(other, state.typeX, Math.abs(state.typeY) < 0.15 ? -1 : -Math.sign(state.typeY) * Math.max(0.5, Math.abs(state.typeY)));
    paint(other, far.x, far.y);
    at.box2 = far.box;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return at;
}

// Words for when you have none.
function inventWords(r) {
  const name = () => {
    const head = ['bl', 'l', 'v', 'sl', 'm', 'h', 'fl', 'd', 'n', 's', 'gl', 'w', 'th', 'r', ''];
    const mid = ['i', 'o', 'u', 'a', 'e', 'ee', 'oo', 'ai', 'ou'];
    const tail = ['l', 'm', 'n', 'sh', 'lla', 'ver', 'd', 'ss', 've', 'r', 'll', 'mer', 'ne'];
    let w = r.pick(head) + r.pick(mid) + r.pick(tail);
    if (w.length < 5 && r.chance(0.6)) w += r.pick(['a', 'ow', 'et', 'um', 'ia', 'en']);
    return w[0].toUpperCase() + w.slice(1);
  };
  const a = ['soft', 'slow', 'pale', 'sugar', 'velvet', 'half', 'late', 'pink', 'liquid', 'paper', 'warm', 'silver', 'distant', 'sleeping'];
  const b = ['static', 'weather', 'mouth', 'engine', 'summer', 'signal', 'halo', 'tremolo', 'motel', 'glare', 'snow', 'telephone', 'garden', 'ceiling'];
  const phrase = () => r.pick([
    () => `${r.pick(a)} ${r.pick(b)}`, () => `${r.pick(b)} for ${r.pick(b)}`, () => `the ${r.pick(a)} ${r.pick(b)}`, () => r.pick(b),
  ])();
  const lines = [name(), phrase()];
  return r.chance(0.25) ? { words: lines[1], words2: lines[0] } : { words: lines[0], words2: lines[1] };
}
