/* The holder map page's driver (src/ui/mapDriver.ts), run against a played
 * page: the block's loader fades before the first map (its finish() calls
 * back after the fade, and at once when called again), the block's init
 * records what it was given.
 *
 *   - the groups arriving during the loader's fade are what gets drawn,
 *     never overwritten by the groupless first read's late callback
 *   - the page says what it drew (with its groups or not), which is what
 *     keeps the app's "tracing connections" card up until the groups show
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const ts = require('typescript');

function scripts() {
  const src = readFileSync(new URL('../src/ui/mapDriver.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', js)(module, module.exports);
  return module.exports;
}

function page() {
  const posted = [], inits = [], pendingFinish = [];
  const el = () => ({ hidden: false, innerHTML: '', firstChild: null, querySelector: () => null, querySelectorAll: () => [] });
  const canvas = el(), loaderEl = el();
  const stage = { innerHTML: '', querySelector: (q) => (q === '#holderMapCanvas' ? canvas : q === '#holderLoader' ? loaderEl : null), querySelectorAll: () => [] };
  let stopped = false;
  const HM = {
    holderSectionShellHtml: () => '<shell>',
    holderLoader: () => ({
      phase() {},
      // as the block's: the first call fades (calls back later), a later one calls back at once
      finish(cb) { if (stopped) { cb && cb(); return; } stopped = true; pendingFinish.push(cb); },
    }),
    api: () => ({ snapshot: () => ({ seed: 's', view: 'v' }), setFullscreen() {} }),
    initHolderMap: (_c, data) => inits.push(data),
  };
  const window = { HM, ReactNativeWebView: { postMessage: (m) => posted.push(JSON.parse(m)) } };
  const document = { getElementById: () => stage, createElement: () => ({}), head: { appendChild() {} } };
  return { window, document, posted, inits, fade: () => { const cbs = pendingFinish.splice(0); cbs.forEach((cb) => cb && cb()); } };
}
const run = (code, p) => new Function('window', 'document', 'MutationObserver', code)(p.window, p.document, undefined);

const BASE = { top_owners: [{ a: 1 }, { a: 2 }], top10_pct: 10 };
const FULL = { top_owners: [{ a: 1 }, { a: 2 }], clusters: [{ members: ['x'] }], links: [{}] };

test('groups that arrive during the loader\'s fade are drawn, not overwritten by the first read', () => {
  const { DRIVER } = scripts();
  const p = page();
  run(DRIVER, p);
  p.window.DIDO_MAP.feed({ base: BASE, full: null, state: 'full', info: {} });
  p.window.DIDO_MAP.feed({ base: BASE, full: FULL, state: 'done', info: {} });
  assert.equal(p.inits.length, 0, 'nothing is drawn before the fade ends');
  p.fade();
  assert.equal(p.inits.length, 1, 'one map is drawn');
  assert.ok(p.inits.at(-1).clusters.length, 'and it has the groups');
  assert.deepEqual(p.posted.filter((m) => m.t === 'mounted').map((m) => m.full), [true]);
});

test('the first read draws first, then the groups replace it, and the page says which it drew', () => {
  const { DRIVER } = scripts();
  const p = page();
  run(DRIVER, p);
  p.window.DIDO_MAP.feed({ base: BASE, full: null, state: 'full', info: {} });
  p.fade();
  assert.equal(p.inits.at(-1).pending, true, 'the top holders, marked as waiting for their groups');
  p.window.DIDO_MAP.feed({ base: BASE, full: FULL, state: 'done', info: {} });
  assert.ok(p.inits.at(-1).clusters.length);
  assert.deepEqual(p.posted.filter((m) => m.t === 'mounted').map((m) => m.full), [false, true]);
});
