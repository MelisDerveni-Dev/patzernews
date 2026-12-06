// Turns validated issue JSON into web pages and email markdown. No dependencies.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const paras = (s) => String(s).split(/\n\s*\n/).map((p) => `<p>${inline(p.trim())}</p>`).join('\n');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const pad = (n) => String(n).padStart(3, '0');
const two = (n) => String(n).padStart(2, '0');
export const issuePath = (issue) => `issues/${pad(issue.number)}.html`;
const fmtScore = (n) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ''}½`);
export const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
const fmtRange = (a, b) => {
  const o = { day: 'numeric', month: 'short', timeZone: 'UTC' };
  const A = new Date(`${a}T12:00:00Z`).toLocaleDateString('en-GB', o), B = new Date(`${b}T12:00:00Z`).toLocaleDateString('en-GB', o);
  return a === b ? A : `${A} – ${B}`;
};
export const readMinutes = (issue) => {
  const text = [issue.intro, ...issue.stories.flatMap((s) => [s.body, s.why]), issue.move.text, ...issue.horizon.map((h) => h.why)].join(' ');
  return Math.max(1, Math.round(text.split(/\s+/).length / 200));
};

// ---------------------------------------------------------------- Chess diagram
// parseFen: FEN (or just its placement field) -> { board: 8 ranks from rank 8 down, files a-h, piece letter or null; turn: 'w'|'b' }.
// Returns null for anything malformed. It does not judge legality; the validator checks kings.
export function parseFen(fen) {
  if (typeof fen !== 'string') return null;
  const [place, turn = 'w'] = fen.trim().split(/\s+/);
  const ranks = (place || '').split('/');
  if (ranks.length !== 8 || !/^[wb]$/.test(turn)) return null;
  const board = [];
  for (const r of ranks) {
    if (!/^[pnbrqkPNBRQK1-8]+$/.test(r)) return null;
    const row = [];
    for (const c of r) /\d/.test(c) ? row.push(...Array(+c).fill(null)) : row.push(c);
    if (row.length !== 8) return null;
    board.push(row);
  }
  return { board, turn };
}

const FILES = 'abcdefgh';
const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const SOLID = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }; // filled silhouettes
const LINE = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };  // outlines, drawn over white pieces
const VS = '︎'; // text presentation: keeps ♟ from turning into an emoji on phones

function describe(board, white) {
  const found = {};
  for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) { // file by file, a1 a2 ... h8
    const p = board[7 - r][f];
    if (p && (p === p.toUpperCase()) === white) (found[p.toLowerCase()] ||= []).push(`${FILES[f]}${r + 1}`);
  }
  return 'kqrbnp'.split('').filter((t) => found[t])
    .map((t) => `${NAMES[t]}${found[t].length > 1 ? 's' : ''} ${found[t].join(', ')}`).join(', ');
}

// Inline SVG board, drawn from the side to move. Colours come from CSS custom properties with fallbacks.
export function boardSvg(fen, { label = 'Chess diagram' } = {}) {
  const pos = parseFen(fen);
  if (!pos) throw new Error(`not a valid FEN: ${fen}`);
  const S = 45, F = 4, G = 14, flip = pos.turn === 'b'; // square, frame and gutter sizes
  const toMove = pos.turn === 'w' ? 'White to move' : 'Black to move';
  const aria = `${label}. White: ${describe(pos.board, true) || 'no pieces'}. Black: ${describe(pos.board, false) || 'no pieces'}. ${toMove}.`;
  const sq = [], coords = [], pieces = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const f = flip ? 7 - col : col, r = flip ? row : 7 - row; // board file/rank index (0 = a / 1)
    const light = (f + r) % 2 === 1, x = col * S, y = row * S, tone = light ? 'light' : 'dark';
    sq.push(`<rect class="sq ${tone}" x="${x}" y="${y}" width="${S}" height="${S}" fill="${light ? '#ece3cc' : '#7c9a80'}"/>`);
    // Coordinates sit in a gutter outside the frame, so they never touch a piece and contrast with the page, not a square.
    if (col === 0) coords.push(`<text x="${-F - 7}" y="${y + S / 2 + 3.5}" text-anchor="middle" class="coord">${r + 1}</text>`);
    if (row === 7) coords.push(`<text x="${x + S / 2}" y="${8 * S + F + 11}" text-anchor="middle" class="coord">${FILES[f]}</text>`);
    const p = pos.board[7 - r][f];
    if (!p) continue;
    const t = p.toLowerCase(), white = p !== t;
    pieces.push(`<g class="pc ${white ? 'w' : 'b'}" data-sq="${FILES[f]}${r + 1}" transform="translate(${x} ${y})">` +
      (white
        ? `<text class="pc-fill" x="22.5" y="37.5" fill="#fff">${SOLID[t]}${VS}</text><text class="pc-line" x="22.5" y="37.5" fill="#1a1a1a">${LINE[t]}${VS}</text>`
        : `<text class="pc-solid" x="22.5" y="37.5" fill="#1a1a1a">${SOLID[t]}${VS}</text>`) + '</g>');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-F - G} ${-F} ${8 * S + 2 * F + G} ${8 * S + 2 * F + G}" class="board" role="img" aria-label="${esc(aria)}">` +
    `<title>${esc(label)}</title><rect class="frame" x="${-F}" y="${-F}" width="${8 * S + 2 * F}" height="${8 * S + 2 * F}" fill="#13301f"/><g class="squares">${sq.join('')}</g><g class="coords" aria-hidden="true">${coords.join('')}</g>` +
    `<g class="pieces" text-anchor="middle" font-size="42" aria-hidden="true">${pieces.join('')}</g></svg>`;
}

const toMoveText = (fen) => (parseFen(fen)?.turn === 'b' ? 'Black to move' : 'White to move');

// ---------------------------------------------------------------- Shared pieces
export function subscribeForm(cfg, id = 'sub') {
  // No list account yet: never point a public form at a username we don't own.
  if (!cfg.buttondown_username) {
    return `<div class="subscribe soon"><p class="sub-kicker">Subscribe</p><p class="sub-title">Sign-up opens soon</p>
  <p class="fine">PatzerNews is running practice issues before launch. Every other Monday, free, double opt-in. <a href="${cfg.base}privacy.html">Privacy</a></p></div>`;
  }
  return `<form class="subscribe" action="https://buttondown.com/api/emails/embed-subscribe/${esc(cfg.buttondown_username)}" method="post" target="_blank">
  <p class="sub-kicker">Subscribe</p>
  <label class="sub-title" for="${id}">Get the next issue</label>
  <div class="row"><input id="${id}" type="email" name="email" placeholder="you@example.com" required autocomplete="email">
  <input type="hidden" name="embed" value="1"><button type="submit">Subscribe</button></div>
  <p class="fine">Free. Every other Monday. You'll get one email to confirm. Unsubscribe in one click. <a href="${cfg.base}privacy.html">Privacy</a></p>
</form>`;
}

const wordmark = (cfg) => {
  const t = String(cfg.title);
  const m = t.match(/^(.*?)(News)$/); // "PatzerNews" -> Patzer + italic News
  return m ? `${esc(m[1])}<em>${esc(m[2])}</em>` : esc(t);
};

export function page(cfg, { title, description, body, path = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(cfg.site_url)}/${esc(path)}">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.title)}" href="${cfg.base}feed.xml">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='16' height='16' fill='%23f5f0e6'/><rect width='8' height='8' fill='%231e4a38'/><rect x='8' y='8' width='8' height='8' fill='%231e4a38'/></svg>">
<link rel="preload" href="${cfg.base}fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${cfg.base}fonts/noto-symbols2-chess.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="${cfg.base}style.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="topbar">
  <div class="wrap bar">
    <a class="wordmark" href="${cfg.base}index.html"><span class="wm-knight" aria-hidden="true">♞${VS}</span>${wordmark(cfg)}</a>
    <nav aria-label="Main"><a href="${cfg.base}index.html"${path === '' ? ' aria-current="page"' : ''}>Latest</a><a href="${cfg.base}archive.html"${path === 'archive.html' ? ' aria-current="page"' : ''}>Archive</a><a href="${cfg.base}about.html"${path === 'about.html' ? ' aria-current="page"' : ''}>About</a><a class="nav-sub" href="${cfg.base}index.html#subscribe">Subscribe</a></nav>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-foot">
  <div class="wrap foot-grid">
    <p class="foot-brand"><a class="wordmark" href="${cfg.base}index.html"><span class="wm-knight" aria-hidden="true">♞${VS}</span>${wordmark(cfg)}</a><span>${esc(cfg.tagline)}</span></p>
    <p class="foot-links"><a href="${cfg.base}archive.html">Archive</a><a href="${cfg.base}about.html">How it's made</a><a href="${cfg.base}privacy.html">Privacy</a><a href="${cfg.base}feed.xml">RSS</a></p>
  </div>
</footer>
</body>
</html>
`;
}

// Short tables float beside the text on wide screens; long ones (or long names) run full width above it.
const compactTable = (s) => s.standings?.length > 0 && s.standings.length <= 5 && s.standings.every((r) => r.player.length <= 24);

// Official names run long ("… 2026 (Gukesh vs Sindarov)", "… 2026 | Open"). Labels show a trimmed name on one line;
// the full name stays in the title attribute.
const shortName = (t) => String(t).replace(/\s*\([^)]*\)/g, '').replace(/\s*\|.*$/, '').trim() || String(t);
const kickerName = (t) => `<span class="kicker-t" title="${esc(t)}">${esc(shortName(t))}</span>`;

function standingsTable(s) {
  if (!s.standings?.length) return '';
  const top = s.standings[0].score;
  return `<table class="standings"><caption>Standings</caption>
<thead><tr><th scope="col" class="pos">#</th><th scope="col">Player</th><th scope="col" class="pts">Pts</th></tr></thead>
<tbody>${s.standings.map((r, i) => `<tr${r.score === top ? ' class="lead"' : ''}><td class="pos">${i + 1}</td><th scope="row">${esc(r.player)}</th><td class="pts">${fmtScore(r.score)}</td></tr>`).join('')}</tbody></table>`;
}

function moveFigure(m, label) {
  if (!m.fen) return '';
  return `<figure class="board-fig">${boardSvg(m.fen, { label })}<figcaption><span class="tm tm-${parseFen(m.fen).turn}" aria-hidden="true"></span>${toMoveText(m.fen)}</figcaption></figure>`;
}

// ---------------------------------------------------------------- Issue page
export function renderIssue(issue, cfg) {
  const stories = issue.stories.map((s, i) => `
<article class="story" id="${esc(s.slug)}" aria-labelledby="${esc(s.slug)}-h">
  <header class="story-head">
    <p class="kicker"><span class="no ${i % 2 ? 'light' : 'dark'}" aria-hidden="true">${two(i + 1)}</span><span class="vh">Story ${i + 1}: </span>${kickerName(s.tournament)}</p>
    <h2 id="${esc(s.slug)}-h">${inline(s.headline)}</h2>
  </header>
  <div class="story-body${compactTable(s) ? ' has-table' : ''}">${compactTable(s) ? standingsTable(s) + paras(s.body) : paras(s.body) + standingsTable(s)}</div>
  <aside class="why" aria-label="Why it matters"><p class="why-label">Why it matters</p><p>${inline(s.why)}</p></aside>
  <p class="links"><a class="watch" href="${esc(s.watch_url)}">Replay the games<span aria-hidden="true"> →</span></a><span class="srcs">Sources ${s.sources.map((u) => `<a href="${esc(u)}">${esc(host(u))}</a>`).join(' ')}</span></p>
</article>`).join('\n');

  const m = issue.move;
  const mStory = issue.stories.find((s) => s.slug === m.story);
  const horizon = issue.horizon.map((h) => `<li><span class="when">${fmtRange(h.start, h.end)}</span><span class="what"><a href="${esc(h.url)}">${esc(h.name)}</a><span class="hwhy">${inline(h.why)}</span></span></li>`).join('\n');
  const contents = `<nav class="contents" aria-label="In this issue"><p class="rail-label">In this issue</p><ol>
${issue.stories.map((s, i) => `<li><a href="#${esc(s.slug)}"><span class="n">${two(i + 1)}</span><span>${inline(s.headline)}</span></a></li>`).join('\n')}
<li><a href="#move"><span class="n">♘${VS}</span><span>Move to remember</span></a></li>
<li><a href="#horizon"><span class="n">→</span><span>On the horizon</span></a></li></ol></nav>`;

  const body = `
<div class="wrap issue">
  <header class="issue-head">
    <p class="meta"><span>No. ${pad(issue.number)}</span><span>${fmtDay(issue.date)} ${fmtDate(issue.date)}</span><span>${readMinutes(issue)} min read</span>${issue.practice ? '<span class="practice">Practice issue · not sent to subscribers</span>' : ''}</p>
    <h1>${inline(issue.subject)}</h1>
    <p class="standfirst">${inline(issue.preheader)}</p>
  </header>
  <div class="issue-grid">
    ${contents}
    <div class="issue-main">
      <div class="intro">${paras(issue.intro)}</div>
      ${stories}
    </div>
  </div>
</div>
<section class="move" id="move" aria-labelledby="move-h">
  <div class="wrap move-grid${m.fen ? '' : ' no-board'}">
    ${moveFigure(m, m.title)}
    <div class="move-text">
      <p class="kicker"><span class="no glyph" aria-hidden="true">♘${VS}</span>Move to remember</p>
      <h2 id="move-h">${inline(m.title)}</h2>
      ${paras(m.text)}
      <p class="links"><a class="watch" href="${esc(m.url)}">See the position<span aria-hidden="true"> →</span></a>${mStory ? `<span class="from">From <a href="#${esc(mStory.slug)}" title="${esc(mStory.tournament)}">${esc(shortName(mStory.tournament))}</a></span>` : ''}</p>
    </div>
  </div>
</section>
<div class="wrap issue-end">
  <section class="horizon" id="horizon" aria-labelledby="horizon-h">
    <h2 class="section-label" id="horizon-h">On the horizon</h2>
    <ul>${horizon}</ul>
  </section>
  ${subscribeForm(cfg, 'sub-bottom')}
</div>`;
  return page(cfg, { title: `${issue.subject} · ${cfg.title} #${issue.number}`, description: issue.preheader, body, path: issuePath(issue) });
}

// Markdown for Buttondown. Links are absolute; standings are a plain list (tables break in some mail apps).
export function renderEmail(issue, cfg) {
  const L = [];
  L.push(`*${issue.preheader}*`, '', issue.intro, '');
  issue.stories.forEach((s, i) => {
    L.push('---', '', `**${String(i + 1).padStart(2, '0')} · ${s.tournament}**`, '', `## ${s.headline}`, '', s.body, '');
    if (s.standings?.length) L.push(`Standings: ${s.standings.map((r) => `${r.player} ${fmtScore(r.score)}`).join(' · ')}`, '');
    L.push(`**Why it matters:** ${s.why}`, '', `[Replay the games](${s.watch_url}) · ${s.sources.map((u) => `[${host(u)}](${u})`).join(' · ')}`, '');
  });
  L.push('---', '', '**Move to remember**', '', `## ${issue.move.title}`, '', issue.move.text, '');
  if (issue.move.fen) L.push(`${toMoveText(issue.move.fen)}. Position (FEN): \`${issue.move.fen}\``, '');
  L.push(`[See the position](${issue.move.url})`, '');
  L.push('---', '', '**On the horizon**', '');
  issue.horizon.forEach((h) => L.push(`- **${fmtRange(h.start, h.end)}** [${h.name}](${h.url}): ${h.why}`));
  L.push('', '---', '', `[Read this issue on the web](${cfg.site_url}/${issuePath(issue)}). Written with AI agents, checked by code, approved by a human.`);
  return L.join('\n');
}

// ---------------------------------------------------------------- Home, archive, feed
// The home hero shows something real from the latest issue: its Move to remember on a board when there is a FEN,
// otherwise the lead story's standings, otherwise the move in words. Before the first issue, the opening position.
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function heroFeature(latest) {
  if (!latest) return `<figure class="board-fig hero-board">${boardSvg(START_FEN, { label: 'The starting position' })}
  <figcaption>Every issue: one position worth remembering.</figcaption></figure>`;
  const href = issuePath(latest), m = latest.move;
  if (m.fen) return `<figure class="board-fig hero-board">${boardSvg(m.fen, { label: m.title })}
  <figcaption><span class="tm tm-${parseFen(m.fen).turn}" aria-hidden="true"></span>From No. ${pad(latest.number)}: <a href="${href}#move">${inline(m.title)}</a></figcaption></figure>`;
  const lead = latest.stories.find((s) => s.standings?.length);
  if (lead) return `<aside class="hero-card" aria-labelledby="hc-h">
  <p class="kicker"><span class="kicker-t" title="${esc(lead.tournament)}">Standings · from No. ${pad(latest.number)}</span></p>
  <h2 id="hc-h"><a href="${href}#${esc(lead.slug)}">${inline(lead.headline)}</a></h2>
  ${standingsTable({ ...lead, standings: lead.standings.slice(0, 6) })}
  <p class="links"><a class="watch" href="${href}#${esc(lead.slug)}">Read the story<span aria-hidden="true"> →</span></a></p></aside>`;
  return `<aside class="hero-card move-card" aria-labelledby="hc-h">
  <p class="kicker"><span class="no glyph" aria-hidden="true">♘${VS}</span>Move to remember</p>
  <h2 id="hc-h"><a href="${href}#move">${inline(m.title)}</a></h2>
  ${paras(m.text)}
  <p class="links"><a class="watch" href="${href}#move">Read it in No. ${pad(latest.number)}<span aria-hidden="true"> →</span></a></p></aside>`;
}

export function renderIndex(issues, cfg) {
  const latest = issues[0];
  const heroBoard = heroFeature(latest);

  const latestBlock = latest ? `<section class="latest" aria-labelledby="latest-h">
  <p class="section-label">Latest issue <span>No. ${pad(latest.number)} · ${fmtDate(latest.date)} · ${readMinutes(latest)} min read</span></p>
  <h2 id="latest-h"><a href="${issuePath(latest)}">${inline(latest.subject)}</a></h2>
  <p class="standfirst">${inline(latest.preheader)}</p>
  <ol class="toc">${latest.stories.map((s, i) => `<li><a href="${issuePath(latest)}#${esc(s.slug)}"><span class="no ${i % 2 ? 'light' : 'dark'}" aria-hidden="true">${two(i + 1)}</span><span class="toc-t"><span class="toc-h" title="${esc(s.tournament)}">${inline(s.headline)}</span></span></a></li>`).join('')}</ol>
  <p class="links"><a class="watch button" href="${issuePath(latest)}">Read No. ${pad(latest.number)}<span aria-hidden="true"> →</span></a>${issues.length > 1 ? `<a href="archive.html">All issues</a>` : ''}</p>
</section>` : `<section class="latest" aria-labelledby="latest-h"><p class="section-label">Issue No. 001</p><h2 id="latest-h">The first issue is in the works.</h2>
  <p class="standfirst">It will cover the fortnight's elite tournaments, starting with the World Championship in Geneva. Meanwhile, read <a href="about.html">how PatzerNews is made</a>.</p></section>`;

  const body = `
<div class="wrap home">
  <section class="hero" aria-labelledby="hero-h">
    <div class="hero-copy">
      <p class="meta"><span>Every other Monday</span><span>Free</span><span>Four minutes</span></p>
      <h1 id="hero-h">The fortnight in elite chess, for club players.</h1>
      <p class="lede">${esc(cfg.tagline)} What happened, why it mattered, one move worth learning from, and what to watch next.</p>
      <div id="subscribe">${subscribeForm(cfg, 'sub-top')}</div>
    </div>
    ${heroBoard}
  </section>
  ${latestBlock}
  <section class="anatomy" aria-labelledby="anatomy-h">
    <h2 class="section-label" id="anatomy-h">In every issue</h2>
    <ul>
      <li><span class="glyph" aria-hidden="true">♜${VS}</span><h3>Three or four stories</h3><p>The fortnight's elite events: what happened, standings from the official game data, and why it matters.</p></li>
      <li><span class="glyph" aria-hidden="true">♞${VS}</span><h3>A move to remember</h3><p>One instructive moment on a board, with the idea in words you can use in your own games.</p></li>
      <li><span class="glyph" aria-hidden="true">♝${VS}</span><h3>On the horizon</h3><p>The tournaments worth following over the next two weeks, and why.</p></li>
    </ul>
  </section>
</div>`;
  return page(cfg, { title: `${cfg.title}: ${cfg.tagline}`, description: cfg.tagline, body });
}

export function renderArchive(issues, cfg) {
  const rows = issues.map((i) => `<li><a href="${issuePath(i)}"><span class="a-no">${pad(i.number)}</span><span class="a-date">${fmtDate(i.date)}</span><span class="a-subj">${inline(i.subject)}${i.practice ? ' <span class="tag">practice</span>' : ''}</span></a></li>`).join('');
  const body = `<div class="wrap narrow archive-page"><h1>Archive</h1><p class="standfirst">Every issue of ${esc(cfg.title)}, newest first.</p>
<ol class="archive" reversed>${rows || '<li class="empty">No issues yet.</li>'}</ol></div>`;
  return page(cfg, { title: `Archive · ${cfg.title}`, description: `Every issue of ${cfg.title}.`, body, path: 'archive.html' });
}

export function renderFeed(issues, cfg) {
  const items = issues.map((i) => `<item><title>${esc(i.subject)}</title><link>${esc(cfg.site_url)}/${issuePath(i)}</link><guid>${esc(cfg.site_url)}/${issuePath(i)}</guid><pubDate>${new Date(`${i.date}T07:00:00Z`).toUTCString()}</pubDate><description>${esc(i.preheader)}</description></item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(cfg.title)}</title><link>${esc(cfg.site_url)}</link><description>${esc(cfg.tagline)}</description>${items}</channel></rss>\n`;
}
