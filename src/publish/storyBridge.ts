// How a web object talks to Storyline's variables. The page normally reaches
// the player in its parent window. When a course is opened from a folder
// instead of a website, the browser treats every file as its own site and
// refuses that. The page then sends messages, and a JavaScript trigger on the
// slide answers them.

const NAMES_MARK = '/* Midline variables: ';
export const BRIDGE_MARK = '// Midline web object: ';

// For the page: sl.get(name) and sl.set(name, value). From a folder, get
// gives the last value heard and asks for a fresh one. `names` are the
// variables the page may use; '*' is any (an author's own code).
export function pageBridge(names: string[]): string {
  return `${NAMES_MARK}${JSON.stringify(names).replace(/\*\//g, '*\\/').replace(/</g, '\\u003c')} */
var sl = (function () {
  var known = {}, lastSet = {}, queue = [], id = 0, timer = 0, page = String(Math.random()).slice(2), since = 0;
  function player() { try { return parent.GetPlayer(); } catch (e) { return null; } }
  function post(m) { try { parent.postMessage({ midlineAsk: m }, '*'); } catch (e) {} }
  // Sent again until the slide's trigger is there to answer.
  function push() {
    if (!queue.length || Date.now() - since > 30000) { queue = []; clearInterval(timer); timer = 0; return; }
    queue.forEach(post);
  }
  window.addEventListener('message', function (e) {
    var m = e.source === parent && e.data && e.data.midlineTell;
    if (!m || m.page !== page) return;
    if (m.set) queue = queue.filter(function (q) { return q.id > m.id; });
    else if (!(m.id < lastSet[m.name])) known[m.name] = m.value;
  });
  return {
    get: function (n) {
      var p = player();
      if (p) { try { return p.GetVar(n); } catch (e) { return undefined; } }
      post({ page: page, id: ++id, name: n });
      return known[n];
    },
    set: function (n, v) {
      var p = player();
      if (p) { try { p.SetVar(n, v); } catch (e) {} return; }
      known[n] = v; lastSet[n] = ++id; since = Date.now();
      queue.push({ page: page, id: id, name: n, set: true, value: v });
      post(queue[queue.length - 1]);
      if (!timer) timer = setInterval(push, 250);
    }
  };
})();`;
}

// The variables a web object's page says it uses, or null when it is not one
// of Midline's pages.
export function bridgeNames(html: string): string[] | null {
  const at = html.indexOf(NAMES_MARK);
  if (at < 0) return null;
  try {
    const v = JSON.parse(html.slice(at + NAMES_MARK.length, html.indexOf(' */', at))) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  } catch { return null; }
}

// The trigger's script. It answers only pages of the course itself: opened
// from a folder their origin is "null", on a website it is the course's own.
export function bridgeScript(names: string[]): string {
  return `${BRIDGE_MARK}lets the web objects on this slide use variables when the course is opened from a folder.
(function () {
  var w = window, may = w.__midlineMay = w.__midlineMay || {};
  ${JSON.stringify(names)}.forEach(function (n) { may['$' + n] = true; });
  w.__midlinePlayer = GetPlayer();
  if (w.__midlineAnswers) return;
  w.__midlineAnswers = {};
  w.addEventListener('message', function (e) {
    var m = e.data && e.data.midlineAsk, done = w.__midlineAnswers, value;
    if (!m || !e.source || (e.origin !== 'null' && e.origin !== w.location.origin)) return;
    if (!may['$*'] && !may['$' + m.name]) return;
    try {
      if (!m.set) value = w.__midlinePlayer.GetVar(m.name);
      else if (!(m.id <= done[m.page])) { w.__midlinePlayer.SetVar(m.name, m.value); done[m.page] = m.id; }
    } catch (err) { return; }
    e.source.postMessage({ midlineTell: { page: m.page, id: m.id, name: m.name, set: !!m.set, value: value } }, '*');
  });
})();`;
}

export const isBridgeScript = (js: string): boolean => js.startsWith(BRIDGE_MARK);

// Pictures and models go inside the page: from a folder, a page may not read
// the files next to it.
export function dataUrl(bytes: Uint8Array, mime: string): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}
