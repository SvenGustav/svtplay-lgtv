'use strict';
/* A series page: which episodes there are, in which order, and which one comes next. */
const test = require('node:test');
const assert = require('node:assert');
const { start, plain, START } = require('./harness.js');
const { ep, numbered, show, season, page, twoSeasons } = require('./fixtures.js');

const app = start();
const f = app.in;
const DAY = 86400000;
const model = (pg) => f.parseDetails(pg, '/serien');
const ids = (m) => plain(m.items.map((p) => p.svtId));
const labels = (m) => plain(m.items.map((p) => p.lbl));
/* What the viewer has seen: id → minutes watched of 60, in the order watched. */
function watched(...list) {
  const prog = {};
  list.forEach(([id, min], i) => { prog[id] = { p: min * 60, d: 3600, t: START - DAY + i, n: id, u: '', i: null, sp: '/serien' }; if (min >= 58) { prog[id].f = 1; } });
  f.setProg(prog);
}
test.beforeEach(() => { watched(); });

test('seasons play in number order whatever order SVT sends them in', () => {
  const m = model(twoSeasons());
  assert.deepStrictEqual(ids(m), ['a1', 'a2', 'a3', 'b1', 'b2']);
  assert.deepStrictEqual(labels(m), ['S1 · Avsnitt 1', 'S1 · Avsnitt 2', 'S1 · Avsnitt 3', 'S2 · Avsnitt 1', 'S2 · Avsnitt 2']);
  assert.strictEqual(m.info.incomplete, false);
});

test('episode ten comes after episode nine', () => {
  const m = model(page('Serien', season(1, [10, 9, 2, 1, 3, 4, 5, 6, 7, 8].map((n) => ep('e' + n, { name: n + '. Titel' })))));
  assert.deepStrictEqual(ids(m), ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e10']);
  assert.strictEqual(m.items[1].lbl, 'S1 · Avsnitt 2 · Titel');
});

test('clips and interpreted versions are kept out of the episodes', () => {
  const clip = { heading: 'Bakom', item: { __typename: 'Clip', name: 'Bakom', videoSvtId: 'c1', urls: { svtplay: '/klipp/c1/bakom' } } };
  const m = model(page('Serien', { id: 'clips', name: 'Klipp', items: [clip] }, { id: 'acc', selectionType: 'accessibility', name: 'Teckenspråkstolkat', items: [numbered('t1', 1)] },
    season(1, [numbered('a1', 1)]), { id: 'upcoming', name: 'Kommande', items: [numbered('u1', 2)] }, { id: 'related', name: 'Mer', items: [show('Annat', '/annat')] }));
  assert.deepStrictEqual(plain(m.items.map((p) => [p.svtId, p.kind])), [['a1', 'ep'], ['t1', 'acc'], ['c1', 'extra']]);
  assert.strictEqual(m.nEp, 1);
});

test('the same episode in two lists is shown once', () => {
  const m = model(page('Serien', { id: 'latest', name: 'Senaste', items: [numbered('a2', 2)] }, season(1, [numbered('a1', 1), numbered('a2', 2)])));
  assert.deepStrictEqual(ids(m), ['a1', 'a2']);
  assert.deepStrictEqual(plain(m.info.dropped), ['Senaste (1)']);
});

test('a daily programme is ordered by date and starts with the latest', () => {
  const m = model(page('Nyheter', { id: 'x', name: 'Avsnitt', items: [ep('d18', { name: 'Ons 18 nov 19:30' }), ep('d17', { name: 'Tis 17 nov 19:30' }), ep('d16', { name: 'Mån 16 nov 19:30' })] }));
  assert.ok(m.daily);
  assert.deepStrictEqual(ids(m), ['d16', 'd17', 'd18']);
  assert.strictEqual(m.items[f.pickStart(m, '/nyheter').i].svtId, 'd18');
});

test('a list that looks cut off is marked', () => {
  assert.match(model(page('S', season(1, [numbered('a1', 1), numbered('a4', 4)]))).info.why, /2 nummer saknas/);
  assert.match(model(page('S', Object.assign(season(1, [numbered('a1', 1)]), { totalCount: 9 }))).info.why, /1 av 9/);
  assert.match(model(page('S', Object.assign(season(1, [numbered('a1', 1)]), { paging: { hasNextPage: true } }))).info.why, /fler finns/);
});

test('a second answer fills in only what the first one lacked', () => {
  const a = f.detUnits(page('S', season(1, [numbered('a1', 1), numbered('a3', 3)])), '/serien');
  const b = f.detUnits(page('S', season(1, [numbered('a1', 1), numbered('a2', 2), numbered('a3', 3)]), season(2, [numbered('b1', 1)])), '/serien');
  assert.strictEqual(f.detMerge(a, b), 2);
  const m = f.detBuild(a, '/serien');
  assert.deepStrictEqual(ids(m), ['a1', 'a2', 'a3', 'b1']);
  assert.strictEqual(m.info.incomplete, false);
});

test('several seasons in one single list still play season by season', () => {
  const items = [];
  for (const s of [2, 1]) { for (const n of [1, 2, 3]) { items.push(ep('s' + s + 'e' + n, { name: 'Titel ' + s + n, positionInSeason: 'Säsong ' + s + ' — Avsnitt ' + n })); } }
  const m = model(page('Serien', { id: 'x', name: 'Avsnitt', items }));
  assert.deepStrictEqual(ids(m), ['s1e1', 's1e2', 's1e3', 's2e1', 's2e2', 's2e3']);
  assert.strictEqual(m.items[3].lbl, 'S2 · Avsnitt 1 · Titel 21');
  assert.strictEqual(m.items[3].code, 'S2A1');
  assert.strictEqual(m.info.incomplete, false);
});

test('an episode is recognised by address when one of two answers lacks its video id', () => {
  const noId = (id, n) => { const t = numbered(id, n); delete t.item.videoSvtId; return t; };
  const a = f.detUnits(page('S', season(1, [noId('a1', 1), noId('a2', 2)])), '/serien');
  const b = f.detUnits(page('S', season(1, [numbered('a1', 1), numbered('a2', 2), numbered('a3', 3)])), '/serien');
  assert.strictEqual(f.detMerge(a, b), 1);
  assert.deepStrictEqual(labels(f.detBuild(a, '/serien')), ['S1 · Avsnitt 1', 'S1 · Avsnitt 2', 'S1 · Avsnitt 3']);
  const m = model(page('S', { id: 'latest', name: 'Senaste', items: [noId('a2', 2)] }, season(1, [numbered('a1', 1), numbered('a2', 2)])));
  assert.deepStrictEqual(ids(m), ['a1', 'a2']);
});

test('two versions that share an address but have their own video ids are both kept', () => {
  const m = model(page('S', season(1, [numbered('a1', 1)]), { id: 'acc', selectionType: 'accessibility', name: 'Syntolkat', items: [ep('t1', { name: 'Avsnitt 1', urls: { svtplay: '/video/a1/serien/a1' } })] }));
  assert.deepStrictEqual(ids(m), ['a1', 't1']);
});

test('odd answers give an empty page, not a crash', () => {
  for (const d of [null, {}, { associatedContent: 5 }, { associatedContent: [null, 7, {}, { items: null }, { name: 3, items: [null, {}, { item: null }, { item: { urls: null } }] }] }, { modules: [{ selections: [null] }] }]) {
    const m = model(d);
    assert.strictEqual(m.items.length, 0);
    assert.strictEqual(f.pickStart(m, '/serien'), null);
  }
});

test('next goes into the next season and stops at the end', () => {
  const m = model(twoSeasons()), after = (id) => { const n = f.modelNext(m, f.modelFind(m, id)); return n < 0 ? null : m.items[n].svtId; };
  assert.strictEqual(after('a1'), 'a2');
  assert.strictEqual(after('a3'), 'b1');
  assert.strictEqual(after('b2'), null);
  assert.strictEqual(f.modelNext(m, -1), -1);
});

test('next skips episodes that have expired', () => {
  const m = model(page('S', season(1, [numbered('a1', 1), ep('a2', { name: 'Avsnitt 2', validTo: '2026-11-01T00:00:00Z' }), numbered('a3', 3)])));
  assert.strictEqual(m.items[f.modelNext(m, 0)].svtId, 'a3');
});

test('the start button: first, resume, next, again', () => {
  const m = model(twoSeasons()), pick = () => { const p = f.pickStart(m, '/serien'); return [p.mode, m.items[p.i].svtId]; };
  assert.deepStrictEqual(pick(), ['start', 'a1']);
  watched(['a1', 60], ['a2', 20]);
  assert.deepStrictEqual(pick(), ['resume', 'a2']);
  watched(['a1', 60], ['a2', 60], ['a3', 60]);
  assert.deepStrictEqual(pick(), ['next', 'b1']);
  watched(['b1', 60], ['b2', 60]);
  assert.deepStrictEqual(pick(), ['done', 'a1']);
});
