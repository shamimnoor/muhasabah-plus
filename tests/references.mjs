/* Every local file the app refers to must exist with exactly the same letter case.
 * Netlify serves paths case-insensitively, but local development, the service worker's
 * precache list and other hosts do not, so a reference such as /widgets/widgetStore.js to a
 * file named widgetstore.js works in production and silently breaks everywhere else. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import assert from 'node:assert/strict';

const root = new URL('..', import.meta.url).pathname;
const SKIP = new Set(['node_modules', '.git', '.netlify', 'tests', 'tools', 'android']);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name), info = statSync(path);
    if (info.isDirectory()) walk(path);
    else if (/\.(html|js|css|webmanifest|mts|ts)$/.test(name) || /^widgets\/.*\.json$/.test(path.slice(root.length))) files.push(path);
  }
})(root);

/* Exact-case existence: the name must appear in its directory listing as written. */
const listings = new Map();
function existsExact(path) {
  let current = root.replace(/\/$/, '');
  for (const part of path.split('/').filter(Boolean)) {
    if (!listings.has(current)) {
      try { listings.set(current, new Set(readdirSync(current))); } catch { listings.set(current, new Set()); }
    }
    if (!listings.get(current).has(part)) return false;
    current = join(current, part);
  }
  return true;
}

const refs = new Map();
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(/["'`(=]\s*(\/(?:pwa|assets|icons|fonts|data|widgets|legal|i18n)\/[A-Za-z0-9_\-./]*\.[A-Za-z0-9]{2,11})/g)) {
    if (!refs.has(match[1])) refs.set(match[1], new Set());
    refs.get(match[1]).add(file.slice(root.length));
  }
}
assert.ok(refs.size > 100, 'expected to find the app\'s file references');

const problems = [];
for (const [path, from] of refs) {
  if (existsExact(path)) continue;
  const folder = join(root, dirname(path));
  let near = '';
  try { near = readdirSync(folder).find(n => n.toLowerCase() === basename(path).toLowerCase()) || ''; } catch { /* missing folder */ }
  problems.push(`${path} (in ${[...from].join(', ')})${near ? ` — the file is named ${near}` : ' — file not found'}`);
}
assert.deepEqual(problems, [], 'File references that do not match a file:\n  ' + problems.join('\n  '));
console.log(`References: ${refs.size} local file references match their files exactly`);
