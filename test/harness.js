'use strict';
/* Runs app/app.js in Node, with no TV, browser or network.
 *
 * The app is one closed function, so the loader adds one line to a copy in memory that hands out the inner functions
 * named in INNER. The file in app/ is not changed. Everything outside the app is a small stand-in made here:
 *   - the page: just enough of the DOM for the app to draw into (no layout, so nothing has a size),
 *   - the clock: stands still until a test calls tick(ms),
 *   - XMLHttpRequest: answered by the test's own function; anything it does not answer is a network failure.
 */
process.env.TZ = 'Europe/Stockholm';     // the app shows local dates
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP = path.join(__dirname, '..', 'app', 'app.js');
const HTML = path.join(__dirname, '..', 'app', 'index.html');
const INNER = ['absUrl', 'cached', 'chain', 'clampInt', 'collect', 'continueItems', 'detMerge', 'detUnits', 'detBuild', 'drmKey', 'epNumOf', 'epTitleOf',
  'expText', 'findLicenses', 'findSvtId', 'fmtTime', 'fourcc', 'isHlsRef', 'itemSub', 'ksOf', 'loadGenre', 'loadSelection', 'localSearch', 'modelFind',
  'modelNext', 'nameDate', 'normItem', 'packList', 'parseInit', 'parsePro', 'parsePssh', 'parseVtt', 'pickStart', 'progText', 'proToPssh', 'pruneMap',
  'rankDrmRef', 'rankRef', 'redact', 'search', 'showPathOf', 'sortKey', 'store', 'strip', 'subs', 'tickSubs', 'tsMapOffset', 'unpackList', 'vttTime', 'GENRES', 'LIVE'];
const START = Date.UTC(2026, 10, 18, 11, 0, 0);

function makeClock(start) {
  let t = start, seq = 0;
  const q = new Map();
  function add(f, ms, every) { const id = ++seq; q.set(id, { id, f, at: t + Math.max(every ? 1 : 0, +ms || 0), every: every ? Math.max(1, +ms || 0) : 0 }); return id; }
  return {
    now: () => t,
    set: (f, ms) => add(f, ms, false),
    every: (f, ms) => add(f, ms, true),
    clear: (id) => { q.delete(id); },
    tick(ms) {
      const end = t + ms;
      for (let n = 0; ; n++) {
        if (n > 2e6) { throw new Error('the app keeps setting timers without letting time pass'); }
        let next = null;
        for (const j of q.values()) { if (j.at <= end && (!next || j.at < next.at || (j.at === next.at && j.id < next.id))) { next = j; } }
        if (!next) { break; }
        t = Math.max(t, next.at);
        if (next.every) { next.at = t + next.every; } else { q.delete(next.id); }
        next.f();
      }
      t = end;
    }
  };
}

function makePage() {
  const ids = {};
  class Target {
    constructor() { this._on = {}; }
    addEventListener(n, f) { (this._on[n] = this._on[n] || []).push(f); }
    removeEventListener(n, f) { this._on[n] = (this._on[n] || []).filter((g) => g !== f); }
    fire(n, ev) { for (const f of (this._on[n] || []).slice()) { f(Object.assign({ type: n, target: this, preventDefault() {} }, ev)); } }
  }
  class El extends Target {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: String(tag).toUpperCase(), nodeType: 1, childNodes: [], parentNode: null, style: {}, className: '', attrs: {}, value: '',
        scrollTop: 0, offsetParent: null, offsetHeight: 0, offsetWidth: 0, offsetLeft: 0, _text: '' });
    }
    get firstChild() { return this.childNodes[0] || null; }
    get textContent() { return this.childNodes.length ? this.childNodes.map((c) => c.textContent).join('') : this._text; }
    set textContent(s) { this._clear(); this._text = String(s); }
    set innerHTML(s) { if (s !== '') { throw new Error('the stand-in page only supports innerHTML = ""'); } this.textContent = ''; }
    _clear() { for (const c of this.childNodes) { c.parentNode = null; } this.childNodes = []; this._text = ''; }
    appendChild(c) {
      if (c.fragment) { c.childNodes.slice().forEach((n) => this.appendChild(n)); return c; }
      if (c.parentNode) { c.parentNode.removeChild(c); }
      this.childNodes.push(c); c.parentNode = this;
      if (this.onChild) { this.onChild(c); }
      return c;
    }
    removeChild(c) {
      const i = this.childNodes.indexOf(c);
      if (i < 0) { throw new Error('removeChild: not a child of this element'); }
      this.childNodes.splice(i, 1); c.parentNode = null;
      return c;
    }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') { this.id = String(v); } }
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    focus() { doc.activeElement = this; }
    blur() { if (doc.activeElement === this) { doc.activeElement = doc.body; } }
  }
  const doc = new Target();
  const head = new El('head');
  doc.documentElement = new El('html'); doc.body = new El('body');
  doc.documentElement.appendChild(head); doc.documentElement.appendChild(doc.body);
  doc.activeElement = doc.body; doc.hidden = false;
  /* Every id in the real index.html, so that an id the app asks for but the page lacks fails here too. */
  const tags = /<([a-z0-9]+)\b[^>]*\bid="([^"]+)"/g;
  for (let m; (m = tags.exec(fs.readFileSync(HTML, 'utf8')));) { const e = new El(m[1]); e.setAttribute('id', m[2]); ids[m[2]] = e; doc.body.appendChild(e); }
  for (const id of ['navIn', 'bIn', 'chipsIn', 'listIn', 'osk']) { ids[id].parentNode.removeChild(ids[id]); ids.main.appendChild(ids[id]); }
  function walk(e, f) { if (e.nodeType === 1) { f(e); for (const c of e.childNodes) { walk(c, f); } } }
  doc.getElementById = (id) => ids[id] || null;
  doc.createElement = (tag) => new El(tag);
  doc.createTextNode = (s) => ({ nodeType: 3, textContent: String(s), parentNode: null });
  doc.createDocumentFragment = () => { const f = new El('#fragment'); f.fragment = true; return f; };
  doc.getElementsByTagName = (t) => (t === 'head' ? [head] : []);
  doc.getElementsByClassName = (cls) => new Proxy({}, {
    get(_, k) {
      const found = [];
      walk(doc.body, (e) => { if ((' ' + e.className + ' ').includes(' ' + cls + ' ')) { found.push(e); } });
      return k === 'length' ? found.length : found[k];
    }
  });
  const video = ids.video;
  Object.assign(video, { paused: true, ended: false, currentTime: 0, duration: NaN, readyState: 0, networkState: 0, videoWidth: 0, videoHeight: 0, error: null, plays: 0,
    canPlayType: () => '', load() {}, play() { this.paused = false; this.plays++; }, pause() { this.paused = true; } });
  return { doc, ids, head, video, Target };
}

function makeStorage(saved) {
  const m = new Map(Object.entries(saved || {}));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); }, dump: () => Object.fromEntries(m) };
}

/* opts.net(url) → an object (sent as JSON), a string (sent as is), {status, body}, or undefined for a network failure.
   opts.storage: what localStorage holds at the start. opts.delay: ms before an answer comes (a number, or a function of the url). */
function start(opts) {
  opts = opts || {};
  const clock = makeClock(opts.now || START), page = makePage(), storage = makeStorage(opts.storage), asked = [];
  const app = { net: opts.net || (() => undefined), delay: opts.delay === undefined ? 5 : opts.delay };
  class XHR {
    constructor() { this.readyState = 0; this.status = 0; this.responseText = ''; this.timeout = 0; }
    open(method, url) { this.url = url; }
    setRequestHeader() {}
    send() {
      asked.push(this.url);
      clock.set(() => {
        let r = app.net(this.url);
        if (r !== undefined && (typeof r !== 'object' || r === null || !('status' in r && 'body' in r))) { r = { status: 200, body: r }; }
        this.readyState = 4;
        if (r) { this.status = r.status; this.responseText = typeof r.body === 'string' ? r.body : JSON.stringify(r.body); }
        if (this.onreadystatechange) { this.onreadystatechange(); }
        if (!r && this.onerror) { this.onerror(); }
      }, typeof app.delay === 'function' ? app.delay(this.url) : app.delay);
    }
  }
  const win = new page.Target();
  const box = vm.createContext({
    document: page.doc, navigator: { userAgent: 'test' }, localStorage: storage, XMLHttpRequest: XHR, Image: class {}, clock,
    setTimeout: clock.set, clearTimeout: clock.clear, setInterval: clock.every, clearInterval: clock.clear,
    requestAnimationFrame: (f) => clock.set(f, 16), addEventListener: win.addEventListener.bind(win), atob, btoa, Uint8Array
  });
  vm.runInContext(`var window = this;
    Date = (function (R) {
      function D(...a) { return a.length ? new R(...a) : new R(clock.now()); }
      D.prototype = R.prototype; D.parse = R.parse; D.UTC = R.UTC; D.now = clock.now;
      return D;
    })(Date);`, box);
  page.head.onChild = (s) => { clock.set(() => { if (s.onload) { s.onload(); } }, 1); };
  const src = fs.readFileSync(APP, 'utf8'), cut = src.lastIndexOf('})();');
  const give = INNER.map((n) => `get ${n}() { return ${n}; }`).join(', ');
  vm.runInContext(src.slice(0, cut) + `window.INNER = { ${give}, parseDetails: parseDetails, setProg: function (o) { prog = o; progSeq++; } };\n` + src.slice(cut), box, { filename: APP });
  Object.assign(app, {
    lite: box.SVTLITE, clock, tick: clock.tick, storage, asked, video: page.video, ids: page.ids, doc: page.doc, win,
    key(code, extra) { page.doc.fire('keydown', Object.assign({ keyCode: code, repeat: false }, extra)); page.doc.fire('keyup', { keyCode: code }); clock.tick(200); },
    hide(hidden) { page.doc.hidden = hidden; page.doc.fire('visibilitychange'); },
    /* Puts text in the search box, as a keyboard would. */
    type(text) { page.ids.input.value = text; page.ids.input.fire('input'); },
    /* The TV's player reports that the picture is running. */
    playVideo(duration, at) { page.video.duration = duration; if (page.video.onplaying) { page.video.onplaying(); } if (at !== undefined) { page.video.currentTime = at; } },
    endVideo() { page.video.currentTime = page.video.duration; page.video.ended = true; page.video.onended(); page.video.ended = false; }
  });
  return Object.assign(app, { in: box.INNER });
}

/* Values from the app belong to another realm; this makes them comparable with deepStrictEqual. */
const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const KEY = { LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 461, RED: 403 };

module.exports = { start, plain, KEY, START, APP };
