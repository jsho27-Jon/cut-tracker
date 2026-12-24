/* FitCo cards (1.5.4): arrange a screen's cards, the same way in both apps.
   Press and hold any card → edit mode:
     ↑ ↓      move a card one place          drag     press and drag a card to move it
     ×        hide a card                    + Add card   bring a hidden card back (it lands at the bottom)
     Save     keep the changes               Cancel   put everything back as it was (Esc does the same)
   Outside edit mode, "+ Add card" at the bottom of the screen also brings hidden cards back.
   Cards new to the screen (e.g. after an app update) appear at the bottom.
   Usage: FitcoCards.apply(container, 'screen-key') after the cards are on the page. A card is a direct
   child with data-card="key" and data-title="Name". Layout is kept on this phone ('fitco-cards:<key>'). */
(function () {
  const LP_MS = 480, MOVE_TOL = 10;
  const state = {};   // screen key → { editing, draft: {order, hidden}, snap }
  const natural = {}; // screen key → the cards' original order, as the app first drew them
  const load = (k) => { try { return JSON.parse(localStorage.getItem('fitco-cards:' + k)) || {}; } catch (e) { return {}; } };
  const save = (k, v) => { try { localStorage.setItem('fitco-cards:' + k, JSON.stringify(v)); } catch (e) {} };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const css = `
[data-card]{position:relative}
[data-card][hidden]{display:none!important}
.fc-edit [data-card]{animation:fcShake .32s ease-in-out infinite alternate;touch-action:none;-webkit-user-select:none;user-select:none;cursor:grab}
.fc-edit [data-card]:nth-child(2n){animation-delay:-.16s}
.fc-edit [data-card] *{pointer-events:none}
.fc-edit [data-card] > .fc-ctl, .fc-edit [data-card] > .fc-ctl *{pointer-events:auto}
@keyframes fcShake{from{transform:rotate(-.5deg)}to{transform:rotate(.5deg)}}
[data-card] > .fc-ctl{position:absolute!important;top:8px;right:8px;left:auto;z-index:6!important;margin:0;display:flex;gap:6px}
.fc-ctl button{width:40px;height:40px;border-radius:50%;border:2px solid #fff;background:#0b1d3a;color:#fff;font:700 var(--t18,18px)/1 system-ui,sans-serif;display:grid;place-items:center;padding:0;box-shadow:0 4px 12px rgba(0,0,0,.4);cursor:pointer}
.fc-ctl button:disabled{opacity:.35;cursor:default}
.fc-ctl .fc-x{background:#b3261e;font-size:var(--t20,20px)}
.fc-drag{opacity:.92;z-index:30;box-shadow:0 24px 60px rgba(0,0,0,.55)!important;animation:none!important;transform:scale(1.02)!important}
.fc-bar{position:sticky;top:calc(64px + env(safe-area-inset-top));z-index:31;display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px;padding:10px 12px;border-radius:16px;background:rgba(169,194,90,.95);color:#0b1d3a;font:600 var(--t14,14px)/1.3 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.fc-bar span{flex:1 1 100%}
.fc-bar button{min-height:44px;padding:0 14px;border-radius:12px;border:2px solid #0b1d3a;background:transparent;color:#0b1d3a;font:700 var(--t15,15px) system-ui,sans-serif;cursor:pointer}
.fc-bar .fc-save{background:#0b1d3a;color:#fff;margin-left:auto}
.fc-foot{margin-top:14px;display:flex;justify-content:center}
.fc-add{min-height:44px;display:inline-flex;align-items:center;gap:8px;padding:0 16px;border-radius:999px;border:1px dashed currentColor;background:transparent;color:inherit;font:600 var(--t15,15px) system-ui,sans-serif;cursor:pointer;opacity:.85}
.fc-add b{font-size:var(--t20,20px);line-height:1}
.fc-rail{position:fixed;right:2px;top:calc(76px + env(safe-area-inset-top));bottom:calc(16px + env(safe-area-inset-bottom));width:46px;z-index:40;touch-action:none;cursor:pointer}
.fc-rail::before{content:"";position:absolute;right:10px;top:0;bottom:0;width:10px;border-radius:6px;background:rgba(127,140,160,.35)}
.fc-rail i{position:absolute;right:4px;width:22px;min-height:64px;border-radius:12px;background:#a9c25a;border:2px solid #0b1d3a;box-shadow:0 4px 14px rgba(0,0,0,.45)}
.fc-rail i::after{content:"";position:absolute;left:5px;right:5px;top:50%;height:8px;margin-top:-4px;border-top:2px solid #0b1d3a;border-bottom:2px solid #0b1d3a}
.fc-edit{padding-right:34px}
.fc-hint{margin:12px 0 0;font:500 var(--t12,12px) system-ui,sans-serif;opacity:.8;text-align:center}
.fc-menu{position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}
.fc-menu .fc-sheet{width:min(560px,100%);max-height:70vh;overflow:auto;background:#14294f;color:#f2f5f5;border-radius:22px 22px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -20px 60px rgba(0,0,0,.5)}
[data-theme=light] .fc-menu .fc-sheet{background:#f6f8fb;color:#0b1d3a}
.fc-sheet h3{margin:0 0 4px;font:700 var(--t20,20px) system-ui,sans-serif}.fc-sheet p{margin:0 0 12px;opacity:.7;font:500 var(--t13,13px) system-ui,sans-serif}
.fc-sheet .fc-pick{display:flex;width:100%;align-items:center;gap:10px;min-height:52px;padding:0 14px;margin:0 0 8px;border-radius:14px;border:1px solid rgba(127,140,160,.4);background:rgba(127,140,160,.12);color:inherit;font:600 var(--t16,16px) system-ui,sans-serif;text-align:left;cursor:pointer}
.fc-sheet .fc-pick b{font-size:var(--t22,22px);color:#a9c25a}
.fc-sheet .fc-close{width:100%;min-height:48px;margin-top:6px;border-radius:14px;border:0;background:transparent;color:inherit;font:600 var(--t15,15px) system-ui,sans-serif;opacity:.8;cursor:pointer}
@media (prefers-reduced-motion:reduce){.fc-edit [data-card]{animation:none;outline:2px dashed rgba(169,194,90,.8);outline-offset:3px}}`;
  function injectCss() { if (document.getElementById('fc-css')) document.getElementById('fc-css').remove(); const s = document.createElement('style'); s.id = 'fc-css'; s.textContent = css; document.head.appendChild(s); }

  const cardsOf = (c) => Array.from(c.children).filter((x) => x.dataset && x.dataset.card);
  const titleOf = (el, k) => (el && el.dataset.title) || k;

  /* The layout to show: saved (or the draft while editing). Cards that are new to the screen go to the bottom. */
  function layoutFor(key, cards) {
    const st = state[key], src = st && st.editing ? st.draft : load(key);
    const order = src.order || [], known = new Set(src.known || order), hidden = new Set(src.hidden || []);
    let now = cards.map((el) => el.dataset.card); const have = new Set(now);
    if (natural[key]) now = [...natural[key].filter((k) => have.has(k)), ...now.filter((k) => !natural[key].includes(k))];
    const keys = [...order.filter((k) => have.has(k)), ...now.filter((k) => !order.includes(k) && known.has(k)), ...now.filter((k) => !order.includes(k) && !known.has(k))];
    return { keys, hidden, hasSaved: !!src.order };
  }

  function apply(container, key) {
    if (!container) return;
    injectCss();
    const st = state[key] || (state[key] = { editing: false });
    const cards = cardsOf(container), byKey = {};
    cards.forEach((el) => { byKey[el.dataset.card] = el; });
    if (container.dataset.fcNat !== key) { container.dataset.fcNat = key; natural[key] = cards.map((el) => el.dataset.card); }   // a freshly drawn screen = original order
    const lay = layoutFor(key, cards);
    container.querySelectorAll(':scope > .fc-bar, :scope > .fc-foot, :scope > .fc-hint').forEach((n) => n.remove());
    lay.keys.forEach((k) => { const el = byKey[k]; container.appendChild(el); el.hidden = lay.hidden.has(k); el.querySelectorAll(':scope > .fc-ctl').forEach((x) => x.remove()); });
    // remember which cards this screen has seen, so ones added later land at the bottom
    if (!st.editing) { const s = load(key); const seen = new Set(s.known || []); let ch = false; lay.keys.forEach((k) => { if (!seen.has(k)) { seen.add(k); ch = true; } }); if (ch) { s.known = [...seen]; if (s.order) s.order = lay.keys; save(key, s); } }
    container.classList.toggle('fc-edit', st.editing);
    rail(st.editing);
    const hid = lay.keys.filter((k) => lay.hidden.has(k));
    if (st.editing) {
      const vis = lay.keys.filter((k) => !lay.hidden.has(k));
      vis.forEach((k, i) => {
        const el = byKey[k], t = esc(titleOf(el, k)), c = document.createElement('div'); c.className = 'fc-ctl';
        c.innerHTML = `<button type="button" data-fc-up="${k}" aria-label="Move ${t} up" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" data-fc-down="${k}" aria-label="Move ${t} down" ${i === vis.length - 1 ? 'disabled' : ''}>↓</button><button type="button" class="fc-x" data-fc-hide="${k}" aria-label="Hide ${t}">×</button>`;
        el.prepend(c);
      });
      const bar = document.createElement('div'); bar.className = 'fc-bar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Arrange cards');
      bar.innerHTML = `<span>Arrange cards: ↑ ↓ or drag to move, × to hide.</span><button type="button" data-fc-cancel>Cancel</button>${hid.length ? `<button type="button" data-fc-addmenu>+ Add card</button>` : ''}<button type="button" class="fc-save" data-fc-save>Save</button>`;
      container.prepend(bar);
    } else {
      if (hid.length) { const f = document.createElement('div'); f.className = 'fc-foot'; f.innerHTML = `<button type="button" class="fc-add" data-fc-addmenu><b>+</b> Add card (${hid.length} hidden)</button>`; container.appendChild(f); }
      if (!load(key).hinted) { const h = document.createElement('p'); h.className = 'fc-hint'; h.textContent = 'Tip: press and hold a card to move, hide or add cards.'; container.appendChild(h); }
    }
    const own = container.querySelector(':scope > [data-customize]');
    if (own && window.FitcoFlags && FitcoFlags.on('finishing')) container.append(own);   // the Customize button stays below the cards
    if (!container.dataset.fcInit) { container.dataset.fcInit = '1'; wire(container, key); }
    document.dispatchEvent(new CustomEvent('fitco-cards-edit', { detail: { key, editing: st.editing } }));
  }

  function currentDraft(container, key) {
    const cards = cardsOf(container);
    return { order: cards.map((el) => el.dataset.card), hidden: cards.filter((el) => el.hidden).map((el) => el.dataset.card) };
  }
  function startEdit(container, key) {
    const st = state[key]; if (st.editing) return;
    st.snap = load(key); st.draft = currentDraft(container, key); st.editing = true;
    if (!st.snap.order) st.snap.order = st.draft.order.slice();   // so Cancel can put the cards back exactly as they were
    const s = load(key); s.hinted = 1; save(key, s); st.snap.hinted = 1;
    apply(container, key);
  }
  function endEdit(container, key, keep) {
    const st = state[key]; if (!st.editing) return;
    if (keep) { const s = load(key); s.order = currentDraft(container, key).order; s.hidden = st.draft.hidden; s.known = [...new Set([...(s.known || []), ...s.order])]; save(key, s); }
    else save(key, st.snap);
    st.editing = false; st.draft = null; st.snap = null;
    apply(container, key);
  }
  function addMenu(container, key) {
    const cards = cardsOf(container), lay = layoutFor(key, cards), byKey = {};
    cards.forEach((el) => { byKey[el.dataset.card] = el; });
    const hid = lay.keys.filter((k) => lay.hidden.has(k)); if (!hid.length) return;
    const m = document.createElement('div'); m.className = 'fc-menu';
    m.innerHTML = `<div class="fc-sheet" role="dialog" aria-modal="true" aria-label="Add a card"><h3>Add a card</h3><p>It goes to the bottom of the screen. You can move it from there.</p>${hid.map((k) => `<button type="button" class="fc-pick" data-fc-pick="${k}"><b>+</b>${esc(titleOf(byKey[k], k))}</button>`).join('')}<button type="button" class="fc-close">Close</button></div>`;
    document.body.appendChild(m);
    const close = () => m.remove();
    m.addEventListener('click', (e) => {
      const p = e.target.closest('[data-fc-pick]');
      if (p) {
        const k = p.dataset.fcPick, st = state[key];
        if (st.editing) { st.draft.hidden = st.draft.hidden.filter((x) => x !== k); st.draft.order = [...st.draft.order.filter((x) => x !== k), k]; const el = byKey[k]; el.hidden = false; container.appendChild(el); }
        else { const s = load(key); const ord = s.order || lay.keys; s.order = [...ord.filter((x) => x !== k), k]; s.hidden = (s.hidden || []).filter((x) => x !== k); save(key, s); }
        close(); apply(container, key); const el = byKey[k]; if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); return;
      }
      if (e.target === m || e.target.closest('.fc-close')) close();
    });
    m.querySelector('.fc-pick, .fc-close').focus();
  }
  function move(container, key, k, dir) {
    const st = state[key], vis = cardsOf(container).filter((el) => !el.hidden), i = vis.findIndex((el) => el.dataset.card === k), j = i + dir;
    if (i < 0 || j < 0 || j >= vis.length) return;
    const el = vis[i], other = vis[j];
    if (dir < 0) container.insertBefore(el, other); else container.insertBefore(el, other.nextSibling);
    st.draft.order = currentDraft(container, key).order; apply(container, key);
    const btn = el.querySelector(dir < 0 ? '[data-fc-up]' : '[data-fc-down]'); if (btn && !btn.disabled) btn.focus(); else el.scrollIntoView({ block: 'nearest' });
  }

  function wire(container, key) {
    let timer = null, start = null, drag = null, suppressClick = false;
    const cancel = () => { clearTimeout(timer); timer = null; };
    container.addEventListener('contextmenu', (e) => { if (timer || state[key].editing) e.preventDefault(); });
    container.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('[data-card]');
      if (!card || card.parentElement !== container || e.target.closest('.fc-ctl')) return;
      if (state[key].editing) { drag = { card, y0: e.clientY, moved: false }; try { card.setPointerCapture(e.pointerId); } catch (er) {} return; }
      if (e.target.closest('input, select, textarea, button, a, label, summary')) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => { timer = null; suppressClick = true; try { navigator.vibrate && navigator.vibrate(15); } catch (er) {} startEdit(container, key); }, LP_MS);
    });
    container.addEventListener('pointermove', (e) => {
      if (timer && start && (Math.abs(e.clientX - start.x) > MOVE_TOL || Math.abs(e.clientY - start.y) > MOVE_TOL)) cancel();
      if (drag) moveDrag(e);
    });
    ['pointerup', 'pointercancel'].forEach((t) => container.addEventListener(t, () => { cancel(); if (drag) endDrag(); }));
    container.addEventListener('pointerleave', cancel);
    window.addEventListener('pointerup', () => { if (drag) endDrag(); });
    container.addEventListener('click', (e) => {
      const st = state[key], t = e.target;
      const hit = (sel) => t.closest(sel);
      let h;
      if ((h = hit('[data-fc-hide]'))) { stop(e); const k = h.dataset.fcHide; st.draft.hidden = [...new Set([...st.draft.hidden, k])]; byKeyEl(k).hidden = true; st.draft.order = currentDraft(container, key).order; apply(container, key); return; }
      if ((h = hit('[data-fc-up]'))) { stop(e); move(container, key, h.dataset.fcUp, -1); return; }
      if ((h = hit('[data-fc-down]'))) { stop(e); move(container, key, h.dataset.fcDown, 1); return; }
      if (hit('[data-fc-save]')) { stop(e); endEdit(container, key, true); return; }
      if (hit('[data-fc-cancel]')) { stop(e); endEdit(container, key, false); return; }
      if (hit('[data-fc-addmenu]')) { stop(e); addMenu(container, key); return; }
      if (suppressClick || st.editing) { stop(e); suppressClick = false; }
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state[key].editing && container.isConnected && !document.querySelector('.fc-menu')) endEdit(container, key, false); });
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    const byKeyEl = (k) => cardsOf(container).find((el) => el.dataset.card === k);

    function moveDrag(e) {
      const d = drag, dy = e.clientY - d.y0;
      if (!d.moved && Math.abs(dy) < 6) return;
      d.moved = true; d.card.classList.add('fc-drag');
      const sibs = cardsOf(container).filter((el) => !el.hidden && el !== d.card);
      d.card.style.translate = `0 ${dy}px`;
      const mid = d.card.getBoundingClientRect(); const cy = mid.top + mid.height / 2;
      for (const s of sibs) {
        const r = s.getBoundingClientRect(), after = s.compareDocumentPosition(d.card) & Node.DOCUMENT_POSITION_FOLLOWING;
        if ((after && cy < r.top + r.height / 2) || (!after && cy > r.top + r.height / 2)) {
          const old = d.card.getBoundingClientRect().top;
          container.insertBefore(d.card, after ? s : s.nextSibling);
          d.y0 += d.card.getBoundingClientRect().top - old; d.card.style.translate = `0 ${e.clientY - d.y0}px`; break;
        }
      }
      if (e.clientY < 90) window.scrollBy(0, -12); else if (e.clientY > innerHeight - 90) window.scrollBy(0, 12);
    }
    function endDrag() {
      const d = drag; drag = null; if (!d) return;
      d.card.classList.remove('fc-drag'); d.card.style.translate = '';
      if (d.moved) { state[key].draft.order = currentDraft(container, key).order; apply(container, key); }
    }
  }
  /* Scroll bar while editing: the cards don't scroll the page then (they're for dragging), so this rail does.
     Drag the thumb, or tap anywhere on the rail to jump there. */
  let railEl = null, railTick = null;
  function rail(on) {
    if (!on) { if (railEl) { railEl.remove(); railEl = null; window.removeEventListener('scroll', railTick); } return; }
    if (railEl) { railTick(); return; }
    railEl = document.createElement('div'); railEl.className = 'fc-rail'; railEl.setAttribute('role', 'scrollbar'); railEl.setAttribute('aria-label', 'Scroll the page'); railEl.setAttribute('aria-orientation', 'vertical');
    railEl.innerHTML = '<i></i>'; document.body.appendChild(railEl);
    const thumb = railEl.firstChild;
    const geo = () => { const r = railEl.getBoundingClientRect(), max = Math.max(1, document.documentElement.scrollHeight - innerHeight), th = Math.max(64, r.height * innerHeight / document.documentElement.scrollHeight); return { r, max, th }; };
    railTick = () => { if (!railEl) return; const g = geo(); thumb.style.height = g.th + 'px'; thumb.style.top = ((g.r.height - g.th) * (scrollY / g.max)) + 'px'; railEl.setAttribute('aria-valuenow', String(Math.round(100 * scrollY / g.max))); };
    let grab = null;
    const go = (y) => { const g = geo(); const f = Math.min(1, Math.max(0, (y - g.r.top - grab) / Math.max(1, g.r.height - g.th))); window.scrollTo(0, f * g.max); };
    railEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const t = thumb.getBoundingClientRect(); grab = (e.clientY >= t.top && e.clientY <= t.bottom) ? e.clientY - t.top : t.height / 2; try { railEl.setPointerCapture(e.pointerId); } catch (er) {} go(e.clientY); });
    railEl.addEventListener('pointermove', (e) => { if (grab != null) { e.preventDefault(); go(e.clientY); } });
    ['pointerup', 'pointercancel'].forEach((t) => railEl.addEventListener(t, () => { grab = null; }));
    window.addEventListener('scroll', railTick, { passive: true }); railTick();
  }
  window.FitcoCards = {
    apply,startEdit,
    isEditing: (k) => !!(state[k] && state[k].editing),
    /* Admin › Reset card layout: back to the original order with every card showing. */
    reset: (k) => { const s = load(k); save(k, { hinted: s.hinted }); if (state[k]) state[k].editing = false; }
  };
})();
