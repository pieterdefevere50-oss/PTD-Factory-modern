// Builds data/history.json: past actual vs forecast per event, from the same biquote calendar the site uses.
// HISTORY_DAYS=3 for the daily top-up, 120+ for the first backfill (run the workflow manually).
import { readFile, writeFile } from 'node:fs/promises';
const BQ = process.env.BIQUOTE_BASE || 'https://biquote.io';
const DAYS = Number(process.env.HISTORY_DAYS) || 3, KEEP = 16, FILE = 'data/history.json';
const C = 'US,EU,GB,JP,AU,CA,CH,NZ,CN';
const get = async (u) => { for (let i = 0; i < 2; i++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (r.ok) return r.json(); } catch {} await new Promise(r => setTimeout(r, 1500)); } throw new Error('failed ' + u); };
const old = await readFile(FILE, 'utf8').then(JSON.parse).catch(() => ({ series: [] }));
const map = new Map(old.series.map(s => [s.c + '|' + s.n, s]));
const day0 = new Date(); day0.setUTCHours(0, 0, 0, 0);
const jobs = Array.from({ length: DAYS }, (_, i) => new Date(+day0 - (DAYS - 1 - i) * 864e5)); // oldest first
let ok = 0, added = 0;
const worker = async () => { for (let d; (d = jobs.shift());) {
  try {
    const rows = await get(`${BQ}/api/calendar?countries=${C}&from=${d.toISOString()}&to=${new Date(+d + 864e5).toISOString()}&limit=500`);
    ok++;
    for (const b of Array.isArray(rows) ? rows : rows.events || []) {
      if (b.actual == null || b.actual === '' || !b.name || !b.currency || !b.time || isNaN(+b.actual)) continue;
      const k = b.currency + '|' + b.name, t = String(b.time).slice(0, 16);
      const s = map.get(k) || (map.set(k, { c: b.currency, n: b.name, u: '', m: '', d: 1, p: [] }), map.get(k));
      s.u = b.unit || ''; s.m = b.multiplier || ''; s.d = Math.min(b.digits ?? 1, 3);
      const pt = [t, +b.actual, b.forecast != null && b.forecast !== '' ? +b.forecast : null, b.previous != null && b.previous !== '' ? +b.previous : null];
      const i = s.p.findIndex(x => x[0] === t); i >= 0 ? (s.p[i] = pt) : (s.p.push(pt), added++);
    }
  } catch (e) { console.warn('skip', d.toISOString().slice(0, 10), e.message); }
  await new Promise(r => setTimeout(r, 200));
} };
await Promise.all([worker(), worker(), worker()]);
if (!ok) { console.error('no day could be fetched, keeping old file'); process.exit(1); }
const series = [...map.values()].filter(s => s.p.length).map(s => (s.p.sort((a, b) => a[0].localeCompare(b[0])), s.p = s.p.slice(-KEEP), s)).sort((a, b) => (a.c + a.n).localeCompare(b.c + b.n));
await writeFile(FILE, JSON.stringify({ updated: new Date().toISOString(), series }));
console.log(`history: ${ok} days read, ${added} new points, ${series.length} series`);
