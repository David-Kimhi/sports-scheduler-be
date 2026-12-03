#!/usr/bin/env node
// Records the API's answers for a fixed list of requests, so a refactor step can
// prove it changed nothing (or show exactly what changed).
//
//   node scripts/snapshot.mjs save baseline       # writes snapshots/baseline/*.json
//   node scripts/snapshot.mjs compare baseline    # re-runs and reports differences
//
// API_URL defaults to the local dev API (http://localhost:3000). Only GET
// requests are sent, and none that bump search popularity counters.
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../snapshots');

// Fixed dates: "now"-relative defaults would make results drift day to day.
const RANGE = 'from=2025-08-01&to=2025-09-30';

const REQUESTS = {
  'health':                 '/health',
  'countries':              '/v1/football/countries',
  'leagues-all':            '/v1/football/leagues',
  'leagues-word':           '/v1/football/leagues?word=premier',
  'leagues-country':        '/v1/football/leagues?word=spain&field=country&limit=50',
  'leagues-logos':          '/v1/football/leagues/logos',
  'teams-default-season':   '/v1/football/teams',
  'teams-2025':             '/v1/football/teams?season=2025',
  'teams-logos':            '/v1/football/teams/logos',
  'games-range':            `/v1/football/games?${RANGE}&limit=100`,
  'games-range-asc':        `/v1/football/games?${RANGE}&direction=asc&limit=50`,
  'games-by-name':          `/v1/football/games?${RANGE}&sort=name&direction=asc&limit=50`,
  'games-word':             `/v1/football/games?${RANGE}&word=arsenal&limit=50`,
  'games-page-after':       `/v1/football/games?${RANGE}&direction=asc&limit=10&after=2025-08-16T14:00:00.000Z&afterId=1378975`,
  'search-no-games-flag':   '/v1/football/search?word=man&games=false',
  'search-short':           '/v1/football/search?word=ar',
  'search-word':            '/v1/football/search?word=real&limit=10',
  'search-league-filter':   '/v1/football/search?word=a&league=39&limit=10',
  'search-regex-chars':     '/v1/football/search?word=a.%2B(&limit=5',
  'error-validation':       '/v1/football/games?limit=1000',
  'error-not-found':        '/v1/football/nope',
};

// Fields that legitimately change on every call.
const VOLATILE = new Set(['time']);

// Endpoints whose list order is not defined (Mongo $group output): compared as sets.
const UNORDERED = new Set(['leagues-logos', 'teams-logos']);

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort()
        .filter((k) => !VOLATILE.has(k))
        .map((k) => [k, normalize(value[k])]),
    );
  }
  return value;
}

async function call(key, urlPath) {
  const started = performance.now();
  const res = await fetch(API + urlPath);
  const ms = Math.round(performance.now() - started);
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (UNORDERED.has(key) && Array.isArray(body?.data)) {
    body.data.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  }
  return { result: { status: res.status, body: normalize(body) }, ms };
}

// Up to `max` paths where two values differ, e.g. "body.data[3].name".
function differences(a, b, at = '', out = [], max = 5) {
  if (out.length >= max) return out;
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${at}: length ${a.length} → ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length); i++) differences(a[i], b[i], `${at}[${i}]`, out, max);
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], at ? `${at}.${k}` : k, out, max);
  } else {
    const show = (v) => JSON.stringify(v)?.slice(0, 80);
    out.push(`${at}: ${show(a)} → ${show(b)}`);
  }
  return out;
}

// True when two `data` lists hold the same items, ignoring order.
function sameItems(a, b) {
  if (!Array.isArray(a?.data) || !Array.isArray(b?.data)) return false;
  const key = (list) => list.map((x) => JSON.stringify(x)).sort().join('\n');
  return key(a.data) === key(b.data);
}

async function save(name) {
  const dir = path.join(DIR, name);
  await mkdir(dir, { recursive: true });
  for (const [key, urlPath] of Object.entries(REQUESTS)) {
    const { result, ms } = await call(key, urlPath);
    await writeFile(path.join(dir, `${key}.json`), JSON.stringify({ request: urlPath, ...result }, null, 2) + '\n');
    const size = Array.isArray(result.body?.data) ? `${result.body.data.length} items` : '';
    console.log(`${String(result.status).padEnd(4)} ${String(ms).padStart(5)}ms  ${key.padEnd(22)} ${size}`);
  }
  console.log(`\nSaved ${Object.keys(REQUESTS).length} answers to snapshots/${name}/`);
}

async function compare(name) {
  const dir = path.join(DIR, name);
  const files = new Set(await readdir(dir).catch(() => {
    throw new Error(`No snapshot "${name}"; run: node scripts/snapshot.mjs save ${name}`);
  }));
  let changed = 0, reordered = 0;
  for (const [key, urlPath] of Object.entries(REQUESTS)) {
    if (!files.has(`${key}.json`)) { console.log(`NEW   ${key} (not in snapshot)`); continue; }
    const saved = JSON.parse(await readFile(path.join(dir, `${key}.json`), 'utf8'));
    const { result, ms } = await call(key, urlPath);
    const diffs = differences({ status: saved.status, body: saved.body }, result);
    if (diffs.length === 0) {
      console.log(`same  ${String(ms).padStart(5)}ms  ${key}`);
    } else if (sameItems(saved.body, result.body)) {
      reordered++;
      console.log(`order ${String(ms).padStart(5)}ms  ${key}  (same items, different order)`);
    } else {
      changed++;
      console.log(`DIFF  ${String(ms).padStart(5)}ms  ${key}`);
      for (const d of diffs) console.log(`        ${d}`);
    }
  }
  if (reordered) console.log(`\n${reordered} request(s) returned the same items in another order (no tie-breaker in the sort).`);
  console.log(changed ? `${reordered ? '' : '\n'}${changed} request(s) changed.` : `${reordered ? '' : '\n'}No content changes.`);
  process.exitCode = changed ? 1 : 0;
}

const [mode, name = 'baseline'] = process.argv.slice(2);
if (mode === 'save') await save(name);
else if (mode === 'compare') await compare(name);
else {
  console.error('Usage: node scripts/snapshot.mjs save|compare [name]');
  process.exitCode = 2;
}
