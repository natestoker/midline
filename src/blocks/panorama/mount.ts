// The 360-degree picture viewer: a picture wrapped around the learner (an
// equirectangular photo, twice as wide as it is high), looked around by
// dragging, with the arrow keys or with the buttons, with pins that open a
// popup. Plain DOM and WebGL.
//
// mountPanorama must stay self-contained (no imports, nothing from outside
// its own body): a course saved to Storyline carries its source text in a web
// object, so the page there runs this same code.

export interface PanoramaPin { id: string; yaw: number; pitch: number; title: string; body: string; slide?: string }
export interface PanoramaView { yaw: number; pitch: number; fov: number }
export interface PanoramaConfig {
  src: string;
  alt: string;
  view: PanoramaView;
  pins: PanoramaPin[];
  zoom: boolean;       // the learner can zoom
  spin: boolean;       // turns slowly until first touched
  controls: boolean;   // the buttons in the corner
  pinColor: string;
  pinText: string;
  seen: string[];
  reduced: boolean;    // reduce motion: no spin and no glide
}
export interface PanoramaHooks {
  onSeen?: (id: string, seen: string[]) => void;
  onSlide?: (slide: string) => void;
  onPick?: (at: { yaw: number; pitch: number }) => void; // editing: a click on the picture
  onReady?: () => void;
}
export interface PanoramaHandle {
  view: () => PanoramaView;
  look: (v: Partial<PanoramaView>) => void;
  still: () => string;  // what is on screen, as a data URL
  destroy: () => void;
}

export const PANORAMA_CSS = `
.pano{position:relative;width:100%;height:100%;overflow:hidden;background:#20262b;font-family:"Segoe UI",system-ui,sans-serif;border-radius:inherit}
.pano-stage{position:absolute;inset:0;cursor:grab;touch-action:none}.pano-stage:active{cursor:grabbing}
.pano-stage:focus-visible{outline:3px solid #2f80ed;outline-offset:-3px}
.pano-stage canvas,.pano-stage img{display:block;width:100%;height:100%}
.pano-pin{position:absolute;transform:translate(-50%,-50%);width:34px;height:34px;padding:0;border-radius:50%;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 15px/1 "Segoe UI",system-ui,sans-serif;cursor:pointer}
.pano-pin.away{opacity:0;pointer-events:none}
.pano-pin.seen::after{content:"";position:absolute;right:-5px;top:-5px;width:12px;height:12px;border-radius:50%;background:#1c7c3c;border:2px solid #fff}
.pano-pin:focus-visible{outline:3px solid #1a1a1a;outline-offset:2px;box-shadow:0 0 0 5px #fff}
.pano-pop{position:absolute;left:12px;bottom:12px;max-width:min(340px,calc(100% - 24px));max-height:calc(100% - 24px);overflow:auto;box-sizing:border-box;padding:12px 14px;border-radius:10px;background:#fff;color:#1c211d;box-shadow:0 6px 24px rgba(0,0,0,.3);font-size:15px;line-height:1.4}
.pano-pop[hidden]{display:none}.pano-pop p{margin:6px 0 0;white-space:pre-wrap}
.pano-pop .pano-head{display:flex;justify-content:space-between;align-items:start;gap:10px}
.pano-close{border:0;background:none;color:inherit;font-size:20px;line-height:1;padding:2px 6px;cursor:pointer}
.pano-tools{position:absolute;right:10px;bottom:10px;display:flex;gap:6px}
.pano-tools button{width:32px;height:32px;padding:0;border:0;border-radius:8px;background:rgba(255,255,255,.92);color:#1c211d;box-shadow:0 1px 4px rgba(0,0,0,.3);font:600 17px/1 "Segoe UI",system-ui,sans-serif;cursor:pointer}
.pano-tools button:focus-visible,.pano-close:focus-visible{outline:3px solid #2f80ed;outline-offset:1px}
.pano-msg{position:absolute;inset:0;display:grid;place-items:center;padding:16px;text-align:center;color:#fff;font-size:15px}
`;

export function mountPanorama(root: HTMLElement, c: PanoramaConfig, hooks: PanoramaHooks = {}): PanoramaHandle {
  const doc = root.ownerDocument;
  const RAD = Math.PI / 180;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, into?: HTMLElement): HTMLElementTagNameMap[K] => {
    const n = doc.createElement(tag);
    n.className = cls;
    if (into) into.appendChild(n);
    return n;
  };
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const turn = (v: number) => ((((v + 180) % 360) + 360) % 360) - 180;

  const box = el('div', 'pano', root);
  const stage = el('div', 'pano-stage', box);
  stage.tabIndex = 0;
  stage.setAttribute('role', 'application');
  stage.setAttribute('aria-roledescription', '360-degree picture');
  stage.setAttribute('aria-label', (c.alt || '360-degree picture') + '. Arrow keys look around' + (c.zoom ? ', plus and minus zoom' : '') + ', Home goes back to the start.');
  const pinLayer = el('div', 'pano-pins', box);
  const pop = el('div', 'pano-pop', box);
  pop.setAttribute('role', 'dialog');
  pop.hidden = true;
  const head = el('div', 'pano-head', pop);
  const popTitle = el('b', '', head);
  const popClose = el('button', 'pano-close', head);
  popClose.type = 'button';
  popClose.setAttribute('aria-label', 'Close');
  popClose.textContent = '\u00d7';
  const popBody = el('p', '', pop);
  const msg = el('div', 'pano-msg', box);
  msg.textContent = 'Loading the picture...';

  let view: PanoramaView = { yaw: turn(c.view.yaw), pitch: clamp(c.view.pitch, -85, 85), fov: clamp(c.view.fov, 30, 100) };
  let gone = false;
  let frame = 0;
  let spinning = c.spin && !c.reduced;
  let glide: { from: PanoramaView; to: PanoramaView; at: number } | null = null;
  let openId: string | null = null;
  const seen = c.seen.slice();

  // ---- drawing ----
  const canvas = el('canvas', '');
  const gl = (canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false }) as WebGLRenderingContext | null);
  let ready = false;
  let lost = false; // the picture didn't load: the pins still open
  let flat: HTMLImageElement | null = null;
  let uView: WebGLUniformLocation | null = null;
  let uSpan: WebGLUniformLocation | null = null;
  const start = (img: HTMLImageElement) => {
    if (gone) return;
    msg.remove();
    if (!gl) {
      // No WebGL: the whole picture, flat, with the pins where they belong.
      flat = img;
      img.alt = '';
      img.className = 'pano-flat';
      stage.appendChild(img);
      ready = true;
      hooks.onReady?.();
      draw();
      return;
    }
    stage.appendChild(canvas);
    const shader = (kind: number, src: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 a;uniform vec2 s;'
      + 'void main(){vec3 d=normalize(vec3(v*s,-1.));float c=cos(a.y),n=sin(a.y);d=vec3(d.x,d.y*c-d.z*n,d.y*n+d.z*c);'
      + 'float o=atan(d.x,-d.z)+a.x;gl_FragColor=vec4(texture2D(t,vec2(fract(o/6.2831853+.5),.5-asin(clamp(d.y,-1.,1.))/3.1415927)).rgb,1.);}'));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    uView = gl.getUniformLocation(prog, 'a');
    uSpan = gl.getUniformLocation(prog, 's');
    // A picture larger than the graphics card takes is made smaller first.
    const most = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    let source: TexImageSource = img;
    const k = Math.min(1, most / Math.max(img.naturalWidth, img.naturalHeight));
    if (k < 1) {
      const small = doc.createElement('canvas');
      small.width = Math.floor(img.naturalWidth * k); small.height = Math.floor(img.naturalHeight * k);
      small.getContext('2d')!.drawImage(img, 0, 0, small.width, small.height);
      source = small;
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source); } catch { fail(); return; }
    ready = true;
    draw();
    hooks.onReady?.();
  };
  const fail = () => { msg.textContent = (c.alt ? c.alt + '. ' : '') + 'The 360-degree picture could not be shown.'; box.insertBefore(msg, pinLayer); lost = ready = true; spinning = false; draw(); };

  const spans = () => {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1;
    const up = Math.tan((view.fov * RAD) / 2);
    return { w, h, up, across: (up * w) / h };
  };
  // Where a direction is on the stage, in its own pixels; null when it is
  // behind the learner.
  const project = (yaw: number, pitch: number): { x: number; y: number } | null => {
    const s = spans();
    if (flat) return { x: ((turn(yaw) + 180) / 360) * s.w, y: ((90 - pitch) / 180) * s.h };
    const o = turn(yaw - view.yaw) * RAD, p = pitch * RAD, a = view.pitch * RAD;
    const dx = Math.cos(p) * Math.sin(o), dy = Math.sin(p), dz = -Math.cos(p) * Math.cos(o);
    const y = dy * Math.cos(a) + dz * Math.sin(a), z = -dy * Math.sin(a) + dz * Math.cos(a);
    if (z > -0.01) return null;
    return { x: (dx / -z / s.across + 1) * 0.5 * s.w, y: (1 - y / -z / s.up) * 0.5 * s.h };
  };
  const direction = (x: number, y: number): { yaw: number; pitch: number } => {
    const s = spans();
    if (flat) return { yaw: (x / s.w) * 360 - 180, pitch: 90 - (y / s.h) * 180 };
    const vx = ((x / s.w) * 2 - 1) * s.across, vy = (1 - (y / s.h) * 2) * s.up, a = view.pitch * RAD;
    const len = Math.hypot(vx, vy, 1);
    const dy = (vy * Math.cos(a) + Math.sin(a)) / len, dz = (vy * Math.sin(a) - Math.cos(a)) / len;
    return { yaw: turn(Math.atan2(vx / len, -dz) / RAD + view.yaw), pitch: Math.asin(clamp(dy, -1, 1)) / RAD };
  };

  const pins = c.pins.map((p, i) => {
    const b = el('button', 'pano-pin' + (seen.includes(p.id) ? ' seen' : ''), pinLayer);
    b.type = 'button';
    b.textContent = p.slide ? '\u2192' : String(i + 1);
    b.style.background = c.pinColor;
    b.style.color = c.pinText;
    b.setAttribute('data-pin-id', p.id);
    b.setAttribute('aria-label', p.title || 'Pin ' + (i + 1));
    if (!p.slide) b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', () => open(p.id));
    // A pin out of sight can still be reached with Tab: the view turns to it.
    b.addEventListener('focus', () => { if (b.classList.contains('away')) glideTo({ yaw: p.yaw, pitch: clamp(p.pitch, -85, 85), fov: view.fov }); });
    return { p, b };
  });
  const place = () => {
    const s = spans();
    pins.forEach(({ p, b }) => {
      const at = project(p.yaw, p.pitch);
      const inside = !!at && at.x > 0 && at.x < s.w && at.y > 0 && at.y < s.h;
      b.classList.toggle('away', !inside);
      b.style.left = (inside ? at!.x : s.w / 2) + 'px';
      b.style.top = (inside ? at!.y : s.h / 2) + 'px';
    });
  };
  const draw = () => {
    if (!ready || gone) return;
    if (gl && !flat && !lost) {
      // Sharp at the size it is really shown, whatever the stage is scaled to.
      const shown = canvas.getBoundingClientRect();
      const k = Math.min(2, doc.defaultView?.devicePixelRatio || 1);
      const w = clamp(Math.round((shown.width || stage.clientWidth) * k), 2, 2560), h = clamp(Math.round((shown.height || stage.clientHeight) * k), 2, 2560);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const s = spans();
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uView, view.yaw * RAD, view.pitch * RAD);
      gl.uniform2f(uSpan, s.across, s.up);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    place();
  };
  const set = (v: Partial<PanoramaView>) => {
    view = { yaw: turn(v.yaw ?? view.yaw), pitch: clamp(v.pitch ?? view.pitch, -85, 85), fov: clamp(v.fov ?? view.fov, 30, 100) };
    draw();
  };
  let last = 0;
  const tick = (now: number) => {
    frame = 0;
    if (gone) return;
    if (glide) {
      if (!glide.at) glide.at = now;
      const k = Math.min(1, (now - glide.at) / 450), e = k * k * (3 - 2 * k), g = glide;
      if (k >= 1) glide = null;
      set({ yaw: g.from.yaw + turn(g.to.yaw - g.from.yaw) * e, pitch: g.from.pitch + (g.to.pitch - g.from.pitch) * e, fov: g.from.fov + (g.to.fov - g.from.fov) * e });
    } else if (spinning && ready) set({ yaw: view.yaw + (last ? Math.min(100, now - last) * 0.004 : 0) });
    last = now;
    if (glide || spinning) frame = requestAnimationFrame(tick);
  };
  const wake = () => { if (!frame && !gone) { last = 0; frame = requestAnimationFrame(tick); } };
  const glideTo = (to: PanoramaView) => {
    spinning = false;
    if (c.reduced || flat) { set(to); return; }
    glide = { from: view, to, at: 0 };
    wake();
  };
  const hold = () => { spinning = false; glide = null; };

  // ---- pins and their popup ----
  const close = (focus: boolean) => {
    if (!openId) return;
    const was = pins.find((x) => x.p.id === openId);
    openId = null;
    pop.hidden = true;
    was?.b.setAttribute('aria-expanded', 'false');
    if (focus) was?.b.focus();
  };
  const open = (id: string) => {
    const hit = pins.find((x) => x.p.id === id);
    if (!hit) return;
    hold();
    const again = openId === id;
    close(false);
    if (!seen.includes(id)) { seen.push(id); hit.b.classList.add('seen'); hooks.onSeen?.(id, seen.slice()); }
    if (hit.p.slide) { hooks.onSlide?.(hit.p.slide); return; }
    if (again) return;
    openId = id;
    hit.b.setAttribute('aria-expanded', 'true');
    popTitle.textContent = hit.p.title;
    popBody.textContent = hit.p.body;
    popBody.hidden = !hit.p.body;
    pop.setAttribute('aria-label', hit.p.title || 'More information');
    pop.hidden = false;
    popClose.focus();
  };
  popClose.addEventListener('click', () => close(true));
  const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape' && openId) { e.stopPropagation(); close(true); } };
  box.addEventListener('keydown', onEsc);

  // ---- looking around ----
  let drag: { id: number; x: number; y: number; view: PanoramaView; moved: boolean } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const gap = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  stage.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    hold();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && c.zoom) { pinch = gap() * view.fov; if (drag) drag.moved = true; return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, view, moved: false };
    try { stage.setPointerCapture(e.pointerId); } catch { /* a made-up pointer */ }
  });
  stage.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) { set({ fov: pinch / Math.max(1, gap()) }); return; }
    if (!drag || drag.id !== e.pointerId || flat) return;
    const r = stage.getBoundingClientRect(), dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) set({ yaw: drag.view.yaw - (dx / (r.height || 1)) * view.fov, pitch: drag.view.pitch + (dy / (r.height || 1)) * view.fov });
  });
  const release = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = 0;
    if (!drag || drag.id !== e.pointerId) return;
    const click = !drag.moved && e.type === 'pointerup';
    drag = null;
    if (!click) return;
    const r = stage.getBoundingClientRect();
    hooks.onPick?.(direction(((e.clientX - r.left) / (r.width || 1)) * stage.clientWidth, ((e.clientY - r.top) / (r.height || 1)) * stage.clientHeight));
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  const step = (yaw: number, pitch: number, zoom: number) => { hold(); set({ yaw: view.yaw + yaw * (view.fov / 6), pitch: view.pitch + pitch * (view.fov / 6), fov: view.fov * zoom }); };
  const home = () => glideTo({ yaw: turn(c.view.yaw), pitch: c.view.pitch, fov: clamp(c.view.fov, 30, 100) });
  stage.addEventListener('keydown', (e) => {
    const k = e.key;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'ArrowLeft') step(-1, 0, 1);
    else if (k === 'ArrowRight') step(1, 0, 1);
    else if (k === 'ArrowUp') step(0, 1, 1);
    else if (k === 'ArrowDown') step(0, -1, 1);
    else if (c.zoom && (k === '+' || k === '=')) step(0, 0, 0.85);
    else if (c.zoom && (k === '-' || k === '_')) step(0, 0, 1 / 0.85);
    else if (k === 'Home') home();
    else return;
    // The arrow keys are the picture's while it has focus, not the course's.
    e.preventDefault();
    e.stopPropagation();
  });
  if (c.zoom) stage.addEventListener('wheel', (e) => { e.preventDefault(); hold(); set({ fov: view.fov * Math.exp(clamp(e.deltaY, -200, 200) * 0.0012) }); }, { passive: false });
  if (c.controls) {
    const tools = el('div', 'pano-tools', box);
    const tool = (label: string, sign: string, run: () => void) => {
      const b = el('button', '', tools);
      b.type = 'button';
      b.textContent = sign;
      b.setAttribute('aria-label', label);
      b.title = label;
      b.addEventListener('click', run);
    };
    tool('Look left', '\u2190', () => step(-1.5, 0, 1));
    tool('Look right', '\u2192', () => step(1.5, 0, 1));
    if (c.zoom) { tool('Zoom in', '+', () => step(0, 0, 0.8)); tool('Zoom out', '\u2212', () => step(0, 0, 1.25)); }
    tool('Back to the start', '\u2302', home);
  }

  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw);
  watch?.observe(stage);
  const img = new Image();
  if (!/^(data|blob):/.test(c.src)) img.crossOrigin = 'anonymous';
  img.onload = () => start(img);
  img.onerror = fail;
  if (c.src) img.src = c.src; else msg.textContent = 'No 360-degree picture chosen yet.';
  if (spinning) wake();

  return {
    view: () => ({ ...view }),
    look: (v) => { hold(); set(v); },
    still: () => { draw(); try { return gl && ready && !lost ? canvas.toDataURL('image/jpeg', 0.85) : ''; } catch { return ''; } },
    destroy: () => {
      gone = true;
      if (frame) cancelAnimationFrame(frame);
      watch?.disconnect();
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      box.remove();
    }
  };
}
