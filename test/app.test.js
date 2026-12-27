'use strict';
/* The app as a whole, driven with the remote's keys against a made-up SVT. */
const test = require('node:test');
const assert = require('node:assert');
const { start, plain, KEY } = require('./harness.js');
const { ep, numbered, show, season, page, details, list, hits, video, svt } = require('./fixtures.js');

const MIN = 60000;
/* Opens an address through the search box, the shortest way to a page. */
function open(app, address) {
  app.lite.go('Sök');
  app.type('https://www.svtplay.se' + address);
  app.tick(2000);
  app.key(KEY.OK);                    // from the search box to the result
  app.key(KEY.OK);
  app.tick(2000);
}
const booted = (opts) => { const app = start(Object.assign({ net: svt }, opts)); app.tick(5000); return app; };
const shelf = (app, key) => plain(app.lite.shelves()).find((s) => s.key === key);

test('the home page shows SVT\'s rows and the live channels', () => {
  const app = booted();
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
  assert.deepStrictEqual(shelf(app, 'live').tiles, ['SVT1', 'SVT2', 'SVT24', 'SVT Barn', 'Kunskapskanalen']);
  assert.match(app.lite.health(), /^Video: OK · Sök\/lista: OK/);
});

test('the older source is used when the newer one fails', () => {
  const app = booted({ net: (u) => (u.includes('a8248fc130da') ? { status: 500, body: '' } : svt(u)) });       // the newer GridPage query
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
});

test('SVT\'s other address is tried when the first cannot be reached', () => {
  const app = booted({ net: (u) => (u.startsWith('https://api.svt.se/contento/') ? undefined : svt(u.replace('https://contento.svt.se/', 'https://api.svt.se/contento/'))) });
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
  assert.ok(app.asked.some((u) => u.startsWith('https://contento.svt.se/graphql')));
});

test('a marker that points at nothing is put right', () => {
  for (const place of ['Hem', 'Kategorier', 'Direkt', 'Sök']) {
    for (const bad of [NaN, -5, 9999, 1.5]) {
      const app = booted();
      app.lite.go(place); app.tick(1000);
      app.lite.poke('corrupt', bad);
      const v = app.lite.state();
      if (v.type !== 'browse') { assert.ok(Number.isInteger(v.idx) && v.idx >= 0 && (v.idx < v.n || v.n === 0), `${place} ${bad}: ${v.idx} of ${v.n}`); }
      if (v.type === 'browse') { assert.ok(Number.isInteger(v.sIdx) && v.sIdx >= 0 && v.sIdx < v.shelves && Number.isInteger(v.col) && v.col >= 0 && v.col < v.tiles, `${bad}`); }
      if (v.type === 'search') { assert.ok(v.kr >= 0 && v.kr <= 7 && v.kc >= 0 && v.kc <= 5, `${bad}`); }
    }
  }
});

test('arrow keys, menu and Back', () => {
  const app = booted(), at = () => { const s = app.lite.state(); return [s.shelfKey, s.col, s.nav]; };
  assert.deepStrictEqual(at(), ['pop', 0, false]);
  app.key(KEY.RIGHT); app.key(KEY.RIGHT);
  assert.deepStrictEqual(at(), ['pop', 1, false], 'stops at the last tile');
  app.key(KEY.DOWN);
  assert.deepStrictEqual(at(), ['latest', 0, false]);
  app.key(KEY.BACK);
  assert.deepStrictEqual(at(), ['pop', 1, false], 'Back goes to the top first');
  app.key(KEY.BACK); app.key(KEY.LEFT);
  assert.deepStrictEqual(at(), ['pop', 0, true], 'left of the first tile is the menu');
  app.key(KEY.DOWN); app.key(KEY.OK);
  assert.strictEqual(app.lite.state().type, 'search');
  app.key(KEY.BACK);
  assert.strictEqual(app.lite.state().type, 'browse');
});

test('a programme page opens on the first episode and can be reversed', () => {
  const app = booted();
  app.key(KEY.OK); app.tick(2000);
  assert.strictEqual(app.lite.view().title, 'Serien');
  assert.deepStrictEqual(plain(app.lite.chips()), ['▶ Spela S1A1', 'Säsong 1', 'Säsong 2', 'Ordning: äldst först']);
  assert.deepStrictEqual(plain(app.lite.rows()), ['S1 · Avsnitt 1', 'S1 · Avsnitt 2', 'S1 · Avsnitt 3']);
  app.key(KEY.UP); app.key(KEY.RIGHT); app.key(KEY.RIGHT); app.key(KEY.OK);
  assert.deepStrictEqual(plain(app.lite.rows()), ['S2 · Avsnitt 2', 'S2 · Avsnitt 1']);
});

test('a page opened by address gets the programme\'s own name', () => {
  const app = booted();
  open(app, '/serien');
  assert.strictEqual(app.lite.view().title, 'Serien');
  app.key(KEY.OK); app.tick(2000); app.playVideo(3600, 600); app.key(KEY.BACK); app.tick(1000);
  assert.strictEqual(plain(app.lite.saved().cont)[0].name, 'Serien – S1 · Avsnitt 1');
});

test('watching: position, resume, the seen mark and Fortsätt titta', () => {
  const app = booted();
  open(app, '/serien');
  app.key(KEY.OK); app.tick(2000);
  assert.strictEqual(app.lite.playing().id, 'a1');
  assert.strictEqual(app.video.src, 'https://video.test/a1.m3u8');
  app.playVideo(3600, 1200); app.key(KEY.BACK); app.tick(5000);
  assert.strictEqual(app.lite.showRows()[0].sub, '▶ 40 min kvar');
  assert.deepStrictEqual(plain(app.lite.saved().cont).map((c) => [c.svtId, c.sub]), [['a1', '40 min kvar']]);

  app.key(KEY.OK); app.tick(2000); app.playVideo(3600);
  assert.strictEqual(app.video.currentTime, 1197, 'resumes three seconds earlier');
  app.video.currentTime = 3560; app.key(KEY.BACK); app.tick(5000);
  assert.strictEqual(app.lite.showRows()[0].seen, true);
  const cont = plain(app.lite.saved().cont);
  assert.deepStrictEqual(cont.map((c) => [c.svtId, c.sub]), [['a2', 'nästa avsnitt']], 'one tile per series, with the next episode');

  const again = booted({ storage: app.storage.dump() });
  assert.deepStrictEqual(plain(again.lite.saved().cont).map((c) => c.svtId), ['a2'], 'remembered after a restart');
  assert.strictEqual(plain(again.lite.shelves())[0].title, 'Fortsätt titta');
});

test('the next episode starts after a ten second countdown, also into the next season', () => {
  const app = booted();
  open(app, '/serien');
  app.key(KEY.DOWN); app.key(KEY.DOWN); app.key(KEY.OK); app.tick(2000);
  assert.strictEqual(app.lite.playing().id, 'a3');
  app.playVideo(3600); app.endVideo(); app.tick(100);
  assert.deepStrictEqual([app.lite.playing().next, app.lite.playing().nextLeft], ['b1', 10]);
  app.tick(9000);
  assert.strictEqual(app.lite.playing().id, 'a3');
  app.tick(3000);
  assert.strictEqual(app.lite.playing().id, 'b1');
});

test('another key stops the countdown; OK then plays, Back closes', () => {
  const app = booted();
  open(app, '/serien');
  app.key(KEY.OK); app.tick(2000); app.playVideo(3600); app.endVideo(); app.tick(100);
  app.key(KEY.RIGHT); app.tick(30000);
  assert.strictEqual(app.lite.playing().id, 'a1');
  assert.match(app.ids.nextBox.textContent, /^Nedräkningen stoppad/);
  app.key(KEY.OK); app.tick(2000);
  assert.strictEqual(app.lite.playing().id, 'a2');
});

test('the countdown stops when the app is hidden, so nothing starts playing behind another app', () => {
  const app = booted();
  open(app, '/serien');
  app.key(KEY.OK); app.tick(2000); app.playVideo(3600); app.endVideo(); app.tick(100);
  app.hide(true); app.tick(30000);
  assert.strictEqual(app.lite.playing().id, 'a1');
  app.hide(false); app.tick(30000);
  assert.strictEqual(app.lite.playing().id, 'a1');
  app.key(KEY.OK); app.tick(2000);
  assert.strictEqual(app.lite.playing().id, 'a2');
});

test('the last episode of a series is followed by nothing', () => {
  const app = booted();
  open(app, '/video/b2/serien/b2');
  assert.strictEqual(app.lite.playing().id, 'b2');
  app.playVideo(3600); app.endVideo(); app.tick(30000);
  assert.strictEqual(app.lite.playing().id, 'b2');
  assert.match(app.ids.osdInfo.textContent, /seriens sista avsnitt/);
});

test('seeking is collected and done once, and never past the end', () => {
  const app = booted();
  open(app, '/video/a1/serien/a1');
  app.playVideo(3600, 100);
  for (let i = 0; i < 2; i++) { app.doc.fire('keydown', { keyCode: KEY.RIGHT }); app.doc.fire('keyup', { keyCode: KEY.RIGHT }); }
  assert.strictEqual(app.video.currentTime, 100);
  app.tick(1000);
  assert.strictEqual(app.video.currentTime, 160);
  app.video.currentTime = 3590; app.key(KEY.RIGHT); app.tick(1000);
  assert.strictEqual(app.video.currentTime, 3595);
});

test('the best plain stream is tried first', () => {
  const refs = ['hls-cmaf-full', 'dash-full', 'hls-ts-full'].map((format) => ({ format, url: 'https://video.test/' + format + (format.startsWith('dash') ? '.mpd' : '.m3u8') }));
  const app = booted({ net: (u) => (/\/video\/a1$/.test(u) ? video('a1', { videoReferences: refs }) : svt(u)) });
  open(app, '/video/a1/serien/a1');
  assert.strictEqual(app.video.src, 'https://video.test/hls-ts-full.m3u8');
});

test('a stream that does not start is followed by the next one', () => {
  const two = { videoReferences: [{ format: 'hls-ts', url: 'https://video.test/first.m3u8' }, { format: 'hls-cmaf', url: 'https://video.test/second.m3u8' }] };
  const app = booted({ net: (u) => (/\/video\/a1$/.test(u) ? video('a1', two) : svt(u)) });
  open(app, '/video/a1/serien/a1');
  assert.strictEqual(app.video.src, 'https://video.test/first.m3u8');
  app.tick(21000);
  assert.strictEqual(app.video.src, 'https://video.test/second.m3u8');
  app.playVideo(3600);
  assert.strictEqual(app.storage.getItem('lastOk') || app.in.store('lastOk'), 'hls-cmaf|native');
});

test('an address finds its own video id, not the first one on the page', () => {
  const pg = page('Serien', season(1, [numbered('a1', 1), numbered('a2', 2)]));                  // this answer does not say which video the page is about
  for (const net of [
    (u) => (/DetailsPageQuery/.test(u) ? details(pg) : svt(u)),                                    // the saved query
    (u) => (/^https:\/\/www\.svtplay\.se\/video/.test(u) ? '<script>URQL_DATA = ' + JSON.stringify({ q: { data: JSON.stringify(details(pg).data) } }) + ';</script>'
      : (/DetailsPageQuery|detailsPageByPath/.test(u) ? undefined : svt(u)))                       // the web page
  ]) {
    const app = booted({ net });
    open(app, '/video/a2/serien/a2');
    assert.strictEqual(app.lite.playing().id, 'a2');
  }
});

test('a title whose copy protection is unknown is not played', () => {
  const app = booted({ net: (u) => (/\/video\/a1$/.test(u) ? video('a1', { rights: {} }) : svt(u)) });
  open(app, '/video/a1/serien/a1');
  assert.strictEqual(app.lite.playing(), null);
  assert.match(app.lite.view().note, /så det spelas inte/);
});

test('a saved list is shown at once and replaced by a newer one', () => {
  const first = booted();
  first.tick(10 * MIN);
  const app = start({ net: (u) => (/GridPage/.test(u) ? list(show('Nytt', '/nytt')) : svt(u)), storage: first.storage.dump(), delay: 3000 });
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
  app.tick(5000);
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Nytt']);
});

test('damaged storage is ignored', () => {
  const app = booted({ storage: { prog: '{"a":', sedda: '[1]', serie: 'null', pos: '7', 'c:sel:popular_start': '{"t":1', 'c:programs': '{"packed":3,"n":2,"t":' + Date.now() + '}' } });
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
  assert.deepStrictEqual(plain(app.lite.saved().cont), []);
});

test('a search that failed can be tried again with the same words', () => {
  let up = false;
  const app = booted({ net: (u) => (up ? svt(u) : undefined) });
  app.lite.go('Sök'); app.type('serien'); app.tick(MIN);
  assert.deepStrictEqual(plain(app.lite.rows()), []);
  up = true;
  app.key(KEY.OK); app.tick(5000);
  assert.deepStrictEqual(plain(app.lite.rows()), ['Serien']);
});

test('hits from the saved copy stay when the new search fails', () => {
  let up = true;
  const app = booted({ net: (u) => (up && !/ProgramsListing/.test(u) ? svt(u) : undefined) });       // no A–Ö list to search in either
  app.lite.go('Sök'); app.type('serien'); app.tick(5000);
  assert.deepStrictEqual(plain(app.lite.rows()), ['Serien']);
  app.tick(6 * MIN); up = false;
  app.lite.go('Hem'); app.lite.go('Sök'); app.type('serien'); app.tick(MIN);
  assert.deepStrictEqual(plain(app.lite.rows()), ['Serien']);
});

test('hits that arrive late do not pull the marker away from the keyboard', () => {
  const app = booted();
  app.lite.go('Sök'); app.type('serien'); app.tick(5000);
  app.tick(6 * MIN); app.delay = 4000;
  app.lite.go('Hem'); app.lite.go('Sök'); app.type('serien'); app.key(KEY.OK);
  assert.strictEqual(app.lite.state().zone, 'list');
  app.key(KEY.LEFT);
  assert.strictEqual(app.lite.state().zone, 'osk');
  app.tick(10000);
  assert.strictEqual(app.lite.state().zone, 'osk');
});

test('one search without hits at SVT does not switch later searches to the title list', () => {
  const app = booted({ net: (u) => (/contento-search/.test(u) && /annat/.test(u) ? hits() : (/SearchPage/.test(u) ? hits() : svt(u))) });
  const look = (q) => { let from; app.in.search(q, (err, l, src) => { from = src; }); app.tick(5000); return from; };
  assert.strictEqual(look('serien'), 'GraphQL');
  assert.strictEqual(look('annat'), 'lokal filtrering');
  assert.strictEqual(look('serie'), 'GraphQL');
});

test('search returns to SVT when SVT answers again', () => {
  let up = false;
  const app = booted({ net: (u) => (!up && /contento-search|SearchPage/.test(u) ? undefined : svt(u)) });
  const look = (q) => { let from; app.in.search(q, (err, l, src) => { from = src; }); app.tick(5000); return from; };
  assert.strictEqual(look('serien'), 'lokal filtrering');
  up = true;
  assert.strictEqual(look('annat'), 'GraphQL');
});

test('a source that fails is not asked first the next time', () => {
  const order = [], step = (name, answer) => ({ src: name, run: (c) => { order.push(name); answer(c); } });
  const steps = [step('A', (c) => c({ label: 'nere' })), step('B', (c) => c(null, ['b']))];
  const app = start();
  for (let i = 0; i < 2; i++) { app.in.chain('test', steps, (r) => r && r.length, () => {}); }
  assert.deepStrictEqual(order, ['A', 'B', 'B']);
});

test('home rows that could not be fetched come back when Hem is chosen again', () => {
  let up = false;
  const app = booted({ net: (u) => (up ? svt(u) : undefined) });
  assert.deepStrictEqual(plain(app.lite.shelves()).map((s) => s.key), ['live']);
  up = true;
  app.lite.go('Hem'); app.tick(5000);
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
  assert.deepStrictEqual(shelf(app, 'latest').tiles, ['Serien', 'Annat program']);
});

test('home rows are renewed when the app is shown again after a day, not after a minute', () => {
  let day = 1;
  const app = booted({ net: (u) => (/GridPage|CategoryPageQuery/.test(u) ? list(show('Dag ' + day, '/dag' + day)) : svt(u)) });
  const away = (ms) => { app.hide(true); app.tick(ms); app.hide(false); app.tick(5000); };
  day = 2; away(MIN);
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Dag 1']);
  away(24 * 60 * MIN);
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Dag 2']);
  assert.strictEqual(app.lite.state().shelfKey, 'pop');
});

test('a row that cannot be renewed keeps what it showed', () => {
  let up = true;
  const app = booted({ net: (u) => (up ? svt(u) : undefined) });
  up = false;
  app.hide(true); app.tick(24 * 60 * MIN); app.hide(false); app.tick(5000);
  assert.deepStrictEqual(shelf(app, 'pop').tiles, ['Serien', 'Annat program']);
});

/* Plays a1 with one Swedish track that is a playlist of three parts; ms says how long each part takes. */
function cuesOf(parts, ms) {
  const app = booted({ delay: (u) => { const m = /\/(\d)\.vtt$/.exec(u); return m ? ms[m[1]] : 5; }, net: (u) => {
    const m = /\/(\d)\.vtt$/.exec(u);
    if (m) { return parts[m[1]]; }
    if (/list\.m3u8$/.test(u)) { return '#EXTM3U\n#EXTINF:10,\n0.vtt\n#EXTINF:10,\n1.vtt\n#EXTINF:10,\n2.vtt\n#EXT-X-ENDLIST\n'; }
    return /\/video\/a1$/.test(u) ? video('a1', { subtitleReferences: [{ url: 'https://text.test/sv/list.m3u8', language: 'sv' }] }) : svt(u);
  } });
  open(app, '/video/a1/serien/a1');
  app.tick(5000);
  return app;
}
const vtt = (clock, ...cues) => 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:' + clock * 90000 + ',LOCAL:00:00:00.000\n\n' + cues.join('\n\n');
test('subtitle parts keep their times whichever part arrives first', () => {
  const parts = [vtt(10, '00:01.000 --> 00:03.000\nEtt'), vtt(20, '00:01.000 --> 00:03.000\nTvå'), vtt(30, '00:01.000 --> 00:03.000\nTre')];
  const want = [{ s: 1, e: 3, t: 'Ett' }, { s: 11, e: 13, t: 'Två' }, { s: 21, e: 23, t: 'Tre' }];
  assert.deepStrictEqual(plain(cuesOf(parts, [5, 5, 5]).in.subs.tracks[0].cues), want);
  assert.deepStrictEqual(plain(cuesOf(parts, [900, 5, 5]).in.subs.tracks[0].cues), want);
});

test('a line that spans two subtitle parts is shown once', () => {
  const both = '00:08.000 --> 00:12.000\nÖver gränsen', app = cuesOf([vtt(10, both), vtt(10, both, '00:13.000 --> 00:14.000\nSen'), vtt(10)], [5, 5, 5]);
  app.playVideo(3600, 10); app.tick(300);
  assert.strictEqual(app.ids.subs.textContent, 'Över gränsen');
  app.video.currentTime = 13.5; app.tick(300);
  assert.strictEqual(app.ids.subs.textContent, 'Sen');
  app.video.currentTime = 20; app.tick(300);
  assert.strictEqual(app.ids.subs.textContent, '');
});

test('a subtitle part that is missing does not stop the others', () => {
  const app = cuesOf([undefined, vtt(10, '00:11.000 --> 00:12.000\nTvå'), vtt(10, '00:21.000 --> 00:22.000\nTre')], [5, 5, 5]);
  assert.deepStrictEqual(plain(app.in.subs.tracks[0].cues).map((c) => c.t), ['Två', 'Tre']);
});

/* Random keys, random answers and random failures. The app checks itself after every key (see "vakthund" in app.js):
   a key that should have moved the marker but did not is counted in stuck(). */
test('random keys and bad answers never leave the app stuck', () => {
  const codes = [KEY.LEFT, KEY.UP, KEY.RIGHT, KEY.DOWN, KEY.OK, KEY.BACK, 8, 33, 34, 412, 417, 415, 413, KEY.RED, 48];
  for (let seed = 1; seed <= 20; seed++) {
    let s = seed;
    const rnd = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; };
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const net = (u) => {
      if (!rnd(6)) { return undefined; }
      if (!rnd(15)) { return '<html>'; }
      if (!rnd(15)) { return { data: null }; }
      const m = /\/video\/([^/]+)$/.exec(u);
      if (m) { return video(m[1]); }
      if (/DetailsPage|listables/.test(u)) {
        return details(page('Serien', ...many(rnd(5), (k) => season(k, many(rnd(12), (i) => (rnd(9) ? ep('s' + k + 'e' + i, { name: rnd(3) ? 'Avsnitt ' + (i + 1) : 'Tors ' + (i + 1) + ' nov 19:30' }) : { item: { urls: null } }))))));
      }
      if (/contento-search|SearchPage/.test(u)) { return hits(...many(rnd(9), (i) => ep('h' + i))); }
      return list(...many(rnd(30), (i) => (i % 4 ? show('Serie ' + i, '/serie' + i) : ep('v' + i))));
    };
    const app = start({ net, delay: () => rnd(900) });
    for (let i = 0; i < 250; i++) {
      const code = codes[rnd(codes.length)];
      app.doc.fire('keydown', { keyCode: code }); app.doc.fire('keyup', { keyCode: code });
      app.tick(rnd(4) ? rnd(300) : rnd(6000));
      if (app.lite.playing() && !rnd(3)) { if (!app.lite.playing().started) { app.playVideo(1800, rnd(1700)); } else if (rnd(2) && app.video.onended) { app.endVideo(); } }
      if (!rnd(60)) { app.hide(true); app.tick(rnd(20000)); app.hide(false); }
      const v = app.lite.state();
      if (v.type !== 'browse' && v.n) { assert.ok(v.idx >= 0 && v.idx < v.n, `seed ${seed}, key ${i}: marker at ${v.idx} of ${v.n}`); }
    }
    assert.strictEqual(app.lite.stuck().n, 0, `seed ${seed}: ${JSON.stringify(app.lite.stuck().log)}`);
    assert.deepStrictEqual(Object.keys(app.lite.keys().why).filter((w) => /FEL/.test(w)), [], 'seed ' + seed);
  }
});
