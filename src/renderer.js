// Runs the passes: backdrop -> shapes -> compose -> motion -> blurs -> grade.
// Everything is measured in frame units (short side of the picture = 2), so a preview
// and a large export are the same picture.

const OVERSCAN = 1.35;      // extra scene around the frame for the camera to move into
const PATH_SAMPLES = 96;

class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!gl) throw new Error('This browser has no WebGL2.');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('This graphics card cannot draw to float textures.');
    }
    this.gl = gl;
    const S = SHADERS;
    this.prog = {
      base: this.program(S.FULLSCREEN_VS, S.BASE_FS),
      prim: this.program(S.PRIM_VS, S.PRIM_FS),
      compose: this.program(S.FULLSCREEN_VS, S.COMPOSE_FS),
      motion: this.program(S.FULLSCREEN_VS, S.MOTION_FS),
      blur: this.program(S.FULLSCREEN_VS, S.BLUR_FS),
      grade: this.program(S.GRADE_VS, S.GRADE_FS),
    };
    this.emptyVao = gl.createVertexArray();
    this.primVao = gl.createVertexArray();
    this.primBuf = gl.createBuffer();
    gl.bindVertexArray(this.primVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.primBuf);
    [[0, 4, 0], [1, 4, 16], [2, 3, 32]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, PRIM_FLOATS * 4, off);
      gl.vertexAttribDivisor(loc, 1);
    });
    this.targets = {};
    this.photo = null;
    this.type = { ctx: document.createElement('canvas').getContext('2d', { willReadFrequently: true }), key: '', tex: null, at: null };
    this.maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
  }

  program(vs, fs) {
    const gl = this.gl;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(p));
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace('[0]', '')] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
    }
    return { p, u };
  }

  target(name, w, h) {
    const gl = this.gl;
    let t = this.targets[name];
    if (t && t.w === w && t.h === h) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    t = { w, h, tex: gl.createTexture(), fb: gl.createFramebuffer() };
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    return (this.targets[name] = t);
  }

  use(prog, out, uniforms) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fb : null);
    gl.viewport(0, 0, out ? out.w : this.canvas.width, out ? out.h : this.canvas.height);
    gl.useProgram(prog.p);
    let unit = 0;
    for (const [name, v] of Object.entries(uniforms)) {
      const u = prog.u[name];
      if (!u) continue;
      if (u.type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, v);
        gl.uniform1i(u.loc, unit++);
      } else if (u.type === gl.FLOAT) gl.uniform1f(u.loc, v);
      else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.loc, v);
      else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.loc, v);
      else gl.uniform4fv(u.loc, v);
    }
  }

  fill(prog, out, uniforms, mips) {
    const gl = this.gl;
    this.use(prog, out, uniforms);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (mips) this.mips(out);
    return out;
  }

  mips(t) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  // sigma in frame units
  blur(name, src, w, h, sigma, frame) {
    const step = (sigma * 3) / 16;
    const lod = Math.max(0, Math.log2((step / (2 * frame[0])) * src.w));
    const a = this.fill(this.prog.blur, this.target(name + 'H', w, h),
      { uTex: src.tex, uStep: [step / (2 * frame[0]), 0], uLod: lod }, true);
    const lod2 = Math.max(0, Math.log2((step / (2 * frame[1])) * h));
    return this.fill(this.prog.blur, this.target(name, w, h),
      { uTex: a.tex, uStep: [0, step / (2 * frame[1])], uLod: lod2 }, true);
  }

  setPhoto(source) {
    const gl = this.gl;
    if (this.photo) gl.deleteTexture(this.photo.tex);
    this.photo = null;
    if (!source) return;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    this.photo = { tex, aspect: source.width / source.height };
  }

  // Sets the words again only when something about them changed.
  setType(state, frame, w, h) {
    const gl = this.gl, ty = this.type;
    const { face, ready } = faceNow(state);
    const key = JSON.stringify([w, h, face, ready, ...TYPE_KEYS.map((k) => state[k])]);
    if (key === ty.key) return ty;
    const c = ty.ctx.canvas;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ty.at = drawType(ty.ctx, state, frame, face);
    if (!ty.tex) ty.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, ty.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    ty.key = key;
    return ty;
  }

  // The words get their own exposure along the same camera path, shortened by the smear setting.
  exposeType(state, frame, half, path, width, height, mw, mh, size) {
    if (!hasWords(state)) {
      this.type.at = null;
      this.type.key = '';
      return { uTypeMix: [0, 0, 0, 0], uTypeBox: [0, 0, 1, 1], uTypeBox2: [0, 0, 1, 1], uTypeTone: [1, -1], uTypeScale: [1, 1] };
    }
    const tw = Math.min(this.maxSize, Math.round(width * OVERSCAN)), th = Math.min(this.maxSize, Math.round(height * OVERSCAN));
    const ty = this.setType(state, frame, tw, th);
    const smear = state.smear;
    let sharp = ty.tex, scale = [1 / OVERSCAN, 1 / OVERSCAN];
    if (smear > 0) {
      const points = path.points.map((v, i) => (i % 4 === 3 ? v : v * smear));
      const step = (path.step * smear) / (2 * half[0]) * tw;
      const moved = this.fill(this.prog.motion, this.target('typeMove', mw, mh), {
        uTex: ty.tex, uPath: points, uHalf: half, uFrame: frame,
        uZoom: state.zoom * smear, uFlash: state.flash, uLod: Math.max(0, Math.log2(step)),
      }, true);
      sharp = this.blur('type', moved, mw, mh, 0.0008 + smear * (0.003 + state.soft * state.soft * 0.08), frame).tex;
      scale = [1, 1];
    }
    let halo = sharp;
    if (state.typeGlow > 0) {
      const [hw, hh] = size(320);
      const small = this.fill(this.prog.motion, this.target('typeSmall', hw, hh), {
        uTex: sharp, uPath: new Float32Array(PATH_SAMPLES * 4).fill(0).map((v, i) => (i % 4 === 3 ? 1 / PATH_SAMPLES : 0)),
        uHalf: smear > 0 ? frame : half, uFrame: frame, uZoom: 0, uFlash: 0,
        uLod: Math.max(0, Math.log2((smear > 0 ? mw : width) / hw)),
      }, true);
      halo = this.blur('typeHalo', small, hw, hh, 0.045, frame).tex;
    }
    const uv = (b) => b.map((v, i) => Math.min(1, Math.max(0, (v / frame[i % 2]) * 0.5 + 0.5)));
    const tone = { auto: [1, -1], light: [1, -1], dark: [0, -1], inkA: [0.46, 0], inkB: [0.46, 1] }[state.typeColour];
    return {
      uType: sharp, uTypeHalo: halo, uTypeScale: scale, uTypeTone: tone,
      uTypeMix: [state.typeOpacity, state.typeGlow, smear * 3, state.typeColour === 'auto' ? 1 : 0],
      uTypeBox: uv(ty.at.box), uTypeBox2: uv(ty.at.box2 || ty.at.box),
    };
  }

  // width/height: output pixels. detail: long side of the working textures.
  render(state, width, height, detail) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;

    const short = Math.min(width, height);
    const frame = [width / short, height / short];
    const half = frame.map((v) => v * OVERSCAN);
    const long = Math.max(width, height);
    const size = (n) => [Math.max(8, Math.round((width / long) * n)), Math.max(8, Math.round((height / long) * n))];
    const [sw, sh] = size(Math.min(detail * OVERSCAN, this.maxSize));
    const [mw, mh] = size(detail);

    const scene = buildScene(state, frame);
    const seed = scene.offset;
    const tintAng = scene.tintAngle;

    gl.disable(gl.BLEND);
    const draw = this.target('scene', sw, sh);
    this.fill(this.prog.base, draw, {
      uHalf: half, uSeed: seed, uBase: scene.base, uFold: scene.fold,
      uLightAng: scene.lightAngle, uTintAng: tintAng,
    });
    if (scene.count) {
      this.use(this.prog.prim, draw, { uHalf: half });
      gl.bindVertexArray(this.primVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.primBuf);
      gl.bufferData(gl.ARRAY_BUFFER, scene.prims, gl.DYNAMIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, scene.count);
      gl.disable(gl.BLEND);
    }
    this.mips(draw);

    const ph = this.photo;
    const pa = ph ? ph.aspect : 1;
    const cover = pa > frame[0] / frame[1] ? [frame[1] * pa, frame[1]] : [frame[0], frame[0] / pa];
    const comp = this.fill(this.prog.compose, this.target('comp', sw, sh), {
      uScene: draw.tex, uPhoto: ph ? ph.tex : draw.tex, uHalf: half, uSeed: seed,
      uPhotoHalf: cover.map((v) => v * state.photoZoom), uPhotoPos: [state.photoX, state.photoY],
      uWarp: state.warp, uPhotoMix: ph ? state.photoMix : 0, uBurn: state.burn, uTintAng: tintAng,
    }, true);

    const path = cameraPath(state);
    const move = this.fill(this.prog.motion, this.target('move', mw, mh), {
      uTex: comp.tex, uPath: path.points, uHalf: half, uFrame: frame,
      uZoom: state.zoom, uFlash: state.flash,
      uLod: Math.max(0, Math.log2((path.step / (2 * half[0])) * sw)),
    }, true);

    const soft = this.blur('soft', move, mw, mh, 0.002 + state.soft * state.soft * 0.11, frame);
    const glow = this.blur('glow', soft, ...size(320), 0.09, frame);
    const haze = this.blur('haze', glow, ...size(160), 0.32, frame);

    const type = this.exposeType(state, frame, half, path, width, height, mw, mh, size);

    const drift = state.drift * 0.07;
    this.fill(this.prog.grade, null, {
      uType: soft.tex, uTypeHalo: soft.tex, ...type,
      uSoft: soft.tex, uGlow: glow.tex, uHaze: haze.tex, uFrame: frame,
      uDrift: [(Math.cos(tintAng) * drift) / frame[0], (Math.sin(tintAng) * drift) / frame[1]],
      uShadow: hexToOklab(state.shadow), uInkA: hexToOklab(state.inkA),
      uInkB: hexToOklab(state.inkB), uPaper: hexToOklab(state.paper),
      uExposure: state.exposure, uContrast: state.contrast, uFade: state.fade,
      uGlowAmt: state.glow, uHazeAmt: state.haze, uSplit: state.split, uEdges: state.edges,
      uGrain: state.grain, uGrainSize: state.grainSize, uLeak: lightLeak(state, frame),
      uGrainSeed: (state.lightSeed % 997) + 0.5,
    });
  }
}
