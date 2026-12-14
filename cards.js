/* FitCo cards: long-press to edit a screen's cards, the same in both apps.
   Long press a card → every card shakes and shows an ×.
     ×        hides the card; hidden cards wait at the bottom of the screen, each with a + to bring it back.
     drag     move a card up or down to change the order (in edit mode, press and drag any card).
     Done     (or tap outside the cards, or Esc) ends editing.
   Usage: FitcoCards.apply(container, 'screen-key') after the container's cards are on the page.
   A card is any direct child with data-card="key" (and data-title="Name" for the hidden list).
   Layout is saved on this phone (localStorage 'fitco-cards:<screen-key>'). */
(function () {
  const LP_MS = 480, MOVE_TOL = 10;
  const state = {};   // screen key → { editing }
  const load = (k) => { try { return JSON.parse(localStorage.getItem('fitco-cards:' + k)) || {}; } catch (e) { return {}; } };
  const save = (k, v) => { try { localStorage.setItem('fitco-cards:' + k, JSON.stringify(v)); } catch (e) {} };

  const css = `
.fc-edit [data-card]{animation:fcShake .32s ease-in-out infinite alternate;touch-action:none;-webkit-user-select:none;user-select:none;cursor:grab}
.fc-edit [data-card]:nth-child(2n){animation-delay:-.16s}
.fc-edit [data-card] *{pointer-events:none}
.fc-edit [data-card] .fc-x{pointer-events:auto}
@keyframes fcShake{from{transform:rotate(-.6deg)}to{transform:rotate(.6deg)}}
[data-card] > .fc-x{position:absolute!important;top:8px;right:8px;left:auto;z-index:5!important;margin:0;width:36px;height:36px;border-radius:50%;border:2px solid #fff;background:#b3261e;color:#fff;font:700 20px/1 system-ui,sans-serif;display:grid;place-items:center;padding:0;box-shadow:0 4px 12px rgba(0,0,0,.4);cursor:pointer}
.fc-x::after{content:"";position:absolute;inset:-6px}
[data-card]{position:relative}
[data-card][hidden]{display:none!important}
.fc-drag{opacity:.92;z-index:30;box-shadow:0 24px 60px rgba(0,0,0,.55)!important;animation:none!important;transform:scale(1.02)!important}
.fc-bar{position:sticky;top:calc(64px + env(safe-area-inset-top));z-index:31;display:flex;align-items:center;gap:10px;margin:0 0 12px;padding:10px 12px;border-radius:16px;background:rgba(169,194,90,.92);color:#0b1d3a;font:600 14px/1.3 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)}
.fc-bar span{flex:1}
.fc-bar button{min-height:40px;padding:0 16px;border-radius:12px;border:0;background:#0b1d3a;color:#fff;font:700 15px system-ui,sans-serif;cursor:pointer}
.fc-hidden{margin-top:14px}
.fc-hidden h3{margin:0 0 8px;font:600 13px system-ui,sans-serif;opacity:.75;letter-spacing:.04em;text-transform:uppercase}
.fc-hidden .fc-list{display:flex;flex-wrap:wrap;gap:8px}
.fc-add{min-height:44px;display:inline-flex;align-items:center;gap:8px;padding:0 14px;border-radius:999px;border:1px dashed currentColor;background:transparent;color:inherit;font:600 14px system-ui,sans-serif;cursor:pointer;opacity:.85}
.fc-add b{font-size:20px;line-height:1}
.fc-hint{margin:14px 0 0;font:500 12px system-ui,sans-serif;opacity:.6;text-align:center}
@media (prefers-reduced-motion:reduce){.fc-edit [data-card]{animation:none;outline:2px dashed rgba(169,194,90,.8);outline-offset:3px}}`;
  function injectCss() { if (document.getElementById('fc-css')) return; const s = document.createElement('style'); s.id = 'fc-css'; s.textContent = css; document.head.appendChild(s); }

  const cardsOf = (c) => Array.from(c.children).filter((x) => x.dataset && x.dataset.card);

  function apply(container, key) {
    if (!container) return;
    injectCss();
    const st = state[key] || (state[key] = { editing: false });
    const lay = load(key), order = lay.order || [], hidden = new Set(lay.hidden || []);
    const cards = cardsOf(container), byKey = {};
    cards.forEach((el) => { byKey[el.dataset.card] = el; });
    // order: saved keys first (that still exist), then new cards in their natural order
    const keys = [...order.filter((k) => byKey[k]), ...cards.map((el) => el.dataset.card).filter((k) => !order.includes(k))];
    const anchor = container.querySelector(':scope > .fc-hidden');
    if (anchor) anchor.remove();
    container.querySelectorAll(':scope > .fc-bar, :scope > .fc-hint').forEach((n) => n.remove());
    keys.forEach((k) => { const el = byKey[k]; container.appendChild(el); el.hidden = hidden.has(k); el.querySelectorAll(':scope > .fc-x').forEach((x) => x.remove()); });
    // the hidden list sits at the bottom
    const hid = keys.filter((k) => hidden.has(k));
    if (hid.length) {
      const box = document.createElement('div'); box.className = 'fc-hidden';
      box.innerHTML = `<h3>Hidden cards</h3><div class="fc-list">${hid.map((k) => `<button type="button" class="fc-add" data-fc-show="${k}" aria-label="Show ${esc(byKey[k].dataset.title || k)}"><b>+</b>${esc(byKey[k].dataset.title || k)}</button>`).join('')}</div>`;
      container.appendChild(box);
    }
    const hint = document.createElement('p'); hint.className = 'fc-hint'; hint.textContent = st.editing ? '' : 'Tip: press and hold a card to hide or move cards.';
    if (!st.editing && !lay.hinted) container.appendChild(hint);
    setEditing(container, key, st.editing);
    if (!container.dataset.fcInit) { container.dataset.fcInit = '1'; wire(container, key); }
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function setEditing(container, key, on) {
    state[key].editing = on;
    container.classList.toggle('fc-edit', on);
    container.querySelectorAll(':scope > .fc-bar').forEach((n) => n.remove());
    cardsOf(container).forEach((el) => {
      el.querySelectorAll(':scope > .fc-x').forEach((x) => x.remove());
      if (on && !el.hidden) { const x = document.createElement('button'); x.type = 'button'; x.className = 'fc-x'; x.dataset.fcHide = el.dataset.card; x.setAttribute('aria-label', 'Hide ' + (el.dataset.title || el.dataset.card)); x.textContent = '×'; el.prepend(x); }
    });
    if (on) {
      const bar = document.createElement('div'); bar.className = 'fc-bar'; bar.setAttribute('role', 'status');
      bar.innerHTML = '<span>Tap × to hide a card. Press and drag a card to move it.</span><button type="button" data-fc-done>Done</button>';
      container.prepend(bar);
      const lay = load(key); if (!lay.hinted) { lay.hinted = 1; save(key, lay); }
      container.querySelectorAll(':scope > .fc-hint').forEach((n) => n.remove());
    }
    document.dispatchEvent(new CustomEvent('fitco-cards-edit', { detail: { key, editing: on } }));
  }
  function saveOrder(container, key) {
    const lay = load(key); lay.order = cardsOf(container).map((el) => el.dataset.card); save(key, lay);
  }

  function wire(container, key) {
    let timer = null, start = null, drag = null, suppressClick = false;
    const cancel = () => { clearTimeout(timer); timer = null; };
    container.addEventListener('contextmenu', (e) => { if (timer || state[key].editing) e.preventDefault(); });
    container.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('[data-card]');
      if (!card || card.parentElement !== container || e.target.closest('.fc-x')) return;
      if (state[key].editing) { beginDrag(e, card); return; }
      if (e.target.closest('input, select, textarea, button, a, label, summary')) return;
      start = { x: e.clientX, y: e.clientY };
      timer = setTimeout(() => { timer = null; suppressClick = true; try { navigator.vibrate && navigator.vibrate(15); } catch (er) {} setEditing(container, key, true); }, LP_MS);
    });
    container.addEventListener('pointermove', (e) => {
      if (timer && start && (Math.abs(e.clientX - start.x) > MOVE_TOL || Math.abs(e.clientY - start.y) > MOVE_TOL)) cancel();
      if (drag) moveDrag(e);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => container.addEventListener(t, (e) => { cancel(); if (drag && t !== 'pointerleave') endDrag(); }));
    window.addEventListener('pointerup', () => { if (drag) endDrag(); });
    container.addEventListener('click', (e) => {
      const x = e.target.closest('[data-fc-hide]'); if (x) { e.preventDefault(); e.stopPropagation(); const lay = load(key); lay.hidden = [...new Set([...(lay.hidden || []), x.dataset.fcHide])]; saveOrder(container, key); const l2 = load(key); l2.hidden = lay.hidden; save(key, l2); apply(container, key); return; }
      const s = e.target.closest('[data-fc-show]'); if (s) { e.preventDefault(); e.stopPropagation(); const lay = load(key); lay.hidden = (lay.hidden || []).filter((k) => k !== s.dataset.fcShow); save(key, lay); apply(container, key); return; }
      if (e.target.closest('[data-fc-done]')) { e.preventDefault(); e.stopPropagation(); setEditing(container, key, false); apply(container, key); return; }
      if (suppressClick || state[key].editing) { e.preventDefault(); e.stopPropagation(); suppressClick = false; }
    }, true);
    document.addEventListener('pointerdown', (e) => { if (state[key].editing && !container.contains(e.target) && container.isConnected) { setEditing(container, key, false); apply(container, key); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state[key].editing && container.isConnected) { setEditing(container, key, false); apply(container, key); } });

    function beginDrag(e, card) {
      if (e.target.closest('.fc-x')) return;
      drag = { card, y0: e.clientY, moved: false };
      try { card.setPointerCapture(e.pointerId); } catch (er) {}
    }
    function moveDrag(e) {
      const d = drag, dy = e.clientY - d.y0;
      if (!d.moved && Math.abs(dy) < 6) return;
      d.moved = true; d.card.classList.add('fc-drag');
      const sibs = cardsOf(container).filter((el) => !el.hidden && el !== d.card);
      d.card.style.translate = `0 ${dy}px`;
      const mid = d.card.getBoundingClientRect(); const cy = mid.top + mid.height / 2;
      for (const s of sibs) {
        const r = s.getBoundingClientRect();
        const before = s.compareDocumentPosition(d.card) & Node.DOCUMENT_POSITION_FOLLOWING;   // card is after s
        if (before && cy < r.top + r.height / 2) { const old = d.card.getBoundingClientRect().top; container.insertBefore(d.card, s); const nw = d.card.getBoundingClientRect().top; d.y0 += nw - old; d.card.style.translate = `0 ${e.clientY - d.y0}px`; break; }
        if (!before && cy > r.top + r.height / 2) { const old = d.card.getBoundingClientRect().top; container.insertBefore(d.card, s.nextSibling); const nw = d.card.getBoundingClientRect().top; d.y0 += nw - old; d.card.style.translate = `0 ${e.clientY - d.y0}px`; }
      }
      // keep the dragged card in view near the screen edges
      if (e.clientY < 90) window.scrollBy(0, -12); else if (e.clientY > innerHeight - 90) window.scrollBy(0, 12);
    }
    function endDrag() {
      const d = drag; drag = null; if (!d) return;
      d.card.classList.remove('fc-drag'); d.card.style.translate = '';
      if (d.moved) saveOrder(container, key);
    }
  }
  window.FitcoCards = { apply, isEditing: (k) => !!(state[k] && state[k].editing), reset: (k) => { save(k, {}); } };
})();
