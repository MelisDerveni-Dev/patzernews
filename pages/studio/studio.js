// Studio: live activity feed and length counters. No framework, no build step.

// Live feed: the server streams each newsroom event (Server-Sent Events) while a job runs.
for (const list of document.querySelectorAll('.st-feed[data-live]')) {
  const src = new EventSource(`/events/${list.dataset.live}`);
  const add = (l) => {
    const li = document.createElement('li');
    li.className = `k-${l.kind}`;
    for (const [cls, text] of [['t', l.t], ['w', l.who || ''], ['x', l.text]]) {
      const s = document.createElement('span'); s.className = cls; s.textContent = text; li.append(s);
    }
    if (list.firstElementChild?.textContent.includes('Waiting for the first event')) list.firstElementChild.remove();
    list.append(li);
    list.scrollTop = list.scrollHeight;
  };
  src.onmessage = (e) => { const l = JSON.parse(e.data); add(l); if (l.end) { src.close(); setTimeout(() => location.reload(), 1200); } };
  src.addEventListener('end', () => src.close());
  list.scrollTop = list.scrollHeight;
}

// Length counters: the same limits CONTRACT.md sets and the validator enforces.
for (const c of document.querySelectorAll('.st-count')) {
  const ta = c.closest('.st-field').querySelector('textarea');
  const min = Number(c.dataset.min), max = Number(c.dataset.max), unit = c.dataset.unit;
  const update = () => {
    const v = ta.value.trim();
    const n = unit === 'words' ? (v ? v.split(/\s+/).length : 0) : v.length;
    c.textContent = `${n} ${unit} · ${min}–${max}`;
    c.classList.toggle('bad', n < min || n > max);
  };
  const fit = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 4}px`; };
  ta.addEventListener('input', () => { update(); fit(); });
  update(); fit();
}
