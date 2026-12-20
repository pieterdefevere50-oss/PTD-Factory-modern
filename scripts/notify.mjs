// Telegram / Discord messages: a morning digest (week-ahead on Sunday) and a heads-up shortly before big releases.
// Needs secrets TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID and/or DISCORD_WEBHOOK_URL. Without them it does nothing.
import { readFile, writeFile } from 'node:fs/promises';
const E = process.env, num = (v, d) => (v !== undefined && v !== '' ? Number(v) : d);
const TOKEN = E.TELEGRAM_BOT_TOKEN, CHAT = E.TELEGRAM_CHAT_ID, HOOK = E.DISCORD_WEBHOOK_URL, DRY = !!E.DRY_RUN;
if (!DRY && !(TOKEN && CHAT) && !HOOK) { console.log('notify: no channel configured, skipping'); process.exit(0); }
const TZ = E.NOTIFY_TZ || 'Europe/Brussels', HOUR = num(E.DIGEST_HOUR, 7), AHEAD = num(E.ALERT_MINUTES, 20);
const CUR = (E.NOTIFY_CURRENCIES || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
const ALERT = (E.ALERT_IMPACT || 'High').split(',').map(s => s.trim());
const now = E.NOW ? new Date(E.NOW) : new Date();
const cal = JSON.parse(await readFile('data/calendar.json', 'utf8')).events.filter(e => !CUR.length || CUR.includes(e.currency));
const state = await readFile('data/notify-state.json', 'utf8').then(JSON.parse).catch(() => ({ digests: [], alerts: [] }));
const parts = (d, o) => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', ...o }).formatToParts(d).map(p => [p.type, p.value]));
const ymd = d => { const p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit' }); return `${p.year}-${p.month}-${p.day}`; };
const hm = d => { const p = parts(d, { hour: '2-digit', minute: '2-digit' }); return `${p.hour}:${p.minute}`; };
const dl = d => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
const FLAG = { USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵', AUD: '🇦🇺', CAD: '🇨🇦', CHF: '🇨🇭', NZD: '🇳🇿', CNY: '🇨🇳' };
const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const line = e => `${e.impact === 'High' ? '🔴' : '🟠'} ${hm(new Date(e.time))} ${FLAG[e.currency] || ''} ${e.currency} ${esc(e.title)}${e.forecast || e.previous ? ` <i>(f ${esc(e.forecast || '-')} · p ${esc(e.previous || '-')})</i>` : ''}`;
async function send(html) {
  if (DRY) return console.log('--- would send ---\n' + html + '\n');
  if (TOKEN && CHAT) { const r = await fetch(`${E.TELEGRAM_API_BASE || 'https://api.telegram.org'}/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: CHAT, text: html.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }) }); if (!r.ok) throw new Error('telegram ' + r.status); }
  if (HOOK) { const t = html.replace(/<b>(.*?)<\/b>/g, '**$1**').replace(/<\/?i>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); const r = await fetch(HOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: t.slice(0, 1900) }) }); if (!r.ok) throw new Error('discord ' + r.status); }
}
try {
  const today = ymd(now), p = parts(now, { weekday: 'short', hour: '2-digit' });
  if (+p.hour >= HOUR && +p.hour < HOUR + 6 && p.weekday !== 'Sat' && !state.digests.includes(today)) {
    const sun = p.weekday === 'Sun', list = cal.filter(e => sun ? e.impact === 'High' && new Date(e.time) > now : ['High', 'Medium'].includes(e.impact) && ymd(new Date(e.time)) === today).sort((a, b) => new Date(a.time) - new Date(b.time));
    if (list.length) {
      let body = '', last = '';
      for (const e of list.slice(0, 30)) { const d = ymd(new Date(e.time)); if (sun && d !== last) { body += `\n<b>${dl(new Date(e.time))}</b>\n`; last = d; } body += line(e) + '\n'; }
      await send(`<b>Pipdesk · ${sun ? 'Week ahead (high impact)' : 'Today, ' + dl(now)}</b>\n${sun ? '' : '\n'}${body}\nTimes in ${TZ}.`);
    }
    state.digests.push(today);
  }
  const soon = cal.filter(e => ALERT.includes(e.impact) && (d => d > 0 && d <= AHEAD * 6e4)(new Date(e.time) - now)).filter(e => !state.alerts.includes(e.time + e.currency + e.title));
  if (soon.length) {
    const mins = Math.max(1, Math.round((Math.min(...soon.map(e => new Date(e.time))) - now) / 6e4));
    await send(`<b>⏰ In about ${mins} min</b>\n\n${soon.map(line).join('\n')}`);
    soon.forEach(e => state.alerts.push(e.time + e.currency + e.title));
  }
} finally {
  state.digests = state.digests.slice(-7); state.alerts = state.alerts.filter(k => new Date(k.slice(0, 25)) > now - 2 * 864e5).slice(-200);
  if (!DRY) await writeFile('data/notify-state.json', JSON.stringify(state));
}
