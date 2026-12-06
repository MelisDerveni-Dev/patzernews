// Studio: theme switch, technical-log toggle, live steps, live conversation, length counters.
// No framework, no build step.

// Theme: follows the system until you choose; the choice is remembered.
const root = document.documentElement;
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (root.dataset.theme || (sysDark.matches ? 'dark' : 'light')) === 'dark';
const themeBtn = document.querySelector('[data-theme-toggle]');
const paint = () => { if (themeBtn) themeBtn.textContent = isDark() ? 'Light' : 'Dark'; };
if (!root.dataset.theme && sysDark.matches) root.dataset.theme = 'dark';
themeBtn?.addEventListener('click', () => {
  root.dataset.theme = isDark() ? 'light' : 'dark';
  try { localStorage.setItem('st-theme', root.dataset.theme); } catch {}
  paint();
});
paint();

// "Show the technical log too"
for (const box of document.querySelectorAll('[data-tech-toggle]')) {
  const list = box.closest('section, .card')?.querySelector('.steps');
  const on = localStorage.getItem('st-tech') === '1';
  box.checked = on; list?.classList.toggle('tech', on);
  box.addEventListener('change', () => { list?.classList.toggle('tech', box.checked); try { localStorage.setItem('st-tech', box.checked ? '1' : '0'); } catch {} });
}

// Live steps: the server streams each event of a running job (Server-Sent Events).
const level = (k) => (k === 'agent' || k === 'done' || k === 'start' ? 'head' : k === 'error' ? 'error' : ['file', 'fetch', 'search'].includes(k) ? 'line' : 'tech');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1).replace(/-/g, ' ') : '');
for (const list of document.querySelectorAll('.steps[data-live]')) {
  const src = new EventSource(`/events/${list.dataset.live}`);
  src.onmessage = (e) => {
    const l = JSON.parse(e.data);
    const lv = level(l.kind);
    const text = l.kind === 'agent' ? `${cap(l.who)} · ${l.text}` : lv === 'line' ? `${cap(l.who || '')} ${l.text}`.trim() : l.text;
    if (list.firstElementChild?.textContent.includes('Waiting for the first step')) list.firstElementChild.remove();
    const li = document.createElement('li'); li.className = `l-${lv}`;
    const t = document.createElement('time'); t.textContent = (l.t || '').slice(0, 5);
    const s = document.createElement('span'); s.textContent = text;
    li.append(t, s); list.append(li);
    if (l.end) { src.close(); setTimeout(() => location.reload(), 1500); }
  };
  src.addEventListener('end', () => src.close());
}

// Live conversation: re-read the hand-ins every 15 seconds while the newsroom runs.
for (const conv of document.querySelectorAll('.conv[data-refresh]')) {
  setInterval(async () => {
    const open = [...conv.querySelectorAll('details')].map((d) => d.open);
    const r = await fetch(conv.dataset.refresh).catch(() => null);
    if (!r?.ok) return;
    conv.innerHTML = await r.text();
    conv.querySelectorAll('details').forEach((d, i) => { d.open = Boolean(open[i]); });
  }, 15000);
}

// Preview tabs
for (const tabs of document.querySelectorAll('.tabs')) {
  tabs.addEventListener('click', (e) => { const a = e.target.closest('a'); if (!a) return; tabs.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x === a)); });
}

// Length counters (the CONTRACT limits the validator enforces) and textareas that fit their text.
for (const c of document.querySelectorAll('.count')) {
  const ta = c.closest('.field').querySelector('textarea');
  const min = Number(c.dataset.min), max = Number(c.dataset.max), unit = c.dataset.unit;
  const update = () => {
    const v = ta.value.trim();
    const n = unit === 'words' ? (v ? v.split(/\s+/).length : 0) : v.length;
    c.textContent = `${n} ${unit} · ${min}–${max}`;
    c.classList.toggle('bad', n < min || n > max);
  };
  const fit = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 2}px`; };
  ta.addEventListener('input', () => { update(); fit(); });
  update(); fit();
}
