/* Suggested starting targets for a new person. Pure math: nothing here is saved or sent.
   Daily burn uses the Mifflin-St Jeor equation (1990) times an activity level. It is an estimate, not medical advice.
   Have a dietitian confirm the numbers below before inviting clients. */
window.FitTargets = (() => {
  const ACTIVITY = {
    low:['Mostly sitting','Desk job and little exercise',1.2],
    light:['Lightly active','On your feet part of the day, or 1 to 3 workouts a week',1.375],
    active:['Active','3 to 5 workouts a week',1.55],
    very:['Very active','Hard training most days, or a physical job',1.725]
  };
  const SEX = {f:-161, m:5, x:-78};                              // x: the middle of the two, for anyone who prefers not to say
  const HEALTHY = 18.5, five = n => Math.round(n/5)*5;
  const lbsAt = (bmi,inches) => bmi*inches*inches/703;
  const num = v => {const n = Number(String(v ?? '').replace(',','.'));return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null};
  const sum = (p,c,f) => Math.round(4*p+4*c+9*f);
  // Strict only at target entry boundaries. Old records are not rewritten.
  const targetKeys=['kcal','kcalHigh','proteinMin','proteinMax','carbs','fat'];
  const targetLabels={kcal:'Calories',kcalHigh:'Calories high',proteinMin:'Protein floor',proteinMax:'Protein top',carbs:'Carbs',fat:'Fat',fiber:'Fiber'};
  function targetNumber(v){
    if(v==null||String(v).trim()==='')return null;
    if(typeof v!=='string'&&typeof v!=='number')return NaN;
    const raw=String(v).trim();
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw))return NaN;
    const n=Number(raw.replace(/,/g,''));return Number.isFinite(n)?n:NaN;
  }
  function validateTargets(raw,limits={}){
    const min=limits.min||1200, values={},errors={};
    const bounds={kcal:8000,kcalHigh:8000,proteinMin:400,proteinMax:400,carbs:2000,fat:300,fiber:150};
    for(const k of Object.keys(bounds)){
      if(!Object.hasOwn(raw,k))continue;
      const n=targetNumber(raw[k]);values[k]=n;
      if(Number.isNaN(n))errors[k]=targetLabels[k]+': enter a valid non-negative number.';
      else if(n!=null&&n>bounds[k])errors[k]=targetLabels[k]+': must be no more than '+bounds[k]+'.';
      else if((k==='kcal'||k==='kcalHigh')&&n!=null&&n<min)errors[k]='The lowest target you can save is '+min.toLocaleString('en-US')+' kcal a day. If you think you need less, talk with a doctor or dietitian.';
    }
    for(const [lo,hi] of [['kcal','kcalHigh'],['proteinMin','proteinMax']]){
      if(values[lo]!=null&&values[hi]!=null&&values[hi]<values[lo])errors[hi]=targetLabels[hi]+' cannot be lower than '+targetLabels[lo].toLowerCase()+'.';
    }
    return {values,errors};
  }
  function carbsForCalories(kcal,protein,fat,min=1200){
    let carbs=Math.max(0,Math.round((kcal-4*protein-9*fat)/4));
    if(kcal>=min&&sum(protein,carbs,fat)<min)carbs=Math.max(carbs,Math.ceil((min-4*protein-9*fat)/4));
    return carbs;
  }

  function read(o) {
    const feet = num(o.feet), inches = num(o.inches) ?? 0;
    return {goal:o.goal, sex:o.sex, activity:o.activity, age:num(o.age), height:feet == null ? null : feet*12+inches, extra:inches, weight:num(o.weight), target:num(o.target)};
  }
  /* Returns what to fix, or ''. body: also needs age, height, sex and activity. */
  function check(raw,body = true) {
    const o = read(raw);
    if (!['cut','maintenance','bulk'].includes(o.goal)) return 'Choose a goal.';
    if (!(o.weight >= 70 && o.weight <= 500)) return 'Enter your current weight in pounds.';
    if (o.goal !== 'maintenance') {
      if (!(o.target >= 70 && o.target <= 500)) return 'Enter your goal weight in pounds.';
      if (o.goal === 'cut' && o.target >= o.weight) return 'To lose fat, your goal weight must be below your current weight.';
      if (o.goal === 'bulk' && o.target <= o.weight) return 'To gain, your goal weight must be above your current weight.';
    }
    if (!body) return '';
    if (o.age == null || !Number.isInteger(o.age) || o.age > 110) return 'Enter your age in years.';
    if (o.age < 18) return 'The Fit Company is for adults 18 and older.';
    if (!(o.extra >= 0 && o.extra < 12) || !(o.height >= 48 && o.height <= 90)) return 'Enter your height in feet and inches.';
    if (!Object.hasOwn(SEX,o.sex)) return 'Choose an answer for sex. It changes the estimate.';
    if (!Object.hasOwn(ACTIVITY,o.activity)) return 'Choose how active you are.';
    const lowest = Math.ceil(lbsAt(HEALTHY,o.height));
    if (o.goal === 'cut' && o.weight <= lowest) return 'Your weight is already at or below the healthy range for your height. Choose Maintain or Gain muscle. If you want to lose weight, talk with a doctor first.';
    if (o.goal === 'cut' && o.target < lowest) return `That goal is below the healthy range for your height. Choose ${lowest} lb or more.`;
    return '';
  }
  function suggest(raw,limits = {}) {
    const o = read(raw), warn = limits.warn || 1500, notes = [];
    const burn = Math.round((10*o.weight/2.2046+6.25*o.height*2.54-5*o.age+SEX[o.sex])*ACTIVITY[o.activity][2]/10)*10;
    let kcal = o.goal === 'cut' ? burn-Math.min(500,burn*.2) : o.goal === 'bulk' ? burn+Math.min(300,burn*.1) : burn;
    if (kcal < warn) {
      kcal = warn;
      notes.push(o.goal === 'cut' && burn <= warn+50
        ? `That is about the same as these targets, or less, so they may not lead to weight loss. The app never suggests less than ${warn.toLocaleString('en-US')} calories a day. A doctor or dietitian can help you plan a lower target safely.`
        : `The app never suggests less than ${warn.toLocaleString('en-US')} calories a day.`);
    }
    // Protein and fat follow the goal weight in a cut, and never more than a weight in the overweight range for this height.
    const base = Math.min(o.goal === 'cut' ? o.target : o.weight,lbsAt(27,o.height));
    const protein = Math.max(60,Math.min(220,five(.8*base)));
    const fat = five(Math.max(.25*base,kcal*.28/9));
    let carbs = Math.max(50,five((kcal-4*protein-9*fat)/4));
    while (sum(protein,carbs,fat) < warn) carbs += 5;
    return {kcal:sum(protein,carbs,fat), protein, carbs, fat, burn, notes};
  }
  /* What is wrong with numbers someone typed. '' means fine. low: allowed, but ask first. */
  function review(raw,limits = {}) {
    const min = limits.min || 1200, warn = limits.warn || 1500, kcal = targetNumber(raw.kcal), protein = targetNumber(raw.protein), fat = targetNumber(raw.fat);
    if (!(kcal > 0) || !(protein > 0) || !(fat > 0)) return {error:'Enter calories, protein and fat.'};
    if (kcal < min) return {error:`The lowest target you can save is ${min.toLocaleString('en-US')} calories a day. If you think you need less, talk with a doctor or dietitian.`};
    if (kcal > 8000 || protein > 400 || fat > 300) return {error:'Check the numbers. One of them looks too high.'};
    if (4*protein+9*fat > kcal) return {error:'Protein and fat already add up to more than your calories. Raise calories, or lower one of them.'};
    const carbs = carbsForCalories(kcal,protein,fat,min), total=sum(protein,carbs,fat);
    if(total>8000)return {error:'Check the numbers. One of them looks too high.'};
    return {error:'', low:Math.round(total/5)*5 < warn, kcal:total, protein, fat, carbs};
  }
  return {ACTIVITY, check, suggest, review, sum, targetKeys, targetNumber, validateTargets, carbsForCalories};
})();
