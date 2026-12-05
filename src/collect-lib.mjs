// Pure helpers for the collector (tested in test/collect.test.mjs).

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#8217;/g, '’').replace(/&#8211;/g, '–')
  .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decode(m[1]) : '';
};

// RSS <item> and Atom <entry> → { title, link, date, summary }
export function parseFeed(xml) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    let link = tag(b, 'link');
    if (!link) link = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
    const date = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date');
    const summary = (tag(b, 'description') || tag(b, 'summary') || tag(b, 'content')).slice(0, 400);
    return { title: tag(b, 'title'), link: link.trim(), date: date ? new Date(date).toISOString() : null, summary };
  }).filter((i) => i.title && i.link);
}

function games(pgn) {
  return pgn.split(/\n\s*\n(?=\[Event )/).map((g) => {
    const h = {};
    for (const m of g.matchAll(/^\[(\w+) "([^"]*)"\]/gm)) h[m[1]] = m[2];
    return h;
  }).filter((h) => h.White && h.Black);
}

// Scores computed from PGN Result tags. Unfinished games ("*") are ignored.
export function standingsFromPgn(pgn) {
  const score = new Map(), played = new Map();
  const add = (p, s) => { score.set(p, (score.get(p) || 0) + s); played.set(p, (played.get(p) || 0) + 1); };
  for (const g of games(pgn)) {
    const r = g.Result;
    if (r === '1-0') { add(g.White, 1); add(g.Black, 0); }
    else if (r === '0-1') { add(g.White, 0); add(g.Black, 1); }
    else if (r === '1/2-1/2' || r === '½-½') { add(g.White, 0.5); add(g.Black, 0.5); }
  }
  return [...score].map(([player, s]) => ({ player, score: s, games: played.get(player) }))
    .sort((a, b) => b.score - a.score || a.games - b.games || a.player.localeCompare(b.player));
}

export function decisiveGames(pgn) {
  return games(pgn).filter((g) => g.Result === '1-0' || g.Result === '0-1').map((g) => ({
    round: g.Round, white: g.White, black: g.Black, result: g.Result,
    opening: g.Opening || g.ECO || null, url: g.GameURL || g.ChapterURL || null,
  }));
}
