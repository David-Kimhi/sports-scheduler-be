#!/usr/bin/env node
// Small load test: N requests over a realistic mix, C at a time. Fails on any non-2xx.
//   node scripts/load-test.mjs [requests=600] [concurrency=20]
const API = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const [total = 600, concurrency = 20] = process.argv.slice(2).map(Number);
const words = ['a', 'ar', 'man', 'real', 'united', 'bar', 'spain', 'x', 'inter', 'city'];
const mix = [
  () => `/v1/football/search?word=${words[Math.floor(Math.random() * words.length)]}`,
  () => '/v1/football/search?word=a&league=39&games=false',
  () => '/v1/football/games?from=2025-08-01&to=2025-09-30&limit=100',
  () => '/v1/football/leagues',
  () => '/v1/football/countries',
  () => '/v1/football/teams/logos',
];
let next = 0, failed = 0;
const times = [];
async function worker() {
  while (next < total) {
    next++;
    const path = mix[Math.floor(Math.random() * mix.length)]();
    const t = performance.now();
    try {
      const res = await fetch(API + path);
      await res.arrayBuffer();
      if (!res.ok) { failed++; console.error(`${res.status} ${path}`); }
    } catch (err) { failed++; console.error(`ERR ${path}: ${err.message}`); }
    times.push(performance.now() - t);
  }
}
const started = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
times.sort((a, b) => a - b);
const p = (q) => Math.round(times[Math.floor(q * (times.length - 1))]);
console.log(`${total} requests, ${concurrency} at a time, ${Math.round(performance.now() - started)}ms: ` +
  `p50 ${p(0.5)}ms, p95 ${p(0.95)}ms, max ${p(1)}ms, failed ${failed}`);
process.exitCode = failed ? 1 : 0;
