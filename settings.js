/* The settings page: one list, every setting in one place, its current value on the right. Flag: settingsList.
   This file only draws and searches. shell.js decides which rows a person gets and what each one opens. */
window.FitSettings = (() => {
  const esc = x => String(x ?? '').replace(/[&<>"]/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const ICON = {
    chat:'M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12h5', calendar:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', target:'M12 4a8 8 0 1 0 .1 0M12 9a3 3 0 1 0 .1 0', barbell:'M3 10v4M6 7v10M6 12h12M18 7v10M21 10v4',
    rise:'M4 18l6-6 4 3 6-8M15 7h5v5', bell:'M6 10a6 6 0 0 1 12 0v4l2 3H4l2-3zM10 20h4', half:'M12 4a8 8 0 1 0 .1 0M12 4v16M15 6v12M18 8v8',
    cards:'M4 5h16v6H4zM4 14h7v5H4zM14 14h6v5h-6z', fork:'M7 3v18M4 3v5q0 3 3 3t3-3V3M17 21V3q-4 3-4 9h4', sliders:'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4M4 12h14M18 10v4',
    phone:'M7 3h10v18H7zM11 18h2', cloud:'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7zM12 15V11M10 13l2-2 2 2', sheet:'M5 3h14v18H5zM5 9h14M5 15h14M12 9v12',
    clock:'M12 4a8 8 0 1 0 .1 0M12 8v4l3 2', shield:'M12 3l7 3v5q0 7-7 10-7-3-7-10V6zM9 12l2 2 4-4', help:'M12 4a8 8 0 1 0 .1 0M10 10a2 2 0 1 1 3 1.7l-1 1.3M12 16h.1',
    flag:'M6 21V4h11l-2 4 2 4H6', update:'M5 12a7 7 0 0 1 12-5l2 2M19 4v5h-5M19 12a7 7 0 0 1-12 5l-2-2M5 20v-5h5', invite:'M10 4a4 4 0 1 0 .1 0M3 20a7 6 0 0 1 11-5M18 14v6M15 17h6',
    people:'M9 5a3.5 3.5 0 1 0 .1 0M3 19a6 6 0 0 1 12 0M16 5a3.5 3.5 0 0 1 0 7M18 14a6 5 0 0 1 3 5', inbox:'M4 5h16v14H4zM4 14h5l1 2h4l1-2h5', list:'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
    check:'M4 5h16v14H4zM8 12l3 3 5-6', out:'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', leave:'M6 7h12l-1 14H7zM4 7h16M10 7V4h4v3', search:'M11 4a7 7 0 1 0 .1 0M16 16l4 4'
  };
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${ICON[name] || ICON.list}"/></svg>`;
  /* A row: id, go (what it opens), icon, label, words (extra search words), tone 'danger', hint (shown only in search) */
  const row = r => r.href ? `<a class="st-row" href="${esc(r.href)}" target="_blank" rel="noopener noreferrer" data-row="${esc(r.id || r.go)}" data-words="${esc((r.label+' '+(r.words || '')).toLowerCase())}">${icon(r.icon)}<span class="st-name">${esc(r.label)}</span><span class="st-value" data-value></span></a>` : `<button type="button" class="st-row${r.tone ? ' '+r.tone : ''}" data-go="${esc(r.go)}" data-row="${esc(r.id || r.go)}" data-words="${esc((r.label+' '+(r.words || '')).toLowerCase())}"${r.hint ? ' data-hint hidden' : ''}>${icon(r.icon)}<span class="st-name">${esc(r.label)}</span><span class="st-value" data-value></span></button>`;
  const html = ({name,email,sections,version,notice = '',search = true,who = true}) => `${who ? '<h1>Settings</h1>' : ''}${notice}
    ${who ? `<button type="button" class="st-who" data-go="profile"><span class="st-face" aria-hidden="true">${esc((name || email || '?').trim()[0]?.toUpperCase())}</span><span class="st-name"><b>${esc(name || 'Your profile')}</b><small>${esc(email)}</small></span></button>` : ''}
    ${search ? `<label class="st-find">${icon('search')}<input type="search" id="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off"></label><p class="st-none" role="status" hidden>Nothing matches. Try another word.</p>` : ''}
    ${sections.map(s => `<section class="st-group"${s.rows.every(r => r.hint) ? ' hidden' : ''}>${s.title ? `<h2>${esc(s.title)}</h2>` : ''}<div>${s.rows.map(row).join('')}</div></section>`).join('')}
    ${who ? `<p class="st-version">The Fit Company ${esc(version)}</p>` : ''}`;
  function values(host,map) {
    for (const b of host.querySelectorAll('.st-row')) {
      const v = map[b.dataset.row] || '', spot = b.querySelector('[data-value]');
      if (spot.textContent !== v) spot.textContent = v;
    }
  }
  function wire(host) {
    const box = host.querySelector('#search');if (!box) return;
    box.oninput = () => {
      const words = box.value.trim().toLowerCase().split(/\s+/).filter(Boolean);let any = false;
      for (const s of host.querySelectorAll('.st-group')) {
        const title = (s.querySelector('h2')?.textContent || '').toLowerCase();let n = 0;
        for (const b of s.querySelectorAll('.st-row')) {
          const ok = words.length ? words.every(w => b.dataset.words.includes(w) || title.includes(w)) : !('hint' in b.dataset);
          b.hidden = !ok;if (ok) n++;
        }
        s.hidden = !n;any = any || !!n;
      }
      host.querySelector('.st-none').hidden = any;host.querySelector('.st-who').hidden = !!words.length;
    };
  }
  return {html,values,wire,ICON};
})();
