'use strict';
/* Small functions that turn SVT's text and data into what the app shows. */
const test = require('node:test');
const assert = require('node:assert');
const { start, plain, KEY, START } = require('./harness.js');
const { ep, show, list } = require('./fixtures.js');

const app = start();
const f = app.in;
const DAY = 86400000;
const local = (...a) => new Date(...a).getTime();

test('normItem reads an episode', () => {
  const p = f.normItem(ep('abc123', { name: 'Avsnitt <b>5</b> &amp; mer', positionInSeason: 'Säsong 2 — Avsnitt 5', duration: 3540,
    validTo: '2026-12-01T00:00:00+01:00', images: { wide: { id: 77, changed: 1700000000 } }, parent: { __typename: 'TvSeries', name: 'Serien', urls: { svtplay: '/serien' } } }));
  assert.strictEqual(p.name, 'Avsnitt 5 & mer');
  assert.strictEqual(p.svtId, 'abc123');
  assert.deepStrictEqual([p.sn, p.en, p.dur], [2, 5, 59]);
  assert.strictEqual(p.showPath, '/serien');
  assert.strictEqual(p.exp, Date.UTC(2026, 10, 30, 23));
  assert.deepStrictEqual(plain(p.img), { id: '77', changed: '1700000000' });
});

test('normItem drops what cannot be opened', () => {
  for (const bad of [{}, { name: 'X' }, { name: 'X', urls: {} }, { name: 'X', urls: { svtplay: 7 } }, { name: 'X', urls: { svtplay: 'https://other.test/' } }, { name: ' <i></i> ', urls: { svtplay: '/x' } }]) {
    assert.strictEqual(f.normItem(bad), null);
  }
});

test('collect finds titles at any depth, once each, in SVT\'s order', () => {
  const answer = list(show('A', '/a'), { heading: 'B', item: show('b', '/b') }, null, show('A igen', '/a'));
  answer.data.more = [[{ deep: show('C', '/c') }]];
  assert.deepStrictEqual(plain(f.collect(answer)).map((p) => p.name), ['A', 'B', 'C']);
  assert.deepStrictEqual(plain(f.collect(answer, '/a')).map((p) => p.url), ['/b', '/c']);
  assert.deepStrictEqual(plain(f.collect(null)), []);
});

test('episode numbers and titles are read from names', () => {
  assert.strictEqual(f.epNumOf('3. Skuggan'), 3);
  assert.strictEqual(f.epNumOf('Avsnitt 12'), 12);
  assert.strictEqual(f.epNumOf('Del 2 av 8'), 2);
  assert.strictEqual(f.epNumOf('24 timmar'), null);
  assert.strictEqual(f.epNumOf('19:30'), null);
  assert.strictEqual(f.epTitleOf('3. Skuggan'), 'Skuggan');
  assert.strictEqual(f.epTitleOf('Del 2 av 8: Resan'), 'Resan');
});

test('dates are read from the names of daily programmes', () => {           // the clock in the tests stands at 18 November 2026
  assert.strictEqual(f.nameDate('Ons 18 nov 19:30'), local(2026, 10, 18, 19, 30));
  assert.strictEqual(f.nameDate('Idag 19:30'), local(2026, 10, 18, 19, 30));
  assert.strictEqual(f.nameDate('Igår'), local(2026, 10, 17));
  assert.strictEqual(f.nameDate('2025-02-03'), local(2025, 1, 3));
  assert.strictEqual(f.nameDate('3 maj 2024'), local(2024, 4, 3));
  assert.strictEqual(f.nameDate('24 dec'), local(2025, 11, 24), 'a day without a year is the last time it occurred');
  assert.strictEqual(f.nameDate('Skuggan'), 0);
});

test('expiry dates are shown when they matter', () => {
  const at = (ms) => f.expText({ exp: START + ms });
  assert.strictEqual(at(-DAY), 'har gått ut 17 nov');
  assert.strictEqual(at(3600000), 'sista chansen: går ut inom ett dygn');
  assert.strictEqual(at(1.5 * DAY), 'sista chansen: 1 dag kvar (t.o.m. 20 nov)');
  assert.strictEqual(at(30 * DAY), 'kan ses t.o.m. 18 dec');
  assert.strictEqual(at(400 * DAY), '');
  assert.strictEqual(f.expText({ badge: 'Sista chansen' }), 'sista chansen');
  assert.strictEqual(f.expText(null), '');
});

test('Swedish letters sort last, å ä ö', () => {
  const names = ['Öland', 'Zebra', 'Ärlig', 'Åsa', 'École', 'Eva'];
  assert.deepStrictEqual(names.sort((a, b) => (f.sortKey(a) < f.sortKey(b) ? -1 : 1)), ['École', 'Eva', 'Zebra', 'Åsa', 'Ärlig', 'Öland']);
});

test('local search wants every word and puts names that start with the first word on top', () => {
  const l = ['Stora resan', 'Resan hem', 'Hemma', 'Resan'].map((name) => ({ name }));
  assert.deepStrictEqual(plain(f.localSearch('resan', l)).map((p) => p.name), ['Resan hem', 'Resan', 'Stora resan']);
  assert.deepStrictEqual(plain(f.localSearch('Hem resan', l)).map((p) => p.name), ['Resan hem']);
});

test('fmtTime', () => {
  assert.deepStrictEqual([0, 65, 3725, NaN].map((s) => f.fmtTime(s)), ['0:00', '1:05', '1:02:05', '--:--']);
});

test('signatures in addresses never reach the log', () => {
  assert.strictEqual(f.redact('https://lic.test/a?x=1&s=hemligt&token=abc'), 'https://lic.test/a?x=1&s=(dold)&token=(dold)');
  app.lite.log('se https://lic.test/a?s=hemligt');
  app.lite.go('Inställningar');
  app.key(KEY.DOWN); app.key(KEY.DOWN); app.key(KEY.OK);
  assert.match(app.ids.log.textContent, /se https:\/\/lic\.test\/a\?s=\(dold\)/);
  assert.doesNotMatch(app.ids.log.textContent, /hemligt/);
});

test('a list survives being packed for storage', () => {
  const items = plain(f.collect(list(show('A', '/a'), ep('v1', { images: { wide: { id: 1, changed: 2 } } }))));
  const back = plain(f.unpackList(JSON.parse(JSON.stringify(f.packList(items)))));
  for (let i = 0; i < items.length; i++) {
    for (const k of ['name', 'url', 'sub', 'type', 'svtId', 'img', 'desc', 'parent']) { assert.deepStrictEqual(back[i][k], items[i][k], k); }
  }
  assert.deepStrictEqual(plain(f.unpackList([null, 5, ['only a name'], [1, 2]])), []);
  assert.strictEqual(f.packList(Array.from({ length: 60 }, (_, i) => ({ name: 'n' + i, url: '/' + i }))).length, 24);
});

test('subtitles: times, tags and offsets', () => {
  assert.strictEqual(f.vttTime('01:02:03.500'), 3723.5);
  assert.strictEqual(f.vttTime('02:03,250'), 123.25);
  const cues = plain(f.parseVtt('WEBVTT\r\n\r\n1\r\n00:01.000 --> 00:02.500 align:middle\r\n<c.sv>Hej &lt;du&gt;</c>\r\nrad två\r\n\r\nNOTE inget\r\n\r\n00:03.000 --> 00:04.000\r\n', 10, []));
  assert.deepStrictEqual(cues, [{ s: 11, e: 12.5, t: 'Hej <du>\nrad två' }]);
  assert.strictEqual(f.tsMapOffset('WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:04.000\n'), 6);
  assert.strictEqual(f.tsMapOffset('WEBVTT'), 0);
});

test('addresses in playlists are made absolute', () => {
  const base = 'https://cdn.test/a/b/list.m3u8?x=/y/z';
  assert.strictEqual(f.absUrl(base, 'seg1.vtt'), 'https://cdn.test/a/b/seg1.vtt');
  assert.strictEqual(f.absUrl(base, '/c/seg1.vtt'), 'https://cdn.test/c/seg1.vtt');
  assert.strictEqual(f.absUrl(base, 'https://other.test/s'), 'https://other.test/s');
});

test('streams: which are plain HLS, and which are tried first', () => {
  assert.ok(f.isHlsRef({ format: 'hls-cmaf-full', url: 'https://v.test/a.m3u8' }));
  assert.ok(!f.isHlsRef({ format: 'dash-hbbtv', url: 'https://v.test/a.mpd' }));
  assert.ok(!f.isHlsRef({ format: 'hls', url: 'https://v.test/a.m3u8', licenseUrl: 'https://l.test' }));
  const best = (rank, formats) => formats.map((format) => ({ format })).sort((a, b) => rank(b) - rank(a))[0].format;
  assert.strictEqual(best(f.rankRef, ['hls-cmaf-full', 'hls-hevc', 'hls-ts-avc']), 'hls-ts-avc');
  assert.strictEqual(best(f.rankDrmRef, ['dash-full', 'dash-hbbtv-hevc', 'dash-hbbtv-avc']), 'dash-hbbtv-avc');
});

test('licence addresses are found per key system, wherever SVT puts them', () => {
  const found = plain(f.findLicenses({ drm: { widevine: { licenseUrl: 'https://lic.test/wv', certificateUrl: 'https://lic.test/cert', headers: { 'X-A': '1' } } },
    list: [{ keySystem: 'com.microsoft.playready', licenseUrl: 'https://lic.test/pr' }, { type: 'fairplay', url: 'https://lic.test/fp' }] }));
  assert.deepStrictEqual(found, { 'com.widevine.alpha': { url: 'https://lic.test/wv', headers: { 'X-A': '1' }, customData: '' },
    'com.microsoft.playready': { url: 'https://lic.test/pr', headers: {}, customData: '' } });
  assert.deepStrictEqual(plain(f.findLicenses({ rights: { drmCopyProtection: true } })), {});
});

/* A PlayReady object with one record: a made-up header that names a licence address. */
function playready(xml) {
  const text = Buffer.from(xml, 'utf16le'), b = Buffer.alloc(10 + text.length);
  b.writeUInt32LE(b.length, 0); b.writeUInt16LE(1, 4); b.writeUInt16LE(1, 6); b.writeUInt16LE(text.length, 8); text.copy(b, 10);
  return new Uint8Array(b);
}
test('a PlayReady header is read, wrapped and read again', () => {
  const pro = playready('<WRMHEADER><DATA><LA_URL>https://lic.test/?a=1&amp;b=2</LA_URL></DATA></WRMHEADER>');
  assert.strictEqual(f.parsePro(pro).laUrl, 'https://lic.test/?a=1&b=2');
  const box = f.parsePssh(f.proToPssh(pro));
  assert.deepStrictEqual([box.sys, box.dataLen, box.pro.laUrl], ['9a04f07998404286ab92e65be0885f95', pro.length, 'https://lic.test/?a=1&b=2']);
  assert.strictEqual(f.parsePro(new Uint8Array(4)), null);
  assert.strictEqual(f.parsePssh(new Uint8Array(40)), null);
});

test('the encryption scheme is read from an init segment, also a cut-off one', () => {
  const box = (type, ...parts) => { const d = Buffer.concat(parts), h = Buffer.alloc(8); h.writeUInt32BE(d.length + 8, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, d]); };
  const zero = (n) => Buffer.alloc(n), txt = (s) => Buffer.from(s, 'latin1');
  const sinf = box('sinf', box('frma', txt('avc1')), box('schm', zero(4), txt('cbcs'), zero(4)));
  const count = Buffer.from([0, 0, 0, 1]);
  const file = Buffer.concat([box('ftyp', zero(8)), box('moov', box('trak', box('mdia', box('hdlr', zero(8), txt('vide'), zero(12)),
    box('minf', box('stbl', box('stsd', zero(4), count, box('encv', zero(78), sinf)))))))]);
  const t = f.parseInit(new Uint8Array(file)).tracks[0];
  assert.deepStrictEqual([t.handler, t.entry, t.frma, t.schm], ['vide', 'encv', 'avc1', 'cbcs']);
  for (let n = 0; n < file.length; n += 7) { assert.doesNotThrow(() => f.parseInit(new Uint8Array(file.subarray(0, n)))); }
});

test('five channels and seventeen categories, as the README says', () => {
  assert.deepStrictEqual(plain(f.LIVE).map((c) => c[0]), ['SVT1', 'SVT2', 'SVT24', 'SVT Barn', 'Kunskapskanalen']);
  assert.strictEqual(f.GENRES.length, 17);
});
