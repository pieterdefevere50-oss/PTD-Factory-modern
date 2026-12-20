// Fetches calendar, rates and headlines, then writes JSON into /data.
// Runs on GitHub Actions (Node 20+, no dependencies). A failing source never overwrites old data.
import { writeFile } from 'node:fs/promises';

const H = { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; pipdesk/1.0)' } };
// 20 s timeout and one retry, so a slow or flaky source cannot hang the job.
const get = async (u, type = 'json', tries = 2) => {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(u, { ...H, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`${u} -> ${r.status}`);
      return type === 'json' ? await r.json() : await r.text();
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(res => setTimeout(res, 2000));
    }
  }
};
const save = (f, o) => writeFile(`data/${f}.json`, JSON.stringify({ updated: new Date().toISOString(), ...o }));

async function calendar() {
  const urls = [
    'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
    'https://nfs.faireconomy.media/ff_calendar_nextweek.json', // only published late in the week
  ];
  const all = [];
  for (const u of urls) { try { all.push(...await get(u, 'json', u.includes('nextweek') ? 1 : 2)); } catch (e) { console.warn('calendar:', e.message); } }
  if (!all.length) throw new Error('no calendar data');
  const events = all.map(e => ({
    title: e.title, currency: e.country, time: new Date(e.date).toISOString(),
    impact: e.impact, forecast: e.forecast || '', previous: e.previous || '',
  })).sort((a, b) => a.time.localeCompare(b.time));
  await save('calendar', { events });
}

async function rates() {
  const iso = d => d.toISOString().slice(0, 10);
  const end = new Date(), start = new Date(Date.now() - 10 * 864e5);
  const j = await get(`https://api.frankfurter.dev/v1/${iso(start)}..${iso(end)}?base=EUR&symbols=USD,GBP,JPY,CHF,AUD,CAD,NZD`);
  const days = Object.keys(j.rates).sort();
  const [p, c] = [j.rates[days.at(-2)], j.rates[days.at(-1)]];
  const pairs = {
    EURUSD: r => r.USD, GBPUSD: r => r.USD / r.GBP, USDJPY: r => r.JPY / r.USD,
    USDCHF: r => r.CHF / r.USD, AUDUSD: r => r.USD / r.AUD, USDCAD: r => r.CAD / r.USD,
    NZDUSD: r => r.USD / r.NZD, EURGBP: r => r.GBP, EURJPY: r => r.JPY,
  };
  const out = Object.entries(pairs).map(([pair, f]) => {
    const now = f(c), prev = f(p);
    return { pair, price: now, change: ((now - prev) / prev) * 100 };
  });
  await save('rates', { asOf: days.at(-1), source: 'ECB reference rates via Frankfurter', rates: out });
}

const dec = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#8217;|&#039;|&apos;/g, '’').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? dec(m[1]) : ''; };

async function news() {
  const feeds = [
    ['FXStreet', 'https://www.fxstreet.com/rss/news'],
    ['ForexLive', 'https://www.forexlive.com/feed/news'],
  ];
  const items = [];
  for (const [source, url] of feeds) {
    try {
      const xml = await get(url, 'text');
      for (const it of xml.split(/<item[ >]/).slice(1, 16)) {
        const t = new Date(tag(it, 'pubDate'));
        const title = tag(it, 'title'), link = tag(it, 'link');
        if (title && link && !isNaN(t)) items.push({ title, link, source, time: t.toISOString() });
      }
    } catch (e) { console.warn('news:', e.message); }
  }
  if (!items.length) throw new Error('no news');
  items.sort((a, b) => b.time.localeCompare(a.time));
  await save('news', { items: items.slice(0, 30) });
}

const jobs = { calendar, rates, news };
let failed = 0;
for (const [name, fn] of Object.entries(jobs)) {
  try { await fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); }
}
if (failed === Object.keys(jobs).length) process.exit(1);
