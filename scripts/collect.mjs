// Collector: plain code, never calls a model (lecture slide 7).
// Reads chess news feeds + Lichess broadcasts, computes standings from PGN,
// and writes data/pool/<date>.json for the agents to work from.
//
// Usage: node scripts/collect.mjs [--days 16]
//        node scripts/collect.mjs --add <broadcastId>[,<id>...]
//   --add fetches named Lichess broadcasts (e.g. one a researcher found that isn't on the
//   top list) and writes them to data/pool/<date>-added.json. Code fetches them, so their
//   URLs and standings count as evidence, exactly like the main pool.
import { writeFile, mkdir } from 'node:fs/promises';
import { parseFeed, standingsFromPgn, decisiveGames } from '../src/collect-lib.mjs';

const DAYS = Number(process.argv[process.argv.indexOf('--days') + 1]) || 16;
const UA = { 'User-Agent': 'PatzerNews-collector/0.1 (student newsletter project)' };
const since = Date.now() - DAYS * 864e5;

const FEEDS = [
  ['ChessBase', 'https://en.chessbase.com/feed'],
  ['Chess.com News', 'https://www.chess.com/rss/news'],
  ['FIDE', 'https://www.fide.com/rss'],
  ['The Week in Chess', 'https://theweekinchess.com/twic-rss-feed'],
  ['Lichess blog', 'https://lichess.org/@/Lichess/blog.atom'],
  ['Chessdom', 'https://www.chessdom.com/feed/'],
];

async function get(url, as = 'text') {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return as === 'json' ? r.json() : r.text();
}

async function collectFeeds() {
  const out = [];
  for (const [source, url] of FEEDS) {
    try {
      const items = parseFeed(await get(url)).filter((i) => !i.date || Date.parse(i.date) >= since);
      out.push(...items.map((i) => ({ source, ...i })));
      console.log(`feed  ${String(items.length).padStart(3)}  ${source}`);
    } catch (e) { console.warn(`feed  FAIL ${source}: ${e.message}`); }
  }
  return out;
}

async function collectBroadcasts() {
  const pages = [await get('https://lichess.org/api/broadcast/top?page=1', 'json')];
  try { pages.push(await get('https://lichess.org/api/broadcast/top?page=2', 'json')); } catch {}
  const all = pages.flatMap((p) => [
    ...(p.active || []).map((b) => ({ ...b, status: 'active' })),
    ...(p.upcoming || []).map((b) => ({ ...b, status: 'upcoming' })),
    ...(p.past?.currentPageResults || []).map((b) => ({ ...b, status: 'past' })),
  ]);
  const seen = new Set();
  const elite = all.filter((b) => {
    const t = b.tour;
    if (!t || seen.has(t.id) || (t.tier ?? 0) < 4) return false;
    seen.add(t.id);
    const end = t.dates?.[1] ?? t.dates?.[0] ?? 0;
    return b.status !== 'past' || end >= since;
  });

  const out = [];
  for (const b of elite) out.push(await toEntry(b));
  return out;
}

async function toEntry(b) {
    const t = b.tour;
    const entry = {
      id: t.id, name: t.name, status: b.status, tier: t.tier, url: t.url,
      start: t.dates?.[0] ? new Date(t.dates[0]).toISOString().slice(0, 10) : null,
      end: t.dates?.[1] ? new Date(t.dates[1]).toISOString().slice(0, 10) : null,
      format: t.info?.format, timeControl: t.info?.fideTC, location: t.info?.location,
      players: t.info?.players, website: t.info?.website,
      pgn_url: `https://lichess.org/api/broadcast/${t.id}.pgn`,
    };
    try {
      const pgn = await get(entry.pgn_url);
      entry.standings = standingsFromPgn(pgn).slice(0, 8);
      entry.decisive_games = decisiveGames(pgn).slice(-12);
    } catch (e) { entry.error = e.message; }
    console.log(`event ${b.status.padEnd(8)} t${t.tier}  ${t.name}`);
    return entry;
}

const date = new Date().toISOString().slice(0, 10);
const addIdx = process.argv.indexOf('--add');
if (addIdx > -1) {
  const ids = (process.argv[addIdx + 1] || '').split(',').filter((id) => /^[A-Za-z0-9]{8}$/.test(id));
  if (!ids.length) { console.error('usage: collect.mjs --add <8-char broadcast id>[,...]'); process.exit(2); }
  const tournaments = [];
  for (const id of ids) {
    const b = await get(`https://lichess.org/api/broadcast/${id}`, 'json');
    tournaments.push(await toEntry({ ...b, status: 'added' }));
  }
  await mkdir('data/pool', { recursive: true });
  const file = `data/pool/${date}-added.json`;
  let prev = [];
  try { prev = JSON.parse(await (await import('node:fs/promises')).readFile(file, 'utf8')).tournaments || []; } catch {}
  const merged = [...prev.filter((t) => !ids.includes(t.id)), ...tournaments];
  await writeFile(file, JSON.stringify({ collected_at: new Date().toISOString(), tournaments: merged, news: [] }, null, 2));
  console.log(`wrote ${file}: ${merged.length} added event(s)`);
  process.exit(0);
}
const pool = { collected_at: new Date().toISOString(), window_days: DAYS, tournaments: await collectBroadcasts(), news: await collectFeeds() };
await mkdir('data/pool', { recursive: true });
await writeFile(`data/pool/${date}.json`, JSON.stringify(pool, null, 2));
console.log(`\nwrote data/pool/${date}.json: ${pool.tournaments.length} elite events, ${pool.news.length} news items`);
