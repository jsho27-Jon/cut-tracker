/* FitCo pull-to-refresh (1.5.7), the same in both apps.
   Pull down from the very top of the page and let go: the app first saves anything waiting to upload
   (window.FitcoBeforeReload, set by each app), then reloads completely, like a fresh open.
   Chrome's own pull gesture is turned off (on <html> only: also setting it on <body> broke touch scrolling
   in the Food app, together with its overflow-x rule – fixed in 1.5.8) so only this one runs. Skipped while arranging cards or
   when a sheet / pop-up is open. */
(function () {
  const TRIGGER = 90, MAX = 140;
  const st = document.createElement('style');
  st.textContent = `html{overscroll-behavior-y:none}
#fc-ptr{position:fixed;left:50%;top:calc(8px + env(safe-area-inset-top));z-index:200;width:48px;height:48px;margin-left:-24px;border-radius:50%;background:#0b1d3a;border:2px solid #a9c25a;color:#a9c25a;display:grid;place-items:center;box-shadow:0 8px 24px rgba(0,0,0,.45);transform:translateY(-80px);opacity:0;transition:opacity .15s,transform .17s ease-out;pointer-events:none}
html[data-quiet-touch] #fc-ptr{display:none!important}
#fc-ptr svg{transition:transform .1s}
#fc-ptr.go svg{animation:fcSpin .8s linear infinite}
#fc-ptr-t{position:fixed;left:0;right:0;top:calc(64px + env(safe-area-inset-top));z-index:200;text-align:center;font:600 var(--t13,13px) system-ui,sans-serif;color:#a9c25a;opacity:0;pointer-events:none;text-shadow:0 1px 4px rgba(0,0,0,.6)}
@keyframes fcSpin{to{transform:rotate(360deg)}}`;
  document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'fc-ptr'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>';
  const tx = document.createElement('div'); tx.id = 'fc-ptr-t'; tx.setAttribute('aria-live', 'polite');
  const ready = () => { document.body.appendChild(el); document.body.appendChild(tx); };
  if (document.body) ready(); else document.addEventListener('DOMContentLoaded', ready);

  let x0=0,y0 = null, d = 0, busy = false;
  const blocked = (t) => !window.FitcoFlags?.on('gestures') || document.querySelector('.fc-edit, .fc-menu, html:not([data-embedded]) #splash, #fx, #pv:not([hidden]):not(.hidden)') ||
    document.querySelector('.sheet-wrap:not(.hidden), .sheet.open, #ovl:not([hidden]), .ovl:not([hidden])') ||
    (t && t.closest && t.closest('input, select, textarea, .fc-rail, [data-no-ptr]'));
  const show = (px) => {
    const p = Math.min(1, px / TRIGGER);
    el.style.opacity = String(Math.min(1, p * 1.4)); el.style.transform = `translateY(${Math.min(px, MAX) * 0.6 - 30}px)`;
    el.firstChild.style.transform = `rotate(${p * 300}deg)`;
    tx.style.opacity = px > 30 ? '1' : '0'; tx.textContent = px >= TRIGGER ? 'Release to sync' : 'Pull to sync';
  };
  const hide = () => { el.style.opacity = '0'; el.style.transform = 'translateY(-80px)'; tx.style.opacity = '0'; };
  addEventListener('touchstart', (e) => { if (busy || window.scrollY > 0 || e.touches.length !== 1 || blocked(e.target)) { y0 = null; return; } x0=e.touches[0].clientX;y0 = e.touches[0].clientY; d = 0; }, { passive: true });
  addEventListener('touchmove', (e) => { if (y0 == null) return; if(e.touches.length!==1||Math.abs(e.touches[0].clientX-x0)>40){y0=null;hide();return}d = e.touches[0].clientY - y0; if (d <= 0 || window.scrollY > 0) { hide(); return; } show(d); }, { passive: true });
  addEventListener('touchend', async () => {
    if (y0 == null) return; y0 = null;
    if (d < TRIGGER || busy) { hide(); return; }
    if(window.FITCO_EMBED&&FitcoFlags.on('quietSync')){
      busy=true;hide();try{await parent.FitcoShell.refreshQuiet()}finally{busy=false}return
    }
    if(window.FITCO_EMBED){hide();if(!parent.FitcoShell.busy())parent.FitcoShell.go('retry');return;}
    busy = true; el.classList.add('go'); el.style.opacity = '1'; el.style.transform = 'translateY(24px)'; tx.style.opacity = '1'; tx.textContent = 'Saving, then refreshing…';
    try { if (window.FitcoBeforeReload) await Promise.race([window.FitcoBeforeReload(), new Promise((r) => setTimeout(r, 5000))]); } catch (er) { /* reload anyway: unsent changes stay saved on the phone */ }
    location.reload();
  });
  addEventListener('touchcancel', () => { y0 = null; hide(); });
})();
