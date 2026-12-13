#!/usr/bin/env node
/* The release notes for the app's current version, from CHANGELOG.md.

   node scripts/release-notes.mjs            prints the version's section
   node scripts/release-notes.mjs --version  prints the version only

   The version lives in package.json and app.json (expo.version); both must
   agree, and CHANGELOG.md must hold a section headed `## [X.Y.Z] - date`.
   The release workflow tags `vX.Y.Z` and publishes this text; anything
   missing fails it rather than publishing an empty release. */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const fail = (m) => { console.error(`release-notes: ${m}`); process.exit(1); };

export function notesFor(version, changelog) {
  const lines = changelog.split('\n');
  // Every character that means something in a pattern is escaped, not only the dots.
  const literal = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const head = new RegExp(`^## \\[${literal}\\] - \\d{4}-\\d{2}-\\d{2}\\s*$`);
  const at = lines.findIndex(l => head.test(l));
  if (at < 0) return null;
  let end = lines.findIndex((l, i) => i > at && /^## \[/.test(l));
  if (end < 0) end = lines.length;
  const body = lines.slice(at + 1, end).join('\n').trim();
  return body || null;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const version = JSON.parse(read('package.json')).version;
  const app = JSON.parse(read('app.json')).expo.version;
  if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`package.json version "${version}" is not X.Y.Z`);
  if (app !== version) fail(`app.json says ${app}, package.json says ${version}`);
  if (process.argv.includes('--version')) { console.log(version); process.exit(0); }
  const notes = notesFor(version, read('CHANGELOG.md'));
  if (!notes) fail(`CHANGELOG.md has no "## [${version}] - YYYY-MM-DD" section with text`);
  console.log(notes);
}
