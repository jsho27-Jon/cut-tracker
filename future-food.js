// Phone-only extension of the existing TrackerStore commit. Never part of DB.tables.
window.FutureFood = (() => {
  'use strict';
  const enabled = () => FitcoFlags.on('futureFoodPlan') && FitcoFlags.on('nutrition');
  const issue = 'Reopen Food with the original account and Sheet to review this plan.';
  const requireState = (ok,message=issue) => { if (!ok) throw Error(message); };
  function scope() {
    const o=FitcoGuard.owner(), email=FitcoFlags.me()?.email, sheet=SHEET_ID();
    return email && sheet && o?.email===email && o.id===sheet &&
      loadJSON('fitco-flags-owner')===email && FitcoFlags.on('nutrition') ? JSON.stringify([email,sheet]) : '';
  }
  function state() {
    const s=DB.futureFood;
    return s?.version===1 && s.scope && s.scope===scope() && s.pending && s.review ? s : null;
  }
  const list = () => Object.values(state()?.pending || {});
  // Filter by ID even while signed out. Expose the actual snapshot only to its owner.
  const pending = id => !!DB.futureFood?.pending && Object.hasOwn(DB.futureFood.pending,id);
  const get = id => pending(id) ? state()?.pending[id] : undefined;
  const actual = id => T('FoodEntries')[id];
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const paused = 'Future planning was removed. Restore saved meals to the Food log when you are ready.';
  function write(fn,allowPaused=false) {
    return TrackerStore.batch(()=>{
      const key=scope();
      requireState(key && !TrackerStore.locked());
      requireState(allowPaused || enabled(),paused);
      const s=state() || (!DB.futureFood && {version:1,scope:key,pending:{},review:{}});
      requireState(s);
      // Mark dirty before changing anything so an exception also resets the in-memory copy.
      persist();
      DB.futureFood=s;
      const result=fn(s);
      requireState(scope()===key);
      return result;
    },{verifyWrites:true});
  }
  // Group only pending edits made in this transaction. Never copy back a database snapshot.
  function remember(s,id) {
    if (!s.undo || s.undo.commit!==DB.commit || s.undo.kind!=='edit')
      s.undo={kind:'edit',commit:DB.commit,before:{}};
    if (!Object.hasOwn(s.undo.before,id)) s.undo.before[id]=s.pending[id] || null;
  }
  function stage(row,previous) {
    return write(s=>{
      requireState(row.id && row.clientRequestId && !row.bookingId && !actual(row.id));
      requireState(!Object.values(s.pending).some(p=>p.id!==row.id && p.clientRequestId===row.clientRequestId));
      requireState(previous ? same(previous,s.pending[row.id]) : !s.pending[row.id] && row.day>todayStr(),
        'The plan changed. Check the date and reopen it.');
      remember(s,row.id);
      s.pending[row.id]={...row};
      return {status:'ok',entry:row,message:'Planned on this phone'};
    });
  }
  function remove(row) {
    return write(s=>{
      requireState(same(s.pending[row.id],row));
      remember(s,row.id);
      delete s.pending[row.id];
      return {status:'ok',message:'Removed from this plan'};
    });
  }
  function swap(row,food) {
    requireState(food?.name && !row.photoId);
    return stage(recompute({...row,...snapshotFrom(food),unit:'g',updatedAt:nowIso()}),row);
  }
  // Normal FoodEntries key and wire format. Keep just these jobs out of batch
  // upload so a missing readback can never acknowledge a whole group.
  function bind(s,r,kind) {
    const op=QUEUE.find(q=>q.tab==='FoodEntries' && q.key===r.id && q.kind===kind && !q.inFlight);
    if (!op && kind==='delete' && !CONFIGURED) return;
    requireState(op);
    op.solo=true;
    op.planScope=s.scope;
    if(kind==='delete') op.expectedPlan=r;
  }
  const sameRow=(a,b)=>a && b && SCHEMA.FoodEntries.cols.every(k=>toCell(a[k])===toCell(b[k]));
  async function send(op) {
    const tab='FoodEntries', id=op.key, deleting=op.kind==='delete';
    const check=(ok)=>{if(!ok || !op.planScope || scope()!==op.planScope)
      throw new NetError('Plan sync paused. Check account, Sheet and food entry before retrying.','guard');};
    check(op.tab===tab && op.solo && (deleting || op.kind==='upsert'));
    const expected=deleting ? op.expectedPlan : actual(id);
    check(expected && expected.id===id && expected.clientRequestId);
    async function visible() {
      check(true);
      const keys=await keyCells(tab), i=keys.indexOf(id);
      check(i===keys.lastIndexOf(id));
      if (i===-1) return false;
      const n=i+2, [rows]=await readRanges(tab,['A'+n+':'+lastCol(tab)+n]);
      check(rows.length===1 && rowFor(tab,expected).every((v,j)=>v===null || v===String(rows[0][j]??'')));
      return true;
    }
    const present=await visible();
    check(true);
    if(deleting && present) await sheetDelete(tab,id);
    if(!deleting && !present) await sheetUpsert(tab,expected);
    check((await visible())===!deleting);
    setSynced(tab,id,!deleting);
  }
  function confirm(rows,restore=false) {
    return write(s=>{
      requireState(rows.length && new Set(rows.map(r=>r.id)).size===rows.length);
      for (const r of rows) {
        requireState(r.day<=todayStr() || (restore && !enabled()),'Confirm on the planned day or later.');
        requireState(same(s.pending[r.id],r) && !actual(r.id) &&
          !Object.values(T('FoodEntries')).some(x=>x.clientRequestId===r.clientRequestId),
          'Already confirmed or changed. Reopen the plan.');
      }
      const sent=[];
      for (const r of rows) {
        const e={...r,updatedAt:nowIso()};
        delete s.pending[r.id];
        putRec('FoodEntries',e);
        bind(s,e,'upsert');
        sent.push(e);
      }
      s.undo={kind:'confirm',sent};
      return {status:'ok',message:restore?'Restored to Food log · check Sync for upload':'Confirmed on this phone · check Sync for upload'};
    },restore && !enabled());
  }
  function undo(expected,recover=false) {
    return write(s=>{
      const u=s.undo;
      requireState(u && same(u,expected),'This change is no longer the latest one.');
      if (u.kind==='confirm') {
        for (const r of u.sent) {
          requireState(sameRow(actual(r.id),r) && !s.pending[r.id] &&
            !QUEUE.some(op=>op.tab==='FoodEntries' && op.key===r.id && (op.inFlight || op.unknownOutcome)),
            'This meal changed or is syncing. Check Sync before undoing.');
        }
        for (const r of u.sent) {
          delRec('FoodEntries',r.id);
          bind(s,r,'delete');
          s.pending[r.id]=r;
        }
      } else {
        for (const [id,before] of Object.entries(u.before)) {
          requireState(!actual(id));
          if (before) s.pending[id]=before;
          else delete s.pending[id];
        }
      }
      delete s.undo;
      return {message:'Plan change undone on this phone'};
    },recover && !enabled());
  }
  // Existing future direct rows retain their Sheet IDs. Only mark what we actually
  // observed in the future. Never infer historical intent from a timestamp.
  function observe() {
    if (!enabled()) return;
    const today=todayStr();
    const rows=Object.values(T('FoodEntries')).filter(r=>!r.bookingId && r.day>today &&
      DB.futureFood?.review?.[r.id]!==r.day);
    if (!rows.length || !scope()) return;
    write(s=>{for(const r of rows)s.review[r.id]=r.day;},true);
  }
  function held(r) {
    return enabled() && !r.bookingId && (r.day>todayStr() || !!r.day && DB.futureFood?.review?.[r.id]===r.day);
  }
  function accept(r) {
    return write(s=>{
      requireState(!r.bookingId && s.review[r.id]===r.day && r.day<=todayStr() && same(actual(r.id),r));
      delete s.review[r.id];
      return {message:'Existing row counted on this phone'};
    });
  }
  function protect(r) {
    requireState(!QUEUE.some(q=>q.planScope && q.key===r.id && (q.inFlight || q.unknownOutcome || q.tries)),
      'Resolve the pending confirmation in Sync first.');
    requireState(!held(r),'Review the existing Sheet entry separately before changing it.');
  }
  function action(cmd,label,value='') {
    return '<button class="btn soft sm" style="min-height:44px" data-future="'+cmd+'" data-plan-id="'+esc(value)+'">'+esc(label)+'</button>';
  }
  function recoveryTools() {
    const u=state()?.undo;
    return !enabled() && u && (u.kind==='edit' || u.sent.every(r=>sameRow(actual(r.id),r)))
      ? action('recoveryUndo','Undo last saved meal change') : '';
  }
  function panel(day) {
    const s=state();
    if (DB.futureFood && !s) return '<p role="alert">'+issue+'</p>';
    if (!s) return '';
    const rows=Object.values(s.pending), here=rows.filter(r=>r.day===day);
    const review=Object.keys(s.review).map(actual).filter(r=>r && held(r));
    const days=[...new Set([...rows,...review].map(r=>r.day))].sort();
    const canUndo=enabled() && s.undo && (s.undo.kind==='edit' || s.undo.sent.every(r=>sameRow(actual(r.id),r)));
    if (!days.length && !canUndo) return '';
    const active=enabled(), due=day<=todayStr();
    let h='<section class="card glass"><h2>'+(active?'Plans on this phone':'Recover saved meals')+'</h2><p class="small">'+
      (active?'Pending meals stay here until you confirm them. Clearing this phone’s storage removes them.':paused)+'</p>';
    if (days.some(d=>d!==day)) h+='<div class="row wrap">'+days.filter(d=>d!==day).map(d=>action('jump',shortDate(d),d)).join('')+'</div>';
    if (here.length && due && active && FitcoFlags.on('plannedMeals')) {
      h+=action('all','Confirm all phone plans for this day');
      for (const [meal,name] of MEALS) {
        const n=here.filter(r=>r.meal===meal).length;
        if(n>1 && n<here.length)h+=action('meal','Confirm '+name+' ('+n+')',meal);
      }
    }
    for (const r of here) h+='<div class="mt"><b>'+esc(MEAL_NAME[r.meal]+' · '+r.name)+'</b><div class="row wrap">'+
      (active ? (due?action('confirm','Confirm',r.id):'')+action('edit','Edit',r.id)+action('swap','Swap',r.id)+action('delete','Delete',r.id) : action('restore','Restore to Food log',r.id))+'</div></div>';
    for(const r of review.filter(r=>r.day===day)) h+='<p>Existing Sheet row · '+esc(r.name+' · '+amountText(r))+
      ' · excluded until reviewed on this phone.</p>'+(active && due?action('review','Review existing entry',r.id):'');
    if (canUndo && active) h+='<div class="mt">'+action('undo',s.undo.kind==='confirm'?'Undo phone confirmation':'Undo last phone plan change')+'</div>';
    return h+'</section>';
  }
  document.addEventListener('click',async ev=>{
    const el=ev.target.closest('[data-future]');
    if(!el)return;
    const {future:cmd,planId:id}=el.dataset, day=UI.day;
    if(cmd==='jump')return setDay(id);
    const key=scope(), r=get(id), s=state();
    function apply(fn,done) {
      run('Updating plan…',()=>{
        requireState(key && key===scope() && day===UI.day);
        return fn();
      },done,{verifyWrites:true});
    }
    if (!s) return;
    if (!enabled()) {
      if(cmd==='recoveryUndo' && s.undo) {
        const u=s.undo;
        if(await confirmBox('Undo saved meal change?','Only the last saved meal change will be undone. Check Sync first if an upload is waiting.','Undo')) apply(()=>undo(u,true));
      }
      if(cmd==='restore' && r && r.day===day && await confirmBox('Restore saved meal?',r.name+' · '+amountText(r)+' on '+longDate(day)+'. This will count as a normal logged food on that date.','Restore'))
        apply(()=>confirm([r],true));
      return;
    }
    if (cmd==='undo') {
      const u=s.undo;
      if(!u)return;
      const names=u.kind==='confirm'?u.sent:Object.keys(u.before).map(k=>get(k)||u.before[k]).filter(Boolean);
      if(await confirmBox('Undo this change?',names.map(x=>shortDate(x.day)+' · '+x.name).join(', '),'Undo'))
        apply(()=>undo(u));
    } else if(cmd==='review') {
      const old=actual(id);
      if(old && old.day===day && await confirmBox('Did you eat this?',old.name+' · '+amountText(old)+' on '+longDate(day)+'. This only changes the count on this phone.','Count as eaten'))
        apply(()=>accept(old));
    } else if(cmd==='all' || cmd==='meal') {
      const rows=list().filter(x=>x.day===day && (cmd==='all' || x.meal===id));
      if(rows.length && FitcoFlags.on('plannedMeals'))apply(()=>confirm(rows));
    } else if(r && r.day===day) {
      if(cmd==='confirm')apply(()=>confirm([r]));
      if(cmd==='edit')openAmount(r,{entry:r,day,meal:r.meal});
      if(cmd==='delete' && await confirmBox('Remove from plan?',r.name,'Delete',true))apply(()=>remove(r));
      if(cmd==='swap'){
        const foods=Object.values(T('Foods')).filter(f=>f.name).sort((a,b)=>a.name.localeCompare(b.name));
        if(!foods.length)return toast('Add a food to your library first.','ok');
        const w=openSheet('Swap planned food','<p>Keep '+esc(String(r.grams))+' g. Edit the amount after swapping.</p><select class="in" aria-label="Replacement food">'+
          foods.map((f,i)=>'<option value="'+i+'">'+esc(f.name)+'</option>').join('')+'</select><button class="btn big mt" id="planSwap">Swap</button>');
        $('#planSwap',w).onclick=()=>apply(()=>swap(r,foods[$('select',w).value]),closeAllSheets);
      }
    }
  });
  function copyGuard(day,meal) {
    const snapshot=()=>JSON.stringify([scope(),todayStr(),entriesFor(day,meal),entriesFor(addDays(todayStr(),1),meal)]);
    const before=snapshot();
    return ()=>requireState(before===snapshot(),'The meal or date changed. Review the copy again.');
  }
  return {pending,copyGuard,send,enabled,scope,state,list,get,stage,remove,swap,confirm,undo,observe,held,protect,accept,panel,recoveryTools};
})();
