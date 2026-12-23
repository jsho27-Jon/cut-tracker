// All edits stay in this closure until the program is explicitly created.
window.ProgramPreview=(()=>{
  function open(tpl,name,labels,{$,clone,esc,TEMPLATES,is531,isTop,isWave,approve,renderAdminProgs}){
    const host=$('#plan-review'),base=TEMPLATES[tpl];
    const days=base?clone(base.days):labels.map((name,i)=>({name,key:'d'+(i+1),label:name.slice(0,6),ex:[],mins:60}));
    const title=name||base?.name||'New program';
    const selected=window.FITCO_EMBED&&FitcoFlags.on('trainingDay')?parent.FitcoShell.schedule():null;
    const count=selected?.length,weekScale=count/days.length;
    const weeks=base?.weeks||5,deload=base?.deload||5;
    const minutes=d=>d.ex.length?8+d.ex.reduce((sum,e)=>sum+e.sets*(e.lo<=8?3:2)+(e.drops||0),0):0;
    const progress=e=>is531(e)?'5/3/1':isWave(e)?'Rep waves':isTop(e)?'Top set':'Double progression';
    const volume=()=>{
      const map=new Map();
      for(const d of days)for(const e of d.ex){
        const m=e.m[0];map.set(m,(map.get(m)||0)+e.sets);
      }
      return [...map].sort((a,b)=>b[1]-a[1]);
    };
    const defaults=clone(days);
    const force=e=>{if(is531(e))e.sets=3};
    days.forEach(d=>d.ex.forEach(force));
    host.hidden=false;
    host.innerHTML='<h3 tabindex="-1"></h3><p class="mute"></p><div class="plan-days"></div><div class="plan-totals" aria-live="polite"></div><div class="acts"><button type="button" id="plan-cancel" class="btn">Discard preview</button></div>';
    host.querySelector('h3').textContent=title+' · Preview';
    const schedule=count?selected.map(i=>['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][i]).join(', '):'No weekdays selected';
    host.querySelector('p').textContent=schedule+' · '+days.length+' sessions in rotation · '+weeks+' weeks · Easy week '+deload+'. '+(base?'Review working sets and substitutions. The estimate includes 8 minutes of setup.':'Create empty days, then add exercises in workout settings.');
    const box=host.querySelector('.plan-days');
    function draw(){
      box.innerHTML=days.map((d,i)=>'<details><summary>'+esc(d.name)+' <span></span></summary>'+
        (d.ex.length?'<label class="fld">Time available (minutes)<input type="number" min="10" max="240" step="1" value="'+d.mins+'" data-cap="'+i+'"></label><button type="button" class="btn" data-fit="'+i+'">Fit sets to time</button><button type="button" class="btn" data-reset="'+i+'">Reset sets</button><p class="mute" role="status"></p>':'')+
        d.ex.map((e,j)=>{
          const choices=[defaults[i].ex[j].name,...defaults[i].ex[j].alts];
          return '<div class="plan-row"><label class="fld">Exercise '+(j+1)+'<select data-move="'+i+'-'+j+'">'+choices.map(n=>'<option'+(n===e.name?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select></label>'+
            '<label class="fld">Sets<input type="number" min="1" max="10" data-sets="'+i+'-'+j+'" value="'+e.sets+'" '+(is531(e)?'disabled':'')+'></label>'+
            '<small>'+esc(e.m[0])+' · '+progress(e)+(is531(e)?' · 3 main sets':' · '+e.lo+'–'+e.hi+' reps · +'+e.inc)+(e.drops?' · '+e.drops+' drops':'')+'</small></div>';
        }).join('')+'</details>').join('');
      refresh();
    }
    function refresh(){
      const invalid=[...box.querySelectorAll('input')].some(el=>!el.value||!el.validity.valid);
      const save=host.querySelector('#plan-save');if(save)save.disabled=invalid;
      const stats=host.querySelector('.plan-totals');
      if(invalid){stats.textContent='Use 1–10 sets and 10–240 minutes in whole numbers.';return}
      const suggestions=[];
      days.forEach((d,i)=>{
        const n=minutes(d),over=n-d.mins;
        box.children[i].querySelector('span').textContent=n?' · ~'+n+' min'+(over>0?' · '+over+' over':''):' · Empty';
        if(over>0){
          const candidate=d.ex.slice().reverse().find(e=>e.sets>2&&!is531(e));
          suggestions.push(d.name+' exceeds the time budget by '+over+' min.'+(candidate?' Review '+candidate.name+' first. One fewer set saves about '+(candidate.lo<=8?3:2)+' min.':''));
        }
      });
      const rows=volume(),max=Math.max(1,...rows.map(r=>r[1]));
      const names=days.flatMap(d=>d.ex.map(e=>e.name));
      const repeated=[...new Set(names.filter((n,i)=>names.indexOf(n)!==i))];
      if(repeated.length)suggestions.push('Repeated in this rotation · '+repeated.join(', ')+'. Review the alternatives in each session.');
      stats.innerHTML=(rows.length?'<b>Direct sets · '+(count?'weekly average':'per rotation')+'</b>'+
        rows.map(([m,n])=>'<div class="plan-bar"><span>'+esc(m)+'</span><meter min="0" max="'+max+'" value="'+n+'"></meter><b>'+(count?+(n*weekScale).toFixed(1):n)+'</b></div>').join('')+
        '<small>Primary muscle only. Drop sets excluded. '+(count?'Assumes '+count+' sessions each week.':'Set weekdays to estimate weekly volume.')+'</small>':'')+
        suggestions.map(s=>'<p>'+esc(s)+'</p>').join('')+'<p>Current program, notes and history stay in place.</p>';
    }
    box.onclick=ev=>{
      const b=ev.target.closest('[data-fit],[data-reset]');if(!b)return;
      const i=+(b.dataset.fit??b.dataset.reset),d=days[i],el=box.children[i];
      if([...box.querySelectorAll('input')].some(x=>!x.value||!x.validity.valid))return;
      const before=d.ex.reduce((n,e)=>n+e.sets,0);
      if(b.dataset.fit!=null){
        // Reduce later accessories first. Keep every exercise and preserve 5/3/1.
        while(minutes(d)>d.mins){
          const e=d.ex.slice().reverse().find(e=>!is531(e)&&e.sets>2);
          if(!e)break;
          e.sets--;
        }
      }else d.ex.forEach((e,j)=>{e.sets=is531(e)?3:defaults[i].ex[j].sets});
      d.ex.forEach((e,j)=>el.querySelector('[data-sets="'+i+'-'+j+'"]').value=e.sets);
      const n=before-d.ex.reduce((n,e)=>n+e.sets,0);
      el.querySelector('[role=status]').textContent=(b.dataset.fit!=null?n+' sets removed in preview.':'Template sets restored.')+(minutes(d)>d.mins?' Time budget still exceeded.':'');
      refresh();
    };
    box.oninput=ev=>{
      const el=ev.target;
      if(el.dataset.cap!=null)days[+el.dataset.cap].mins=+el.value;
      else{
        const [i,j]=(el.dataset.move||el.dataset.sets).split('-').map(Number),e=days[i].ex[j],orig=defaults[i].ex[j];
        if(el.dataset.move){
          e.name=el.value;e.alts=[orig.name,...orig.alts].filter(n=>n!==e.name);
          if(orig.bw&&e.name===orig.name)e.bw=1;else if(orig.bw)delete e.bw;
        }else e.sets=+el.value;
      }
      refresh();
    };
    function close(){
      host.hidden=true;host.replaceChildren();renderAdminProgs();
      for(const k of ['tpl','name','days'])$('#pg-'+k).disabled=false;
    }
    $('#plan-cancel').onclick=()=>{close();$('#pg-preview').focus()};
    $('#pg-create').hidden=true;$('#pg-preview').hidden=true;
    const action=host.querySelector('.acts');
    if(FitcoFlags.on('approveProgram')){
      action.insertAdjacentHTML('afterbegin','<button class="btn pri" type="button" id="plan-save">Create reviewed program</button>');
      $('#plan-save').onclick=async()=>{
        const btn=$('#plan-save');if(btn.disabled)return;
        if(!await FitcoExtras.ask('Create this program?',title+' is added as a separate program. Your current workout stays the same.','Create it')||btn.disabled||!btn.isConnected)return;
        btn.disabled=true;
        try{approve(days);close();$('#pg-msg').scrollIntoView({block:'center'})}
        catch(e){$('#pg-msg').textContent=e.message||'Save failed. Reopen the app.';btn.disabled=false}
      };
    }else action.insertAdjacentHTML('beforebegin','<p>Preview only. Discard to return to the template. The original template does not include preview edits.</p>');
    for(const k of ['tpl','name','days'])$('#pg-'+k).disabled=true;
    draw();host.querySelector('h3').focus();
  }
  return {open};
})();
