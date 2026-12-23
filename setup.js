/* One short setup for a new person: about you, your goal, your targets, your training. Flag: easySetup.
   It asks only what the person's modules need, then uses the same enrollment code as the older forms.
   Age, height and sex stay in this page's memory. They are used for the estimate and never saved. */
window.FitSetup = (() => {
  const esc = x => String(x ?? '').replace(/[&<>"]/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'], WEEK = [1,2,3,4,5,6,0], USUAL = {3:[1,3,5],4:[1,2,4,5],5:[1,2,3,5,6],6:[1,2,3,4,5,6]};
  const ABOUT = {ul:'Upper body and lower body, twice each. A good first plan.',fb4:'Your whole body each day, with a different focus.',ppl:'Push, pull, legs, repeated. The plan simply moves on, so any number of days works.',
    pp:'Two push days and two pull days, with legs included.',pb:'Heavy days and higher-rep days.',w531:'Slow, steady strength on four main lifts.',climb4:'Starts with few sets and adds more each week.',ps5:'Heavy lifting and size work, five days a week.'};
  const GOALS = [['cut','Lose fat'],['maintenance','Maintain'],['bulk','Gain muscle']], SEXES = [['f','Female'],['m','Male'],['x','Prefer not to say']];
  let running = false;

  const field = (id,label,value,extra = '',hint = '') => `<label class="su-field" for="su-${id}"><span>${label}</span><input id="su-${id}" name="${id}" value="${esc(value)}" ${extra}${hint ? ` aria-describedby="su-${id}-hint"` : ''}>${hint ? `<small id="su-${id}-hint">${hint}</small>` : ''}</label>`;
  const pick = (name,legend,list,value) => `<fieldset class="su-pick"><legend>${legend}</legend>${list.map(([k,title,detail]) =>
    `<label><input type="radio" name="${name}" value="${esc(k)}"${value === k ? ' checked' : ''}><span><b>${esc(title)}</b>${detail ? `<small>${esc(detail)}</small>` : ''}</span></label>`).join('')}</fieldset>`;
  const number = 'inputmode="numeric" autocomplete="off" maxlength="6"', decimal = 'inputmode="decimal" autocomplete="off" maxlength="6"';

  /* ctx: name, modules {nutrition,weight,photos,workouts,days}, coach (values from the invite), limits, programs,
     consent {html,read}, finish(answers,say), done(), later(), existing(),
     resume (the choices of a setup that stopped), left() (each part and whether Google has it), canChange(), forget(), connected(), here(), why(error) */
  function open(host,ctx) {
    const m = ctx.modules, coach = ctx.coach || {}, given = {kcal:+coach.kcal, protein:+coach.protein, fat:+coach.fat};
    const fromCoach = m.nutrition && given.kcal > 0 && given.protein > 0 && given.fat > 0;
    const a = {name:ctx.name || '', goal:['cut','maintenance','bulk'].includes(coach.phase) ? coach.phase : 'cut', sex:'', age:'', feet:'', inches:'', weight:'', target:'', activity:'', kcal:'', protein:'', fat:'',
      program:ctx.programs.some(p => p.key === coach.program) ? coach.program : ctx.programs[0]?.key || '', days:String(coach.training_days || '').split(',').map(x => x.trim()).filter(x => /^[0-6]$/.test(x)).map(Number)};
    let settled = ctx.resume || null, at = 0, plan = null, changed = false, daysTouched = a.days.length > 0;
    const steps = ['you',(m.nutrition || m.weight) && 'goal',m.nutrition && 'targets',m.workouts && 'training'].filter(Boolean);
    const body = () => m.nutrition && !fromCoach;
    const usual = () => {const n = Math.min(6,Math.max(3,ctx.programs.find(p => p.key === a.program)?.days || 4));return USUAL[n]};

    const view = {
      you:() => `<h1 tabindex="-1">Welcome</h1><p>This takes about three minutes. Your data goes in a private Google Sheet in your own Google account.</p>
        ${field('name','First name',a.name,'maxlength="30" autocomplete="given-name"')}${ctx.consent.html}`,
      goal:() => `<h1 tabindex="-1">Your goal</h1>${pick('goal','What do you want to do?',GOALS,a.goal)}
        <div class="su-two">${field('weight','Current weight (lb)',a.weight,decimal)}<div data-target${a.goal === 'maintenance' ? ' hidden' : ''}>${field('target','Goal weight (lb)',a.target,decimal)}</div></div>
        ${body() ? `<h2>For your calorie estimate</h2><p class="su-note">Used once for the estimate. We don’t save your age, height or sex.</p>
        <div class="su-three">${field('age','Age',a.age,number)}${field('feet','Height (ft)',a.feet,number)}${field('inches','Height (in)',a.inches,decimal)}</div>
        ${pick('sex','Sex',SEXES,a.sex)}${pick('activity','How active are you?',Object.entries(FitTargets.ACTIVITY).map(([k,x]) => [k,x[0],x[1]]),a.activity)}` : ''}`,
      targets:() => {
        const t = FitTargets.review(a,ctx.limits);
        return `<h1 tabindex="-1">Your daily targets</h1><p>${fromCoach ? 'Your coach set these for you.' : `We estimate you burn about <b>${plan.burn.toLocaleString()}</b> calories a day.${a.goal === 'cut' && plan.kcal < plan.burn-50 ? ' These targets put you under that.' : a.goal === 'bulk' ? ' These targets put you a little over that.' : ''}`}</p>
        <div class="su-targets" aria-live="polite"><div class="big"><b data-out="kcal">${t.kcal ? t.kcal.toLocaleString() : '–'}</b><span>calories</span></div>
          ${[['protein','Protein'],['carbs','Carbs'],['fat','Fat']].map(([k,l]) => `<div><b data-out="${k}">${t[k] ?? '–'}</b><span>${l} (g)</span></div>`).join('')}</div>
        ${(plan?.notes || []).map(n => `<p class="su-note">${esc(n)}</p>`).join('')}
        <details${changed ? ' open' : ''}><summary>Change the numbers</summary><div class="su-three">${field('kcal','Calories',a.kcal,number)}${field('protein','Protein (g)',a.protein,number)}${field('fat','Fat (g)',a.fat,number)}</div><p class="su-note">Carbs fill in the rest.</p></details>
        <p class="su-note">This is an estimate, not medical advice. If you are pregnant or breastfeeding, have a medical condition, or have had an eating disorder, talk with a doctor or dietitian before you follow it.</p>`;
      },
      training:() => {
        const top = ctx.programs.slice(0,3), more = ctx.programs.slice(3), rows = l => l.map(p => [p.key,p.label,ABOUT[p.key] || '']);
        return `<h1 tabindex="-1">Your training</h1>${pick('program','Choose a program. You can change it later.',rows(top),a.program)}
        ${more.length ? `<details${more.some(p => p.key === a.program) ? ' open' : ''}><summary>More programs</summary>${pick('program','More programs',rows(more),a.program)}</details>` : ''}
        ${m.days ? `<fieldset class="su-days"><legend>Which days do you usually train?</legend>${WEEK.map(d => `<label><input type="checkbox" name="day" value="${d}"${(daysTouched ? a.days : usual()).includes(d) ? ' checked' : ''}><span>${DAYS[d]}</span></label>`).join('')}</fieldset>` : ''}`;
      }
    };
    const keep = form => {
      const d = new FormData(form);
      for (const k of ['name','goal','weight','target','age','feet','inches','sex','activity','kcal','protein','fat','program']) if (d.has(k)) a[k] = String(d.get(k)).trim();
      if (form.querySelector('.su-days')) a.days = d.getAll('day').map(Number);
    };
    const problem = step => {
      if (step === 'you') return !a.name ? 'Enter your first name.' : ctx.consent.read(host);
      if (step === 'goal') return FitTargets.check(a,body());
      if (step === 'targets') return FitTargets.review(a,ctx.limits).error;
      return !a.program ? 'Choose a program.' : m.days && !a.days.length ? 'Choose at least one training day.' : '';
    };
    function draw(message = '',focus = true) {
      const step = steps[at], last = at === steps.length-1;
      host.innerHTML = `<form class="su" novalidate><div class="su-top"><span>Step ${at+1} of ${steps.length}</span><progress max="${steps.length}" value="${at+1}" aria-label="Setup progress"></progress></div>
        ${view[step]()}<p class="su-error" role="alert">${esc(message)}</p>
        <div class="su-go">${at ? '<button type="button" data-back>Back</button>' : ''}<button class="primary" type="submit">${last ? 'Finish setup' : 'Next'}</button></div>
        ${at ? '' : '<p class="su-links"><button type="button" data-existing>I already have a Sheet from this app</button><button type="button" data-later>Not now</button></p>'}</form>`;
      const form = host.querySelector('form');
      form.oninput = e => {
        keep(form);
        if (e.target.name === 'goal') form.querySelector('[data-target]').hidden = a.goal === 'maintenance';
        if (e.target.name === 'day') daysTouched = true;
        if (e.target.name === 'program' && m.days && !daysTouched) {form.querySelectorAll('[name=day]').forEach(x => x.checked = usual().includes(+x.value));a.days = usual().slice()}
        if (['kcal','protein','fat'].includes(e.target.name)) {changed = true;const t = FitTargets.review(a,ctx.limits);for (const k of ['kcal','protein','carbs','fat']) form.querySelector(`[data-out=${k}]`).textContent = t.error ? '–' : t[k].toLocaleString()}
        form.querySelector('.su-error').textContent = '';
      };
      form.onclick = e => {
        const b = e.target.closest('button');if (!b) return;
        if ('back' in b.dataset) {keep(form);at--;draw()}
        if ('later' in b.dataset) ctx.later();
        if ('existing' in b.dataset) ctx.existing();
      };
      form.onsubmit = async e => {
        e.preventDefault();if (running) return;keep(form);
        const wrong = problem(step);if (wrong) {const p = form.querySelector('.su-error');p.textContent = wrong;p.scrollIntoView({block:'center'});return}
        if (step === 'goal' && m.nutrition) {
          const next = fromCoach ? {...given,burn:0,notes:[]} : FitTargets.suggest(a,ctx.limits);
          if (!plan || JSON.stringify(next) !== JSON.stringify(plan)) {plan = next;changed = false;Object.assign(a,{kcal:String(next.kcal),protein:String(next.protein),fat:String(next.fat)})}
        }
        if (step === 'targets' && FitTargets.review(a,ctx.limits).low && (!await FitcoExtras.ask('That is a low target',`${Number(a.kcal).toLocaleString()} calories a day is low for most adults. Check with a doctor or dietitian before eating this little.`,'Use this target') || running || !form.isConnected)) return;
        if (!last) {at++;draw();return}
        finish();
      };
      if (focus) {host.scrollTop = 0;host.querySelector('h1').focus({preventScroll:true})}
    }
    const answers = () => {
      const t = m.nutrition ? FitTargets.review(a,ctx.limits) : {}, lb = x => Number(String(x).replace(',','.')) || null;
      return {name:a.name,phase:a.goal,weight:lb(a.weight),goal:lb(a.goal === 'maintenance' ? a.weight : a.target),kcal:t.kcal ?? null,protein:t.protein ?? null,fat:t.fat ?? null,program:a.program,days:m.days ? a.days : null};
    };
    /* Once the Sheet exists the choices are settled. A setup that stops after that shows what is left, not the form. */
    function paused(why = '') {
      host.innerHTML = `<div class="su"><h1 tabindex="-1">Setup isn’t finished yet</h1><p role="alert">${esc(why)} Your answers are safe on this phone.</p>
        <ul class="su-list su-left">${ctx.left().map(x => `<li${x.done ? ' class="done"' : ''}>${esc(x.label)}<small>${x.done ? 'Saved' : 'Not saved yet'}</small></li>`).join('')}</ul>
        <p>Check your signal, then tap Try again. It continues where it stopped.</p>
        <div class="su-go"><button class="primary" type="button" data-again>Try again</button></div>
        <p class="su-links"><button type="button" data-later>Finish later</button>${ctx.canChange() ? '<button type="button" data-restart>Start over</button>' : ''}</p></div>`;
      host.querySelector('.su').onclick = e => {
        const b = e.target.closest('button');if (!b || running) return;
        if ('again' in b.dataset) finish();
        if ('later' in b.dataset) ctx.later();
        if ('restart' in b.dataset) {ctx.forget();settled = null;at = 0;draw()}
      };
      host.scrollTop = 0;host.querySelector('h1').focus({preventScroll:true});
    }
    async function finish() {
      running = true;const o = settled || answers();
      host.innerHTML = '<div class="su" aria-live="polite"><h1 tabindex="-1">Setting things up</h1><ul class="su-list"></ul><p>Keep the app open. This usually takes under a minute.</p></div>';
      host.querySelector('h1').focus({preventScroll:true});
      const list = host.querySelector('.su-list'), say = t => {list.querySelector('li:last-child')?.classList.add('done');if (t) list.insertAdjacentHTML('beforeend',`<li>${esc(t)}</li>`)};
      try {
        const result = await ctx.finish(o,say);
        say('');running = false;if (ctx.here()) ctx.done(o,result);
      } catch (e) {
        running = false;if (!ctx.here()) return;
        if (settled || !ctx.canChange()) {settled = o;paused(ctx.why(e));return}
        draw('Setup did not finish: '+ctx.why(e)+' Nothing is lost. Tap Finish setup to try again.',false);
        host.querySelector('.su-error').scrollIntoView({block:'center'});
      }
    }
    if (!settled) draw();
    else if (ctx.connected() && ctx.left().every(x => x.done)) finish();
    else paused();
  }
  return {open, busy:() => running};
})();
