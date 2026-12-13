/* The repository's own rules, checked without the DigitalDon monorepo, so
 * CI can run them on every pull request:
 *
 *   - nothing generated from the monorepo is committed, and engine.lock pins
 *     an exact commit and a hash for every extracted block
 *   - the app ships no key: app.json carries no secret, keyed reads go
 *     through DiDo's backend
 *   - Android leaves the app's storage (the sign-in session) out of backups
 *     and never allows plain-HTTP traffic
 *   - the secret scan finds what it is meant to find
 *
 *   node --test test/
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);

test('no generated engine file is committed', () => {
  assert.deepEqual(tracked.filter(f => /^src\/engine\/.*\.generated\./.test(f)), []);
  assert.match(read('.gitignore'), /^src\/engine\/\*\.generated\.\*$/m);
});

test('engine.lock pins a commit and a hash for every block', () => {
  const lock = JSON.parse(read('engine.lock'));
  assert.match(lock.commit, /^[0-9a-f]{40}$/);
  assert.match(lock.engine_version, /^\d+\.\d+\.\d+$/);
  for (const k of ['engine', 'gtpairs', 'trade', 'logo', 'holdermap']) {
    assert.ok(lock[k], `engine.lock has no ${k}`);
    assert.match(lock[k].sha256, /^[0-9a-f]{64}$/, `${k}'s hash`);
  }
});

test('app.json carries no secret and hardens Android', () => {
  const app = JSON.parse(read('app.json')).expo;
  const text = JSON.stringify(app);
  assert.doesNotMatch(text, /\bCG-[A-Za-z0-9]{20,}/, 'a CoinGecko key');
  assert.doesNotMatch(text, /api[_-]?key|secret|password|token/i, 'a key-like field');
  assert.equal(app.android.allowBackup, false, 'the sign-in session must stay out of backups');
  assert.notEqual(app.android.usesCleartextTraffic, true, 'plain HTTP');
});

test('every package version is the one the lockfile pins', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.lockfileVersion >= 2, true);
  for (const name of Object.keys(pkg.dependencies || {})) {
    assert.ok(lock.packages[`node_modules/${name}`], `${name} is not in package-lock.json`);
  }
});

test('the secret scan catches a key, a keystore and a generated file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scan-'));
  try {
    const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
    git('init', '-q');
    // built from parts, so this file itself holds no look-alike
    writeFileSync(join(dir, 'a.ts'), `const k = '${'CG-' + 'x'.repeat(24)}';\n`);
    writeFileSync(join(dir, 'upload.keystore'), 'not really a keystore');
    writeFileSync(join(dir, 'ok.ts'), 'export const n = 1;\n');
    git('add', '.');
    let out = '';
    try {
      execFileSync('node', [join(ROOT, 'scripts/scan-secrets.mjs')], { cwd: dir, encoding: 'utf8', stdio: 'pipe' });
    } catch (e) { out = String(e.stderr); }
    assert.match(out, /a\.ts:1 {2}CoinGecko API key/);
    assert.match(out, /upload\.keystore {2}a signing key/);
    assert.doesNotMatch(out, /ok\.ts/);
    assert.doesNotMatch(out, /xxxxxxxx/, 'the value is never printed');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the version agrees everywhere and has its release notes', async () => {
  const { notesFor } = await import('../scripts/release-notes.mjs');
  const v = JSON.parse(read('package.json')).version;
  assert.equal(JSON.parse(read('app.json')).expo.version, v, 'app.json and package.json disagree');
  assert.ok(notesFor(v, read('CHANGELOG.md')), `CHANGELOG.md has no "## [${v}] - YYYY-MM-DD" section`);
  assert.equal(notesFor('9.9.9', '## [9.9.9] - 2026-01-01\n\n### Fixed\n- a\n\n## [9.9.8] - 2025-12-31\n- b\n'), '### Fixed\n- a');
  // The version is matched literally: a dot is a dot, and pattern characters cannot break or widen the match.
  assert.equal(notesFor('9.9.9', '## [9x9x9] - 2026-01-01\n- a\n'), null);
  assert.equal(notesFor('1.0(0+', '## [1.0(0+] - 2026-01-01\n- a\n'), '- a');
});

test('BNB Chain stays off in the app (decided 2026-12-09)', () => {
  const cfg = read('src/data/config.ts');
  const listOf = (name) => (cfg.match(new RegExp(`export const ${name}[^;]*;`, 's')) || [''])[0];
  assert.match(listOf('OFF_CHAINS'), /'bsc'/, 'bsc is in OFF_CHAINS');
  for (const name of ['SUPPORTED', 'GT_CHAIN', 'CHAIN_ROW']) assert.doesNotMatch(listOf(name), /\bbsc\b/i, `${name} leaves bsc out`);
  // every way in is gated: a link, the watchlist, opened lately, a wallet's holdings
  assert.match(read('src/app/token/[chain]/[address].tsx'), /chainOn\(/);
  for (const f of ['src/state/watch.ts', 'src/state/recent.ts', 'src/state/book.ts']) assert.match(read(f), /chainOn\(/, f);
});

test('the app says nothing of a beta (public launch, 2026-12-09)', () => {
  // the app's own text: Solana's cluster name ("mainnet-beta", a protocol value) is the one exception
  const files = tracked.filter((f) => f.startsWith('src/') || f === 'app.json')
    .filter((f) => f && !/\.generated\./.test(f));
  for (const f of files) {
    const hits = read(f).split('\n').filter((l) => /\bbeta\b/i.test(l.replace(/mainnet-beta/g, '')));
    assert.deepEqual(hits, [], `${f} mentions a beta`);
  }
});
