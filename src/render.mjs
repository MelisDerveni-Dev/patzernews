// Turns validated issue JSON into web pages and email markdown. No dependencies.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const paras = (s) => String(s).split(/\n\s*\n/).map((p) => `<p>${inline(p.trim())}</p>`).join('\n');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const pad = (n) => String(n).padStart(3, '0');
export const issuePath = (issue) => `issues/${pad(issue.number)}.html`;
const fmtScore = (n) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ''}½`);
export const fmtDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fmtRange = (a, b) => {
  const o = { day: 'numeric', month: 'short', timeZone: 'UTC' };
  const A = new Date(`${a}T12:00:00Z`).toLocaleDateString('en-GB', o), B = new Date(`${b}T12:00:00Z`).toLocaleDateString('en-GB', o);
  return a === b ? A : `${A} – ${B}`;
};
export const readMinutes = (issue) => {
  const text = [issue.intro, ...issue.stories.flatMap((s) => [s.body, s.why]), issue.move.text, ...issue.horizon.map((h) => h.why)].join(' ');
  return Math.max(1, Math.round(text.split(/\s+/).length / 200));
};

export function subscribeForm(cfg, id = 'sub') {
  // No list account yet: never point a public form at a username we don't own.
  if (!cfg.buttondown_username) {
    return `<div class="subscribe"><p class="label">Sign-up opens soon</p>
  <p class="fine">PatzerNews is running practice issues before launch. Every other Monday, free, double opt-in. <a href="${cfg.base}privacy.html">Privacy</a></p></div>`;
  }
  return `<form class="subscribe" action="https://buttondown.com/api/emails/embed-subscribe/${esc(cfg.buttondown_username)}" method="post" target="_blank">
  <label for="${id}">Get the next issue</label>
  <div class="row"><input id="${id}" type="email" name="email" placeholder="you@example.com" required autocomplete="email">
  <input type="hidden" name="embed" value="1"><button type="submit">Subscribe</button></div>
  <p class="fine">Free. Every other Monday. You'll get one email to confirm. Unsubscribe in one click. <a href="${cfg.base}privacy.html">Privacy</a></p>
</form>`;
}

export function page(cfg, { title, description, body, path = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(cfg.site_url)}/${esc(path)}">
<link rel="alternate" type="application/rss+xml" title="${esc(cfg.title)}" href="${cfg.base}feed.xml">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><rect width='8' height='8' fill='%231d3b33'/><rect x='8' y='8' width='8' height='8' fill='%231d3b33'/></svg>">
<link rel="stylesheet" href="${cfg.base}style.css">
</head>
<body>
<header class="masthead"><a class="brand" href="${cfg.base}index.html"><span class="mark" aria-hidden="true"></span>${esc(cfg.title)}</a>
<nav><a href="${cfg.base}archive.html">Archive</a><a href="${cfg.base}about.html">About</a></nav></header>
<main>
${body}
</main>
<footer><p>${esc(cfg.title)}: ${esc(cfg.tagline)}</p><p><a href="${cfg.base}about.html">How it's made</a> · <a href="${cfg.base}privacy.html">Privacy</a> · <a href="${cfg.base}feed.xml">RSS</a></p></footer>
</body>
</html>
`;
}

function standingsTable(s) {
  if (!s.standings?.length) return '';
  return `<table class="standings"><caption>Standings</caption>
<tbody>${s.standings.map((r, i) => `<tr><td class="pos">${i + 1}</td><td>${esc(r.player)}</td><td class="pts">${fmtScore(r.score)}</td></tr>`).join('')}</tbody></table>`;
}

export function renderIssue(issue, cfg) {
  const stories = issue.stories.map((s, i) => `
<article class="story" id="${esc(s.slug)}">
  <p class="kicker">${String(i + 1).padStart(2, '0')} · ${esc(s.tournament)}</p>
  <h2>${inline(s.headline)}</h2>
  <div class="story-grid"><div>${paras(s.body)}</div>${standingsTable(s)}</div>
  <p class="why"><span>Why it matters</span> ${inline(s.why)}</p>
  <p class="links"><a class="watch" href="${esc(s.watch_url)}">Replay the games</a>${s.sources.map((u) => `<a href="${esc(u)}">${esc(host(u))}</a>`).join('')}</p>
</article>`).join('\n');

  const m = issue.move;
  const horizon = issue.horizon.map((h) => `<li><span class="when">${fmtRange(h.start, h.end)}</span><a href="${esc(h.url)}">${esc(h.name)}</a><span class="hwhy">${inline(h.why)}</span></li>`).join('\n');

  const body = `
<article class="issue">
  ${issue.practice ? '<p class="practice">Practice issue: not sent to subscribers</p>' : ''}
  <p class="meta">Issue #${issue.number} · ${fmtDate(issue.date)} · ${readMinutes(issue)} min read</p>
  <h1>${inline(issue.subject)}</h1>
  <div class="intro">${paras(issue.intro)}</div>
  ${stories}
  <section class="move">
    <p class="kicker">Move to remember</p>
    <h2>${inline(m.title)}</h2>
    ${paras(m.text)}
    <p class="links"><a class="watch" href="${esc(m.url)}">See the position</a></p>
  </section>
  <section class="horizon">
    <p class="kicker">On the horizon</p>
    <ul>${horizon}</ul>
  </section>
</article>
${subscribeForm(cfg, 'sub-bottom')}`;
  return page(cfg, { title: `${issue.subject} · ${cfg.title} #${issue.number}`, description: issue.preheader, body, path: issuePath(issue) });
}

// Markdown for Buttondown. Links are absolute; standings are a plain list (tables break in some mail apps).
export function renderEmail(issue, cfg) {
  const L = [];
  L.push(`*${issue.preheader}*`, '', issue.intro, '');
  issue.stories.forEach((s, i) => {
    L.push('---', '', `**${String(i + 1).padStart(2, '0')} · ${s.tournament}**`, '', `## ${s.headline}`, '', s.body, '');
    if (s.standings?.length) L.push(`Standings: ${s.standings.slice(0, 5).map((r) => `${r.player} ${fmtScore(r.score)}`).join(' · ')}`, '');
    L.push(`**Why it matters:** ${s.why}`, '', `[Replay the games](${s.watch_url}) · ${s.sources.map((u) => `[${host(u)}](${u})`).join(' · ')}`, '');
  });
  L.push('---', '', '**Move to remember**', '', `## ${issue.move.title}`, '', issue.move.text, '', `[See the position](${issue.move.url})`, '');
  L.push('---', '', '**On the horizon**', '');
  issue.horizon.forEach((h) => L.push(`- **${fmtRange(h.start, h.end)}** [${h.name}](${h.url}): ${h.why}`));
  L.push('', '---', '', `[Read this issue on the web](${cfg.site_url}/${issuePath(issue)}). Written with AI agents, checked by code, approved by a human.`);
  return L.join('\n');
}

export function renderIndex(issues, cfg) {
  const latest = issues[0];
  const body = `
<section class="hero">
  <h1>The fortnight in elite chess, for club players.</h1>
  <p class="lede">${esc(cfg.tagline)} What happened, why it mattered, one move worth learning from, and what to watch next.</p>
  ${subscribeForm(cfg, 'sub-top')}
</section>
${latest ? `<section class="latest"><p class="kicker">Latest issue</p>
  <h2><a href="${issuePath(latest)}">${inline(latest.subject)}</a></h2>
  <p class="meta">#${latest.number} · ${fmtDate(latest.date)} · ${readMinutes(latest)} min read</p>
  <p>${inline(latest.preheader)}</p>
  <ul class="toc">${latest.stories.map((s) => `<li><a href="${issuePath(latest)}#${esc(s.slug)}">${inline(s.headline)}</a></li>`).join('')}</ul>
</section>` : ''}
${latest ? '' : `<section class="latest"><p class="kicker">Issue #1</p><h2>The first issue is in the works.</h2>
  <p>It will cover the fortnight's elite tournaments, starting with the World Championship in Geneva. Meanwhile, read <a href="about.html">how PatzerNews is made</a>.</p></section>`}
${issues.length > 1 ? `<p class="more"><a href="archive.html">All issues →</a></p>` : ''}`;
  return page(cfg, { title: `${cfg.title}: ${cfg.tagline}`, description: cfg.tagline, body });
}

export function renderArchive(issues, cfg) {
  const body = `<h1>Archive</h1><ul class="archive">${issues.map((i) => `<li><span class="when">#${i.number} · ${fmtDate(i.date)}</span><a href="${issuePath(i)}">${inline(i.subject)}</a>${i.practice ? ' <span class="tag">practice</span>' : ''}</li>`).join('')}</ul>`;
  return page(cfg, { title: `Archive · ${cfg.title}`, description: `Every issue of ${cfg.title}.`, body, path: 'archive.html' });
}

export function renderFeed(issues, cfg) {
  const items = issues.map((i) => `<item><title>${esc(i.subject)}</title><link>${esc(cfg.site_url)}/${issuePath(i)}</link><guid>${esc(cfg.site_url)}/${issuePath(i)}</guid><pubDate>${new Date(`${i.date}T07:00:00Z`).toUTCString()}</pubDate><description>${esc(i.preheader)}</description></item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(cfg.title)}</title><link>${esc(cfg.site_url)}</link><description>${esc(cfg.tagline)}</description>${items}</channel></rss>\n`;
}
