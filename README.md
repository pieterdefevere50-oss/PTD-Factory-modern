# Pipdesk

A modern, self-updating forex calendar, rates board and news feed. No server, no API keys, no cost.

- **Calendar**: Forex Factory's public weekly feed (impact, forecast, previous), shown in any time zone, with a live countdown to the next high-impact release.
- **Rates**: major pairs from ECB reference rates (daily, not live ticks).
- **Headlines**: titles and links from FXStreet and ForexLive.

## How it stays up to date

A GitHub Action (`.github/workflows/update.yml`) runs `scripts/update.mjs` every 15 minutes, writes fresh JSON into `data/`, and commits it. GitHub Pages serves the site and the page reloads the data every 2 minutes.

## Setup (5 minutes)

1. Create a new **public** repo on GitHub and upload all files from this folder (keep the `.github` folder and `.nojekyll`).
2. Repo **Settings → Actions → General → Workflow permissions** → choose **Read and write permissions** → Save.
3. Repo **Settings → Pages** → Source: **Deploy from a branch**, Branch: `main`, folder `/ (root)` → Save.
4. Open the **Actions** tab → **Update data** → **Run workflow**. After ~1 minute `data/*.json` is filled.
5. Your site is live at `https://YOUR-USERNAME.github.io/YOUR-REPO/`.

## Notes

- GitHub may delay scheduled runs by a few minutes, and pauses schedules on repos with no activity for 60 days. The bot's own commits normally count as activity; if it ever pauses, re-enable it in the Actions tab.
- The Forex Factory feed has no "actual" values and is rate-limited, so avoid running the updater more often than every 5 minutes.
- Feed URLs can change. If a source breaks, the other sources keep working and old data stays in place. Edit `scripts/update.mjs` to swap sources.
- Check each data provider's terms before using this commercially.
- Run locally: `node scripts/update.mjs && npx serve .`


## New: history, surprise score, watchlist, calculator, alerts

- **First run:** Actions -> *Update history* -> Run workflow with `days` = 120. This fills `data/history.json` (past actual vs forecast). It then tops up daily.
- **Telegram:** message @BotFather, `/newbot`, copy the token. Send your bot a message, then open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `chat.id`. In the repo: Settings -> Secrets and variables -> Actions -> add secrets `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. Optional secret `DISCORD_WEBHOOK_URL`.
- **Optional variables** (same page, Variables tab): `NOTIFY_TZ` (default Europe/Brussels), `DIGEST_HOUR` (default 7), `NOTIFY_CURRENCIES` (e.g. `USD,EUR`), `ALERT_IMPACT` (default `High`, or `High,Medium`).
- You get a morning digest (Sunday: the week ahead) and a heads-up up to 20 minutes before high-impact releases. GitHub cron can run late, so timing is approximate.
- Test locally: `DRY_RUN=1 NOW=2026-12-23T12:50:00Z node scripts/notify.mjs`
