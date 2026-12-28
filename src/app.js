const $ = (id) => document.getElementById(id);
const ASPECTS = {
  '1:1': 'Square', '4:5': '4:5', '2:3': '2:3', '9:16': '9:16', '5:4': '5:4', '3:2': '3:2', '16:9': '16:9',
};
const ICON = {
  dice: '<svg viewBox="0 0 20 20"><rect x="3" y="3" width="14" height="14" rx="2.5"/><path d="M7 7h.01M13 13h.01M13 7h.01M7 13h.01M10 10h.01" stroke-width="2.4"/></svg>',
  lock: '<svg viewBox="0 0 20 20"><rect x="5" y="9" width="10" height="8" rx="1"/><path class="shackle" d="M7 9V6.5a3 3 0 0 1 6 0V9"/></svg>',
};

let state = { ...DEFAULTS };
let photo = null;            // canvas holding the loaded picture
const locks = new Set();
const rows = {};
const past = [];
let at = -1;

const canvas = $('view');
let renderer = null;

/* ---------- drawing ---------- */

let queued = false;
function redraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
}

const ratio = () => { const [w, h] = state.aspect.split(':').map(Number); return w / h; };

function pixels(long) {
  const a = ratio();
  return a >= 1 ? [long, Math.round(long / a)] : [Math.round(long * a), long];
}

function draw() {
  const box = $('stage').getBoundingClientRect();
  const pad = box.width < 600 ? 24 : 72;
  const a = ratio();
  const w = Math.max(60, Math.min(box.width - pad, (box.height - pad) * a));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${w / a}px`;
  if (!renderer) return;
  const long = Math.min(1600, Math.round(Math.max(w, w / a) * Math.min(devicePixelRatio || 1, 2)));
  renderer.render(state, ...pixels(long), 1024);
}

function start() {
  try {
    renderer = new Renderer(canvas);
    if (photo) renderer.setPhoto(photo);
    $('message').hidden = true;
  } catch (e) {
    console.error(e);
    renderer = null;
    canvas.hidden = true;
    $('message').hidden = false;
    $('message').textContent = `Blil can't draw here. ${e.message} Try a current desktop browser with hardware acceleration on.`;
  }
}
canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => { start(); redraw(); });

/* ---------- state, history, link ---------- */

function apply(changes, save = true) {
  Object.assign(state, changes);
  sync();
  redraw();
  if (save) commit();
}

function commit() {
  const snap = JSON.stringify(state);
  if (past[at] === snap) return;
  past.length = at + 1;
  past.push(snap);
  if (past.length > 300) past.shift();
  at = past.length - 1;
  afterHistory();
}

function travel(step) {
  if (!past[at + step]) return;
  at += step;
  state = JSON.parse(past[at]);
  sync();
  redraw();
  afterHistory();
}

function afterHistory() {
  $('undo').disabled = at <= 0;
  $('redo').disabled = at >= past.length - 1;
  // The address holds the whole picture, so a reload or a shared link brings it back.
  const q = new URLSearchParams();
  for (const k of Object.keys(DEFAULTS)) {
    const v = state[k];
    q.set(k, typeof v === 'number' ? String(+v.toFixed(3)) : v);
  }
  try { history.replaceState(null, '', `#${q}`); } catch { /* some file:// pages refuse */ }
}

function fromAddress() {
  const q = new URLSearchParams(location.hash.slice(1));
  if (!q.has('shapeSeed')) return false;
  for (const [k, d] of Object.entries(DEFAULTS)) {
    const v = q.get(k), c = CONTROLS[k];
    if (v === null) continue;
    if (typeof d === 'number') {
      const n = Number(v);
      if (Number.isFinite(n)) state[k] = c?.type === 'range' ? Math.min(c.max, Math.max(c.min, n)) : n;
    } else if (c && c.type === 'text') state[k] = v.slice(0, 300);
    else if (c && c.type === 'color' ? /^#[0-9a-f]{6}$/i.test(v) : Object.hasOwn(c ? c.options : ASPECTS, v)) {
      state[k] = v;
    }
  }
  return true;
}

function roll(ids) {
  const changes = {};
  for (const id of ids) {
    if (id === 'photo' && !photo) continue;
    Object.assign(changes, DICE[id](makeRng(newSeed())));
  }
  if (ids.length === 1 && ids[0] === 'type' && !hasWords(state)) Object.assign(changes, inventWords(makeRng(newSeed())));
  for (const k of locks) delete changes[k];
  // The same shapes only exist within the same scene.
  if (locks.has('shapeSeed')) delete changes.scene;
  // Faces and bodies only work when they are hard to make out.
  if (changes.soft < 0.24 && (changes.scene || state.scene) === 'figure') changes.soft += 0.17;
  apply(changes);
}

/* ---------- controls ---------- */

function build() {
  for (const g of GROUPS) {
    const el = document.createElement('details');
    el.open = true;
    el.innerHTML = `<summary>${g.label}</summary><div class="rows"></div>`;
    const body = el.querySelector('.rows');

    if (g.id === 'photo') {
      body.innerHTML = `<div class="photo-actions"><button type="button" id="add-photo">Add a picture</button>
        <button type="button" id="remove-photo" hidden>Remove</button></div><p class="note" id="photo-note"></p>`;
    }
    for (const c of g.controls) body.append(makeRow(c));
    if (g.id === 'type') {
      const invent = document.createElement('div');
      invent.className = 'photo-actions';
      invent.innerHTML = '<button type="button" id="invent">Invent words</button>';
      rows.words2.row.after(invent);
    }

    const dice = document.createElement('button');
    dice.type = 'button';
    dice.className = 'icon';
    dice.title = `Randomize ${g.label.toLowerCase()} only`;
    dice.setAttribute('aria-label', dice.title);
    dice.innerHTML = ICON.dice;
    dice.onclick = () => roll([g.id]);
    const wrap = document.createElement('div');
    wrap.className = 'group';
    wrap.append(el, dice);
    $('groups').append(wrap);
    if (g.id === 'photo') dice.id = 'photo-dice';
  }
}

function optionList({ options, group }) {
  const list = (entries) => entries.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  const all = Object.entries(options);
  if (!group) return list(all);
  return [...new Set(all.map(([v]) => group(v)))]
    .map((g) => `<optgroup label="${g}">${list(all.filter(([v]) => group(v) === g))}</optgroup>`).join('');
}

function makeRow(c) {
  const row = document.createElement('div');
  row.className = 'row';
  const id = `c-${c.key}`;
  if (c.type === 'text') {
    row.className = 'row words';
    row.innerHTML = `<label for="${id}">${c.label}</label><textarea id="${id}" rows="${c.rows}" maxlength="300" dir="auto" spellcheck="false"></textarea>`;
    const input = row.querySelector('textarea');
    input.addEventListener('input', () => apply({ [c.key]: input.value }, false));
    input.addEventListener('change', commit);
    rows[c.key] = { row, input, c };
    return row;
  }
  const field = c.type === 'select'
    ? `<select id="${id}">${optionList(c)}</select>`
    : c.type === 'color' ? `<input type="color" id="${id}">`
    : c.type === 'seed' ? `<button type="button" class="action" id="${id}" aria-label="${c.action}">${c.action}</button>`
      : `<input type="range" id="${id}" min="${c.min}" max="${c.max}" step="${c.step}"><output for="${id}"></output>`;
  row.innerHTML = `<label for="${id}">${c.label}</label>${field}
    <button type="button" class="icon" aria-pressed="false" aria-label="Lock ${c.label}" title="${c.lockTitle || 'Lock: Randomize leaves this alone'}">${ICON.lock}</button>`;
  const input = row.querySelector('input, select, .action');
  const read = () => (c.type === 'range' ? Number(input.value) : input.value);
  if (c.type === 'seed') input.onclick = () => apply({ [c.key]: newSeed() });
  else {
    input.addEventListener('input', () => apply({ [c.key]: read() }, false));
    input.addEventListener('change', () => apply({ [c.key]: read() }));
  }
  if (c.type === 'range') {
    row.querySelector('label').title = 'Double-click to reset';
    row.querySelector('label').ondblclick = () => apply({ [c.key]: DEFAULTS[c.key] });
  }
  const lock = row.querySelector('.icon');
  lock.onclick = () => {
    const on = !locks.has(c.key);
    locks[on ? 'add' : 'delete'](c.key);
    lock.setAttribute('aria-pressed', on);
  };
  rows[c.key] = { row, input, output: row.querySelector('output'), c };
  return row;
}

function sync() {
  for (const [k, { input, output, c }] of Object.entries(rows)) {
    if (c.type === 'seed') continue;
    if (c.type !== 'range') { if (input.value !== state[k]) input.value = state[k]; continue; }
    if (Number(input.value) !== state[k]) input.value = state[k];
    input.style.setProperty('--at', `${((state[k] - c.min) / (c.max - c.min)) * 100}%`);
    output.textContent = c.fmt(state[k]);
  }
  $('aspect').value = state.aspect;
  const words = hasWords(state);
  document.body.classList.toggle('has-type', words);
  for (const c of GROUPS.find((g) => g.id === 'type').controls) if (c.type !== 'text') rows[c.key].row.hidden = !words;
  document.documentElement.style.setProperty('--ink', state.inkA);
  document.documentElement.style.setProperty('--deep', state.shadow);
}

/* ---------- picture ---------- */

function showPhoto() {
  document.body.classList.toggle('has-photo', !!photo);
  $('add-photo').textContent = photo ? 'Replace picture' : 'Add a picture';
  $('remove-photo').hidden = !photo;
  $('photo-dice').hidden = !photo;
  $('photo-note').textContent = photo ? 'Drag the image to move the picture.' : 'Optional. You can also drop or paste one. It stays on this computer.';
  for (const c of GROUPS.find((g) => g.id === 'photo').controls) rows[c.key].row.hidden = !photo;
}

async function loadPhoto(file) {
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * s));
    c.height = Math.max(1, Math.round(bmp.height * s));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    photo = c;
    renderer?.setPhoto(c);
    showPhoto();
    status('');
    apply({ photoMix: locks.has('photoMix') ? state.photoMix : 1, photoZoom: 1, photoX: 0, photoY: 0 });
  } catch (e) {
    console.error(e);
    status(`Couldn't read ${file.name || 'that file'}. Try a JPEG, PNG or WebP.`);
  }
}

function removePhoto() {
  photo = null;
  renderer?.setPhoto(null);
  showPhoto();
  redraw();
}

function photoEvents() {
  $('add-photo').onclick = () => $('file').click();
  $('remove-photo').onclick = removePhoto;
  $('file').onchange = (e) => { loadPhoto(e.target.files[0]); e.target.value = ''; };

  const hasFile = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragover', (e) => { if (hasFile(e)) { e.preventDefault(); document.body.classList.add('dropping'); } });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
  addEventListener('drop', (e) => {
    if (!hasFile(e)) return;
    e.preventDefault();
    document.body.classList.remove('dropping');
    loadPhoto(e.dataTransfer.files[0]);
  });
  addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) loadPhoto(f);
  });

  // Dragging moves the words when it starts on them, otherwise the picture.
  const unitsPerPixel = () => 2 / Math.min(canvas.clientWidth, canvas.clientHeight);
  const onWords = (e) => {
    const at = renderer?.type.at;
    if (!at) return null;
    const r = canvas.getBoundingClientRect(), u = unitsPerPixel(), slack = 0.04;
    const x = (e.clientX - r.left - r.width / 2) * u, y = -(e.clientY - r.top - r.height / 2) * u;
    const [x0, y0, x1, y1] = at.box;
    return x > x0 - slack && x < x1 + slack && y > y0 - slack && y < y1 + slack ? at : null;
  };
  let from = null;
  canvas.addEventListener('pointerdown', (e) => {
    const words = onWords(e);
    if ((!photo && !words) || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
    from = { x: e.clientX, y: e.clientY, px: state.photoX, py: state.photoY, tx: state.typeX, ty: state.typeY, travel: words?.travel };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!from) { canvas.classList.toggle('over-words', !!onWords(e)); return; }
    const unit = unitsPerPixel();
    if (from.travel) {
      const fit = (v) => Math.min(1, Math.max(-1, v));
      apply({
        typeX: fit(from.tx + ((e.clientX - from.x) * unit) / from.travel[0]),
        typeY: fit(from.ty - ((e.clientY - from.y) * unit) / from.travel[1]),
      }, false);
      return;
    }
    const clamp = (v) => Math.min(2, Math.max(-2, v));
    apply({
      photoX: clamp(from.px + (e.clientX - from.x) * unit),
      photoY: clamp(from.py - (e.clientY - from.y) * unit),
    }, false);
  });
  const end = () => { if (from) { from = null; canvas.classList.remove('dragging'); commit(); } };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
}

/* ---------- export ---------- */

const status = (text) => { $('status').textContent = text; };

function renderBlob(long, type) {
  const [w, h] = pixels(Math.min(long, renderer.maxSize));
  renderer.render(state, w, h, 2048);
  // toBlob copies the canvas now, so the preview can be drawn again straight after.
  const done = new Promise((ok) => canvas.toBlob(ok, `image/${type}`, 0.94));
  const real = [renderer.gl.drawingBufferWidth, renderer.gl.drawingBufferHeight];
  draw();
  return done.then((blob) => ({ blob, w: real[0], h: real[1] }));
}

async function exportImage() {
  if (!renderer) return;
  const button = $('export');
  button.disabled = true;
  status('Exporting…');
  await new Promise((ok) => setTimeout(ok, 30));
  // Don't save the stand-in while the chosen typeface is still arriving.
  if (hasWords(state)) await Promise.race([loadFace(state.face, state.words + state.words2), new Promise((ok) => setTimeout(ok, 8000))]);
  try {
    const { blob, w, h } = await renderBlob(Number($('size').value), $('format').value);
    if (!blob) throw new Error('empty export');
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[blob.type];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `blil-${state.shapeSeed.toString(36)}-${state.lightSeed.toString(36)}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    status(`Exported ${a.download}, ${w} × ${h}`);
  } catch (e) {
    console.error(e);
    status('Export failed. Try a smaller size.');
    redraw();
  }
  button.disabled = false;
}

/* ---------- start ---------- */

build();
$('aspect').innerHTML = Object.entries(ASPECTS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
$('aspect').onchange = (e) => apply({ aspect: e.target.value });
$('randomize').onclick = () => roll(Object.keys(DICE));
$('invent').onclick = () => apply(inventWords(makeRng(newSeed())));
$('undo').onclick = () => travel(-1);
$('redo').onclick = () => travel(1);
$('export').onclick = exportImage;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'TEXTAREA') return;   // typing, with the field's own undo
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
    e.preventDefault();
    travel(key === 'y' || e.shiftKey ? 1 : -1);
  } else if (key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && e.target.tagName !== 'SELECT') {
    roll(Object.keys(DICE));
  }
});
onFaceReady = redraw;
photoEvents();
showPhoto();
start();
if (fromAddress()) { sync(); commit(); } else roll(Object.keys(DICE));
new ResizeObserver(redraw).observe($('stage'));
