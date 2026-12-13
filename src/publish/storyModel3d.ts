// A 3D model saved to Storyline. Storyline has no 3D object, so the model
// goes in a web object: index.html, the model file, and three-engine.js (the
// same engine Midline's player uses). The page draws the model, its hotspot
// pins and popups, the reset and play buttons, and the keyboard keys, and it
// talks to Storyline through the player in its parent window:
//
// - m3d_<id>_done (true/false) turns true once every hotspot was opened.
// - m3d_<id>_cmd (text) is a command box. Set it from any trigger and the
//   model acts, then the page empties it again so the same command can be
//   sent twice. Commands: view:<saved view name>, move:<ms>:<saved view
//   name> (a turn that takes ms milliseconds, for timeline camera moves),
//   rotate:<degrees>, play, play:<animation>, pause, spin:on, spin:off, reset.

import { pinClass, pinVars, viewedMarks } from '../blocks/model3d/pinLook';
import { placedHotspots } from '../blocks/model3d/shared';
import type { Action, Model3dProps } from '../schema/types';

export const model3dCmdVariableName = (blockId: string) => `m3d_${blockId}_cmd`;
// The id of the hotspot last clicked, for Storyline triggers on hotspot clicks.
export const model3dHotspotVariableName = (blockId: string) => `m3d_${blockId}_hotspot`;

// The command text a Midline 3D model action becomes.
export function model3dCommand(a: Extract<Action, { type: 'model3d' }>, p: Model3dProps | undefined): string {
  switch (a.op) {
    case 'goToView': {
      const v = p?.views.find((x) => x.id === a.viewId);
      return v ? `view:${v.name}` : 'reset';
    }
    case 'rotate': return `rotate:${Number(a.degrees ?? 45)}`;
    case 'playAnimation': return a.clip ? `play:${a.clip}` : 'play';
    case 'pauseAnimation': return 'pause';
    case 'autoRotateOn': return 'spin:on';
    case 'autoRotateOff': return 'spin:off';
    case 'reset': return 'reset';
  }
  return 'reset';
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// JSON that is safe inside a <script> element.
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

export function model3dPage(p: Model3dProps, modelFile: string, doneVar: string, cmdVar: string, hsVar = ''): string {
  const config = {
    look: { src: modelFile, format: p.format, color: p.color, lighting: p.lighting, exposure: p.exposure, background: p.background },
    startView: p.startView,
    views: p.views,
    allowOrbit: p.allowOrbit,
    allowZoom: p.allowZoom,
    allowPan: Boolean(p.allowPan),
    autoRotate: p.autoRotate,
    autoRotateSpeed: p.autoRotateSpeed ?? 20,
    animation: p.animation,
    animationAutoplay: p.animationAutoplay,
    animationLoop: p.animationLoop,
    showControls: p.showControls,
    showNavCube: Boolean(p.showNavCube && (p.allowOrbit || p.allowZoom)),
    hotspots: placedHotspots(p),
    pinClass: pinClass(p.pinStyle),
    pinLabel: p.pinStyle?.label ?? 'number',
    popupBeside: p.pinStyle?.popup !== 'corner',
    viewedCount: viewedMarks(p.pinStyle).count,
    doneVar,
    cmdVar,
    hsVar
  };
  const keys = [p.allowOrbit && 'arrow keys turn it', p.allowPan && 'Ctrl and arrow keys move it', p.allowZoom && 'plus and minus zoom', 'Home resets the view'].filter(Boolean).join(', ');
  const label = `${p.alt || '3D model'}. ${keys.charAt(0).toUpperCase()}${keys.slice(1)}.`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.alt || '3D model')}</title>
<style>
html,body{margin:0;height:100%;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif;background:${p.background ? esc(p.background) : 'transparent'}}
#stage{position:absolute;inset:0;cursor:grab}#stage:active{cursor:grabbing}
#stage:focus-visible{outline:3px solid #2f80ed;outline-offset:-3px}
#pins{position:absolute;inset:0;pointer-events:none;${Object.entries(pinVars(p.pinStyle)).map(([k, v]) => `${k}:${v}`).join(';')}}
.pin{position:absolute;transform:translate(-50%,-50%);width:var(--pin-size);height:var(--pin-size);border-radius:50%;background:var(--pin-bg);color:var(--pin-fg);border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);font:700 var(--pin-font)/1 ui-monospace,monospace;padding:0;pointer-events:auto;cursor:pointer;transition:opacity .2s}
.pin.behind{opacity:.45}.pin:hover{background:var(--pin-hover)}.pin.seen:not(.open){background:#fff;color:var(--pin-seen);border-color:var(--pin-bg)}
.pin span{position:relative}.pin.shape-square{border-radius:22%}
.pin.shape-diamond,.pin.shape-diamond:hover,.pin.shape-diamond.seen:not(.open){background:transparent;border-color:transparent;box-shadow:none}
.pin.shape-diamond::before{content:'';position:absolute;inset:12%;z-index:-1;background:var(--pin-bg);border:2px solid #fff;border-radius:3px;box-shadow:0 2px 6px rgba(0,0,0,.3);transform:rotate(45deg)}
.pin.shape-diamond:hover::before{background:var(--pin-hover)}.pin.shape-diamond.seen:not(.open)::before{background:#fff;border-color:var(--pin-bg)}
.pin .name{position:absolute;left:calc(100% + 6px);top:50%;transform:translateY(-50%);white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis;padding:3px 8px;border-radius:6px;background:rgba(255,255,255,.94);color:#1c211d;box-shadow:0 1px 4px rgba(0,0,0,.25);font:600 12px/1.25 "Segoe UI",system-ui,sans-serif;pointer-events:none}
.pin.marks-viewed.seen::after{content:'';position:absolute;right:-6px;top:-6px;width:14px;height:14px;border-radius:50%;background:var(--pin-seen) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E") center/10px no-repeat;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}
#count{position:absolute;left:10px;top:10px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.94);color:#1c211d;box-shadow:0 1px 4px rgba(0,0,0,.25);font:600 12px/1.25 "Segoe UI",system-ui,sans-serif;pointer-events:none}#count[hidden]{display:none}#count.done{background:var(--pin-seen);color:#fff}
.pin.open{outline:3px solid rgba(47,128,237,.4)}.pin:focus-visible{outline:3px solid #1a1a1a;outline-offset:2px}
#pop{position:absolute;left:12px;bottom:12px;max-width:min(320px,calc(100% - 24px));background:#fff;color:#1c211d;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.2);padding:12px 14px;font-size:14px;line-height:1.4}
#pop.beside{bottom:auto;max-width:min(260px,calc(100% - 16px))}#pop[hidden]{display:none}#pop .head{display:flex;justify-content:space-between;gap:8px;align-items:start}
#pop p{margin:6px 0 0;white-space:pre-wrap}#pop button{border:0;background:none;font-size:20px;line-height:1;cursor:pointer;padding:0 2px}
#tools{position:absolute;right:10px;bottom:10px;display:flex;gap:6px}
.tool{width:32px;height:32px;border-radius:8px;border:0;background:rgba(255,255,255,.85);box-shadow:0 1px 4px rgba(0,0,0,.2);display:grid;place-items:center;cursor:pointer;padding:0}
.tool:hover{background:#fff}.tool:focus-visible{outline:3px solid #2f80ed}
.tool svg{width:16px;height:16px;fill:none;stroke:#1c211d;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#nav{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;align-items:center;gap:14px}
#cube{width:56px;height:56px;perspective:260px}#cubeBox{position:relative;width:100%;height:100%;transform-style:preserve-3d;pointer-events:none}
.face{position:absolute;inset:0;display:grid;place-items:center;padding:0;border:1px solid rgba(28,33,29,.35);border-radius:4px;background:rgba(255,255,255,.9);color:#1c211d;font:700 10px/1 "Segoe UI",system-ui,sans-serif;text-transform:uppercase;backface-visibility:hidden;cursor:pointer;pointer-events:auto}
.face:hover{background:#d8f7e9}.face:focus-visible{outline:3px solid #2f80ed}
#zoom{display:flex;flex-direction:column;gap:4px}
#msg{position:absolute;inset:0;display:grid;place-items:center;color:#5b6660;font-size:14px;text-align:center;padding:12px}
</style></head><body>
<div id="stage" tabindex="0" role="application" aria-roledescription="3D model" aria-label="${esc(label)}"></div>
<div id="pins"></div>
<div id="count" role="status" hidden></div>
<div id="pop" role="dialog" hidden><div class="head"><b id="popTitle"></b><button type="button" id="popClose" aria-label="Close">&times;</button></div><p id="popBody"></p></div>
<div id="tools"></div>
<div id="nav" hidden></div>
<div id="msg">Loading 3D model...</div>
<script src="three-engine.js"></script>
<script>
(function () {
  var C = ${js(config)};
  var player = null;
  try { player = parent.GetPlayer(); } catch (e) {}
  function setVar(n, v) { try { if (player) player.SetVar(n, v); } catch (e) {} }
  function getVar(n) { try { return player ? player.GetVar(n) : undefined; } catch (e) { return undefined; } }
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var msg = document.getElementById('msg');
  var engine = window.__midlineThree;
  var probe = document.createElement('canvas');
  if (!engine || !(probe.getContext('webgl2') || probe.getContext('webgl'))) {
    msg.textContent = ${js((p.alt || '3D model') + ' (3D view is not available in this browser.)')};
    return;
  }
  var stage = document.getElementById('stage'), pins = document.getElementById('pins');
  var pop = document.getElementById('pop'), popTitle = document.getElementById('popTitle'), popBody = document.getElementById('popBody');
  var v = engine.createViewer(stage, C.look, { startView: C.startView, allowOrbit: C.allowOrbit, allowZoom: C.allowZoom, allowPan: C.allowPan, hotspotLayer: pins });
  var seen = {}, openId = null, hasClips = false;

  C.hotspots.forEach(function (h, i) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'pin ' + C.pinClass;
    var t = document.createElement('span');
    t.textContent = (C.pinLabel === 'number' || C.pinLabel === 'numberName') ? String(i + 1) : C.pinLabel === 'plus' ? '+' : '';
    b.appendChild(t);
    if (C.pinLabel === 'name' || C.pinLabel === 'numberName') { var nm = document.createElement('span'); nm.className = 'name'; nm.textContent = h.title || ('Hotspot ' + (i + 1)); b.appendChild(nm); }
    b.setAttribute('data-hotspot-id', h.id);
    b.setAttribute('aria-label', 'Hotspot ' + (i + 1) + ': ' + h.title);
    if (h.popup !== false) b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', function () { openHs(h.id); });
    b.style.display = 'none';
    pins.appendChild(b);
  });
  v.setHotspots(C.hotspots);

  function pinEl(id) { return pins.querySelector('[data-hotspot-id="' + id + '"]'); }
  function openHs(id) {
    var h = C.hotspots.filter(function (x) { return x.id === id; })[0];
    if (!h) return;
    // Storyline triggers on a hotspot click watch this variable: blank it
    // first so a second click on the same hotspot is a change too.
    if (C.hsVar) { setVar(C.hsVar, ''); setVar(C.hsVar, id); }
    // Like Midline's player: a hotspot with its popup off only plays its
    // audio (to the end) and counts as seen; clicking the open pin again
    // closes its popup.
    if (h.popup === false || openId === id) {
      if (openId) closePop(true);
      stopSound();
      if (h.popup === false) {
        markSeen(id);
        if (h.audio) { sound = new Audio(h.audio); sound.play().catch(function () {}); }
      }
      return;
    }
    if (openId && pinEl(openId)) { pinEl(openId).classList.remove('open'); pinEl(openId).setAttribute('aria-expanded', 'false'); }
    openId = id;
    var el = pinEl(id); el.classList.add('open'); el.setAttribute('aria-expanded', 'true');
    popTitle.textContent = h.title; popBody.textContent = h.body || '';
    pop.setAttribute('aria-label', h.title); pop.hidden = false;
    if (C.popupBeside) { pop.className = 'beside'; follow(); }
    markSeen(id);
    stopSound();
    if (h.audio) { sound = new Audio(h.audio); sound.play().catch(function () {}); }
  }
  // An opened hotspot: its pin is marked (and says "viewed" to a screen
  // reader), the count moves on, and once all are opened the variable is set.
  var countEl = document.getElementById('count');
  function showCount() {
    if (!C.viewedCount || !C.hotspots.length) return;
    var n = C.hotspots.filter(function (x) { return seen[x.id]; }).length, all = n >= C.hotspots.length;
    countEl.textContent = all ? 'All ' + C.hotspots.length + ' viewed' : n + ' of ' + C.hotspots.length + ' viewed';
    countEl.className = all ? 'done' : '';
    countEl.hidden = false;
  }
  function markSeen(id) {
    var el = pinEl(id), i = C.hotspots.map(function (x) { return x.id; }).indexOf(id);
    if (el && !seen[id]) { el.classList.add('seen'); el.setAttribute('aria-label', 'Hotspot ' + (i + 1) + ': ' + C.hotspots[i].title + ', viewed'); }
    seen[id] = true;
    showCount();
    if (C.hotspots.every(function (x) { return seen[x.id]; })) setVar(C.doneVar, true);
  }
  // The popup sits beside its pin and follows it as the model turns.
  var raf = 0;
  function follow() {
    cancelAnimationFrame(raf);
    var el = openId && pinEl(openId);
    if (!el || pop.hidden) return;
    if (el.style.display !== 'none') {
      var half = el.offsetWidth / 2, W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
      var w = pop.offsetWidth, hh = pop.offsetHeight, x = el.offsetLeft, y = el.offsetTop;
      var left = x + half + 10;
      if (left + w > W - 8) left = x - half - 10 - w;
      left = Math.max(8, Math.min(left, W - 8 - w));
      var top = Math.max(8, Math.min(y - hh / 2, H - 8 - hh));
      pop.style.left = Math.round(left) + 'px'; pop.style.top = Math.round(top) + 'px';
    }
    raf = requestAnimationFrame(follow);
  }
  var sound = null;
  function stopSound() { if (sound) { sound.pause(); sound = null; } }
  function closePop(keepFocus) {
    pop.hidden = true;
    stopSound();
    if (openId && pinEl(openId)) { pinEl(openId).classList.remove('open'); pinEl(openId).setAttribute('aria-expanded', 'false'); if (keepFocus !== true) pinEl(openId).focus(); }
    openId = null;
  }
  document.getElementById('popClose').addEventListener('click', closePop);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && openId) closePop(); });

  function moving() { return v.animating || v.autoRotating; }
  var playBtn = null;
  function syncPlay() {
    if (!playBtn) return;
    var m = moving();
    playBtn.setAttribute('aria-label', m ? 'Pause motion' : 'Play motion'); playBtn.title = playBtn.getAttribute('aria-label');
    playBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (m ? '<path d="M8 5v14M16 5v14"/>' : '<path d="M7 5l12 7-12 7z"/>') + '</svg>';
  }
  function reset() { v.resetModel(); v.goToView(C.startView, !reduced); }
  function tool(label, svg, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'tool'; b.title = label; b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + svg + '</svg>';
    b.addEventListener('click', fn);
    document.getElementById('tools').appendChild(b);
    return b;
  }

  // A view cube that turns with the camera (click a face to look from that
  // side) and zoom buttons, like the player's.
  function navCube() {
    var nav = document.getElementById('nav'); nav.hidden = false;
    var box = null;
    if (C.allowOrbit) {
      var cube = document.createElement('div'); cube.id = 'cube'; cube.setAttribute('role', 'group'); cube.setAttribute('aria-label', 'Turn to a side');
      box = document.createElement('div'); box.id = 'cubeBox'; cube.appendChild(box); nav.appendChild(cube);
      [['Front', 0, 0, 'translateZ(28px)'], ['Back', 180, 0, 'rotateY(180deg) translateZ(28px)'], ['Right', 90, 0, 'rotateY(90deg) translateZ(28px)'],
       ['Left', -90, 0, 'rotateY(-90deg) translateZ(28px)'], ['Top', 0, 85, 'rotateX(90deg) translateZ(28px)'], ['Bottom', 0, -85, 'rotateX(-90deg) translateZ(28px)']].forEach(function (f) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'face'; b.textContent = f[0]; b.style.transform = f[3];
        b.title = 'Look from the ' + f[0].toLowerCase(); b.setAttribute('aria-label', b.title);
        b.addEventListener('click', function () { v.goToView({ yaw: f[1], pitch: f[2], zoom: v.currentView().zoom }, !reduced); });
        box.appendChild(b);
      });
      (function spin() { var c = v.currentView(); box.style.transform = 'rotateX(' + (-c.pitch) + 'deg) rotateY(' + (-c.yaw) + 'deg)'; requestAnimationFrame(spin); })();
    }
    if (C.allowZoom) {
      var z = document.createElement('div'); z.id = 'zoom'; nav.appendChild(z);
      [['Zoom in', '<path d="M12 5v14M5 12h14"/>', 0.8], ['Zoom out', '<path d="M5 12h14"/>', 1 / 0.8]].forEach(function (t) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'tool'; b.title = t[0]; b.setAttribute('aria-label', t[0]);
        b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + t[1] + '</svg>';
        b.addEventListener('click', function () { v.nudge(0, 0, t[2]); });
        z.appendChild(b);
      });
    }
  }

  stage.addEventListener('keydown', function (e) {
    var step = e.shiftKey ? 45 : 15, done = true;
    var panKey = (e.ctrlKey || e.metaKey) && C.allowPan && v.pan;
    if (panKey && e.key === 'ArrowLeft') v.pan(-0.1, 0);
    else if (panKey && e.key === 'ArrowRight') v.pan(0.1, 0);
    else if (panKey && e.key === 'ArrowUp') v.pan(0, 0.1);
    else if (panKey && e.key === 'ArrowDown') v.pan(0, -0.1);
    else if (e.key === 'ArrowLeft') v.nudge(-step, 0);
    else if (e.key === 'ArrowRight') v.nudge(step, 0);
    else if (e.key === 'ArrowUp') v.nudge(0, step);
    else if (e.key === 'ArrowDown') v.nudge(0, -step);
    else if (e.key === '+' || e.key === '=') v.nudge(0, 0, 0.85);
    else if (e.key === '-' || e.key === '_') v.nudge(0, 0, 1 / 0.85);
    else if (e.key === 'Home') reset();
    else done = false;
    if (done) e.preventDefault();
  });

  function run(cmd) {
    var i = cmd.indexOf(':'), op = i < 0 ? cmd : cmd.slice(0, i), arg = i < 0 ? '' : cmd.slice(i + 1);
    op = op.trim().toLowerCase(); arg = arg.trim();
    if (op === 'view' || op === 'move') {
      var ms = 800;
      if (op === 'move') { var j = arg.indexOf(':'); ms = Number(arg.slice(0, j)); if (!(ms >= 0)) ms = 800; arg = arg.slice(j + 1).trim(); }
      var view = C.views.filter(function (x) { return x.name === arg || x.id === arg; })[0];
      v.goToView(view || C.startView, !reduced, ms);
    } else if (op === 'rotate') v.rotateModel(Number(arg) || 45, !reduced);
    else if (op === 'play') v.playAnimation(arg || C.animation, C.animationLoop);
    else if (op === 'pause') v.pauseAnimation();
    else if (op === 'spin') v.setAutoRotate(arg !== 'off', C.autoRotateSpeed);
    else if (op === 'reset') reset();
    syncPlay();
  }
  // A Storyline trigger writes a command into the text variable; run it
  // and empty the box so the same command can come again.
  function poll() {
    var c = getVar(C.cmdVar);
    if (typeof c === 'string' && c) { setVar(C.cmdVar, ''); run(c); }
  }

  v.load().then(function (r) {
    msg.remove();
    hasClips = r.clips.length > 0;
    pins.querySelectorAll('.pin').forEach(function (b) { b.style.display = ''; });
    showCount();
    if (C.autoRotate && !reduced) v.setAutoRotate(true, C.autoRotateSpeed);
    if (C.animationAutoplay && !reduced) v.playAnimation(C.animation, C.animationLoop);
    if (C.showNavCube) navCube();
    if (C.showControls) {
      tool('Reset view', '<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/>', function () { reset(); });
      if (C.autoRotate || hasClips) {
        playBtn = tool('Pause motion', '', function () {
          if (moving()) { v.pauseAnimation(); v.setAutoRotate(false); }
          else { if (C.autoRotate) v.setAutoRotate(true, C.autoRotateSpeed); if (hasClips) v.playAnimation(C.animation, C.animationLoop); }
          syncPlay();
        });
        syncPlay();
      }
    }
    poll();
    setInterval(poll, 200);
  }, function () { msg.textContent = 'This 3D model could not be loaded.'; });
})();
</script>
</body></html>`;
}
