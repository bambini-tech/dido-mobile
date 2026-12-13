#!/usr/bin/env node
/* Pull DigitalDon's analysis engine (and DiDo's GeckoTerminal pair parser)
 * out of a DigitalDon monorepo checkout, the one supported way: the
 * monorepo's own shared/engine/extract.mjs. Never copy the block by hand: a
 * hand copy is a third engine the parity gate cannot see.
 *
 *   DIGITALDON_DIR=../DigitalDon node tools/sync-engine.mjs           # write + check against engine.lock
 *   DIGITALDON_DIR=../DigitalDon node tools/sync-engine.mjs --lock    # write + record a new engine.lock
 *   node tools/sync-engine.mjs --check                                # generated files match engine.lock
 *
 * Writes (gitignored):
 *   src/engine/engine.generated.js    the ENGINE block, CommonJS (module.exports = DD)
 *   src/engine/gtpairs.generated.js   DiDo's GTPAIRS block, CommonJS
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src', 'engine');
const LOCK = join(ROOT, 'engine.lock');
const FILES = { engine: 'engine.generated.js', gtpairs: 'gtpairs.generated.js', trade: 'trade.generated.js', logo: 'logo.generated.js', holdermap: 'holdermap.generated.js' };
/* DiDo's trading modules, in DiDo's own load order (dido/test/flow.test.mjs):
 * DOM-free, the trade state machine and the transaction check among them. */
const TRADE_MODULES = ['host.js', 'wallet.js', 'verify.js', 'api.js', 'journal.js', 'settings.js', 'terms.js', 'flow.js', 'position.js', 'history.js'];
const sha = (s) => createHash('sha256').update(s).digest('hex');
const args = new Set(process.argv.slice(2));

function fail(msg) { console.error(`sync-engine: ${msg}`); process.exit(1); }

function readLock() {
  if (!existsSync(LOCK)) return null;
  return JSON.parse(readFileSync(LOCK, 'utf8'));
}

/* The generated files carry their own hash line; --check reads it back. */
function check() {
  const lock = readLock();
  if (!lock) fail('engine.lock missing');
  for (const [key, file] of Object.entries(FILES)) {
    const p = join(OUT, file);
    if (!existsSync(p)) fail(`${file} missing: run DIGITALDON_DIR=<monorepo> npm run sync-engine`);
    const body = readFileSync(p, 'utf8').split('\n/*BODY*/\n')[1];
    if (body === undefined || sha(body) !== lock[key].sha256) fail(`${file} does not match engine.lock (${key}): re-sync, or --lock to move to the new engine on purpose`);
  }
  console.log(`engine ${lock.engine_version} @ ${lock.commit.slice(0, 12)}: generated files match engine.lock`);
}

function block(src, start, end, where) {
  const a = src.indexOf(start), b = src.indexOf(end);
  if (a < 0 || b < 0 || b < a) fail(`${start} … ${end} not found in ${where}`);
  return src.slice(a, b + end.length);
}

async function sync() {
  const dir = process.env.DIGITALDON_DIR;
  if (!dir) fail('set DIGITALDON_DIR to a DigitalDon monorepo checkout');
  const mono = resolve(ROOT, dir);
  const extract = join(mono, 'shared', 'engine', 'extract.mjs');
  if (!existsSync(extract)) fail(`${extract} not found: is DIGITALDON_DIR the monorepo?`);
  const E = await import(pathToFileURL(extract).href);
  const engineVersion = E.readEngineVersion();
  const engineSrc = E.extractEngineSource();
  const gtSrc = block(readFileSync(join(mono, 'dido', 'src', 'dido.js'), 'utf8'),
    '/*GTPAIRS-START*/', '/*GTPAIRS-END*/', 'dido/src/dido.js');
  const allowlistText = readFileSync(join(mono, 'dido-backend', 'allowlist.json'), 'utf8');
  const allowlist = JSON.stringify(JSON.parse(allowlistText));
  const tradeSrc = TRADE_MODULES.map((f) => `/* -- dido/src/trade/${f} -- */\n` + readFileSync(join(mono, 'dido', 'src', 'trade', f), 'utf8'))
    .join('\n').split('{{TRADE_ALLOWLIST}}').join(allowlist);
  if (tradeSrc.includes('{{')) fail('an unfilled placeholder is left in the trade modules');
  /* wallet.js loads DiDo's WalletConnect bundle by URL (dido/wc), a dynamic
     import the app's bundler cannot take. It becomes a call to the app's own
     loader (the factory's `loadModule`), exactly one, so nothing else moves. */
  const dyn = tradeSrc.split('await import(c.src)').length - 1;
  if (dyn !== 1 || /\bimport\(/.test(tradeSrc.split('await import(c.src)').join(''))) fail(`expected exactly one dynamic import (wallet.js WalletConnect), found ${dyn}: look at the trade modules before re-locking`);
  const tradeOut = tradeSrc.split('await import(c.src)').join('await loadModule(c.src)');
  /* DigitalDon's mark (website/assets/digitaldon/logo-mark.svg, the one DiDo's
     band draws): one even-odd path, drawn by Skia. */
  const logoSvg = readFileSync(join(mono, 'website', 'assets', 'digitaldon', 'logo-mark.svg'), 'utf8');
  const logoPaths = [...logoSvg.matchAll(/<path\b[^>]*\bd="([^"]+)"/g)].map((m) => m[1]);
  const viewBox = (logoSvg.match(/viewBox="([^"]+)"/) || [])[1];
  if (logoPaths.length !== 1 || !viewBox) fail('logo-mark.svg is no longer one path with a viewBox: look at it before re-locking');
  /* The holder map (webapp/index.html HOLDERMAP blocks, through the monorepo's
     own shared/holdermap/extract.mjs, as the widget and DiDo take it), on a page
     of its own for the app's WebView: DiDo's design tokens and base classes
     (dido/src/dido.css), the engine for DD, the host's esc, and the block. The
     page exposes the block's entry points; the app drives it (src/ui/HolderMap.tsx). */
  const HM = await import(pathToFileURL(join(mono, 'shared', 'holdermap', 'extract.mjs')).href);
  const hm = HM.extractHolderMapChecked();
  const didoCss = readFileSync(join(mono, 'dido', 'src', 'dido.css'), 'utf8');
  const rootBlocks = [...didoCss.matchAll(/^:root(?:\[data-theme="dark"\])?\s*\{[^}]*\}/gm)].map((m) => m[0]);
  const baseRules = ['mono', 'num', 'cap', 'flag', 'link-quiet'].map((c) => {
    const m = didoCss.match(new RegExp(`^\\.${c}\\s*\\{[^}]*\\}`, 'm'));
    if (!m) fail(`dido.css has no .${c} rule: look at it before re-locking`);
    return m[0];
  });
  if (rootBlocks.length < 2) fail('dido.css :root token blocks not found');
  for (const tok of HM.HOST_CONTRACT.tokens) if (!rootBlocks.join('\n').includes(tok + ':')) fail(`dido.css does not define ${tok}, which the holder map reads`);
  const scriptSafe = (js) => { if (/<\/script/i.test(js)) fail('a script block contains </script>'); return js; };
  const holdermapPage = '<!DOCTYPE html><html data-theme="dark"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">'
    + '<style>\n' + rootBlocks.join('\n') + '\n' + baseRules.join('\n') + '\n' + hm.css + '\n'
    + 'html,body{margin:0;height:100%;background:transparent;color:var(--ink);font-family:system-ui,sans-serif;-webkit-tap-highlight-color:transparent;overflow:hidden}'
    + '#stage{position:absolute;inset:0}#stage .holder-map-section,#stage .holder-map-wrap{height:100%}\n'
    // the host's overrides, as DiDo's stage makes them (dido/src/dido.css .dd-stage): the map is the
    // whole field on the app's own water, so the panel's frame, its card floor and its page furniture
    // (title, legend, foot, export row, signal flags) give way; the app draws its own title.
    + '#stage .holder-map-wrap,#stage .holder-map-wrap.is-fullscreen{position:absolute;inset:0;margin:0;border:0;border-radius:0;background:transparent;box-shadow:none}'
    + '#stage .holder-map-wrap::after{box-shadow:none;background:none}#stage .hm-loader{background:transparent}'
    + '#stage .holder-map-wrap .holder-map-canvas{height:100%}'
    + '#stage .holder-map-title,#stage .holder-legend,#stage .holder-map-foot,#stage .holder-export-row,#stage #holderSignalsSlot{display:none}'
    // the phone's foot (owner, 2026-12-07): the token's name and logo live in the app's own top line, so
    // the block's nameplate gives way, and the groups become small pills that wrap, every one in view and
    // one tap away, never a row that scrolls past a pinned card. The app's fullscreen is its own, so the
    // block's fullscreen chip goes too. Text in a pill never wraps.
    + '#stage [hidden],#stage #holderFullscreen,#stage .hm-token{display:none!important}'
    + '#stage .hm-rail{padding:8px 12px 0}'
    + '#stage .hm-index{flex-wrap:wrap;overflow:visible;gap:6px}'
    + '#stage .hm-idx{min-width:0;flex:0 0 auto;display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;white-space:nowrap}'
    + '#stage .hm-idx svg,#stage .hm-idx .n span{display:none}'
    + '#stage .hm-idx .n{flex-wrap:nowrap;font-family:var(--mono);font-size:11.5px;font-weight:600;gap:6px}'
    + '#stage .hm-idx .p{font-size:11px;color:var(--mute)}#stage .hm-idx .p::before{content:"\\00b7  "}'
    + '#stage .hm-idx__own{white-space:nowrap;font-size:8px;padding:2px 5px}'
    + '#stage .hm-idx:hover{transform:none}\n</style></head><body><div id="stage"></div>\n'
    + '<script>\n' + scriptSafe(E.extractEngineSource()) + '\n</script>\n<script>\n(function () {\n\'use strict\';\n'
    + "const esc = (s) => String(s == null ? '' : s).replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' })[c]);\n"
    + scriptSafe(hm.js)
    + '\nwindow.HM = { holderSectionShellHtml, holderLoader, initHolderMap, api: () => holderMapApi, DD };\n})();\n</script></body></html>\n';
  let commit = 'unknown', dirty = false;
  try {
    commit = execFileSync('git', ['-C', mono, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    dirty = execFileSync('git', ['-C', mono, 'status', '--porcelain', '--', 'webapp/index.html', 'dido/src/dido.js', 'dido/src/trade', 'dido-backend/allowlist.json', 'website/assets/digitaldon/logo-mark.svg', 'shared/engine', 'shared/holdermap', 'dido/src/dido.css'], { encoding: 'utf8' }).trim() !== '';
  } catch (e) { /* not a git checkout: the hashes still pin the bytes */ }
  const didoVersion = readFileSync(join(mono, 'dido', 'VERSION'), 'utf8').trim();

  const bodies = {
    engine: engineSrc + '\n',
    gtpairs: gtSrc + '\nmodule.exports = { gtPairFromPool, gtPairsFromPayload };\n',
    /* One function, called with the app's HOST and its stand-ins for the
       browser's globals (lib/trade.ts): the same shape DiDo's tests use. */
    logo: `module.exports = ${JSON.stringify({ viewBox: viewBox.split(/\s+/).map(Number), d: logoPaths[0], evenOdd: /fill-rule="evenodd"/.test(logoSvg) })};\n`,
    holdermap: `module.exports = ${JSON.stringify(holdermapPage)};\n`,
    trade: 'module.exports = function (HOST, DD, window, document, localStorage, sessionStorage, fetch, location, crypto, loadModule) {\n'
      + "'use strict';\n" + tradeOut
      + '\nreturn { API, createFlow, createPosition, positionView, VERIFY, B64, JOURNAL, WALLET, SETTINGS, TERMS, HISTORY, HOST_OK };\n};\n',
  };
  const banner = (what) => `/* GENERATED by tools/sync-engine.mjs — do not edit, do not commit.\n`
    + `   ${what} from DigitalDon @ ${commit}${dirty ? ' (uncommitted changes)' : ''},\n`
    + `   ENGINE_VERSION ${engineVersion}, DiDo ${didoVersion}. */\n/*BODY*/\n`;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, FILES.engine), banner('webapp/index.html ENGINE block') + bodies.engine);
  writeFileSync(join(OUT, FILES.gtpairs), banner('dido/src/dido.js GTPAIRS block') + bodies.gtpairs);
  writeFileSync(join(OUT, FILES.trade), banner(`dido/src/trade/{${TRADE_MODULES.join(',')}} with dido-backend/allowlist.json`) + bodies.trade);
  writeFileSync(join(OUT, FILES.logo), banner('website/assets/digitaldon/logo-mark.svg') + bodies.logo);
  writeFileSync(join(OUT, FILES.holdermap), banner('webapp/index.html HOLDERMAP blocks, the ENGINE block and dido/src/dido.css tokens') + bodies.holdermap);
  writeFileSync(join(OUT, 'meta.generated.json'), JSON.stringify({ engine_version: engineVersion, commit, dido_version: didoVersion }) + '\n');

  const next = {
    commit, engine_version: engineVersion, dido_version: didoVersion,
    engine: { sha256: sha(bodies.engine) }, gtpairs: { sha256: sha(bodies.gtpairs) }, trade: { sha256: sha(bodies.trade) }, logo: { sha256: sha(bodies.logo) }, holdermap: { sha256: sha(bodies.holdermap) },
  };
  if (args.has('--lock')) {
    if (dirty) fail('the monorepo has uncommitted engine changes: lock only a committed engine');
    writeFileSync(LOCK, JSON.stringify(next, null, 2) + '\n');
    console.log(`engine.lock: ENGINE_VERSION ${engineVersion} @ ${commit.slice(0, 12)}`);
    return;
  }
  check();
}

if (args.has('--check')) check(); else await sync();
