'use strict';
/* webOS 3.x runs Chromium 38. A newer word in app.js stops the whole app from starting, so the rule is checked here. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const acorn = require('acorn');

const dir = path.join(__dirname, '..', 'app');
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');

/* Added after Chromium 38. core-js would supply some of them, but app.js loads it late, so app.js must not rely on that. */
const TOO_NEW = ('append prepend before after replaceWith replaceChildren closest toggleAttribute insertAdjacentElement ' +
  'includes find findIndex findLast fill from of flat flatMap at copyWithin startsWith endsWith repeat padStart padEnd trimStart trimEnd ' +
  'matchAll replaceAll codePointAt normalize raw assign values entries fromEntries getOwnPropertyDescriptors allSettled any finally ' +
  'composedPath isInteger isSafeInteger').split(' ');
const TOO_NEW_GLOBALS = ('fetch URLSearchParams Proxy Reflect Symbol Map Set WeakMap WeakSet Promise BigInt globalThis queueMicrotask structuredClone ' +
  'IntersectionObserver ResizeObserver AbortController TextDecoder TextEncoder requestIdleCallback').split(' ');

function walk(node, visit) {
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return; }
  if (!node || typeof node.type !== 'string') { return; }
  visit(node);
  Object.keys(node).forEach((k) => { if (node[k] && typeof node[k] === 'object') { walk(node[k], visit); } });
}
function tooNew(source) {
  const found = [];
  walk(acorn.parse(source, { ecmaVersion: 5, sourceType: 'script', locations: true }), (n) => {
    const c = n.type === 'CallExpression' ? n.callee : null;
    if (c && c.type === 'MemberExpression' && !c.computed && TOO_NEW.includes(c.property.name)) { found.push(`line ${n.loc.start.line}: .${c.property.name}()`); }
    if (n.type === 'Identifier' && TOO_NEW_GLOBALS.includes(n.name)) { found.push(`line ${n.loc.start.line}: ${n.name}`); }
  });
  return found;
}

test('the app and its bundled libraries are ES5', () => {
  const files = ['app.js'].concat(fs.readdirSync(path.join(dir, 'lib')).map((f) => 'lib/' + f));
  assert.strictEqual(files.length, 4);
  for (const f of files) { assert.doesNotThrow(() => acorn.parse(read(f), { ecmaVersion: 5, sourceType: 'script' }), f + ' is not ES5'); }
});

test('app.js uses no method or global that is newer than Chromium 38', () => {
  assert.deepStrictEqual(tooNew(read('app.js')), []);
});

test('the check above does notice newer code', () => {
  assert.throws(() => tooNew('var f = () => 1;'));
  assert.deepStrictEqual(tooNew('[1].includes(1);\nnew Map();').length, 2);
});

test('index.html loads app.js as a plain script', () => {
  const tags = read('index.html').match(/<script\b[^>]*>/g);
  assert.deepStrictEqual(tags, ['<script src="app.js">']);
});

test('style.css uses no layout or value that is newer than Chromium 38', () => {
  const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const bad of [/display:\s*(inline-)?grid/, /position:\s*sticky/, /var\(--/, /\bgap:/, /\binset:/, /#[0-9a-f]{8}\b/i, /\b(clamp|min|max)\(/, /backdrop-filter/, /:(is|where|has|focus-visible|focus-within)\b/, /@supports|@layer|@container/]) {
    assert.doesNotMatch(css, bad);
  }
  for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {       // unprefixed animation arrived in Chromium 43
    if (/(^|[;\s])animation:/.test(m[2])) { assert.match(m[2], /-webkit-animation:/, m[1].trim()); }
  }
});
