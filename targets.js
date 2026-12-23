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
    const min = limits.min || 1200, warn = limits.warn || 1500, kcal = num(raw.kcal), protein = num(raw.protein), fat = num(raw.fat);
    if (!(kcal > 0) || !(protein > 0) || !(fat > 0)) return {error:'Enter calories, protein and fat.'};
    if (kcal < min) return {error:`The lowest target you can save is ${min.toLocaleString('en-US')} calories a day. If you think you need less, talk with a doctor or dietitian.`};
    if (kcal > 8000 || protein > 400 || fat > 300) return {error:'Check the numbers. One of them looks too high.'};
    if (4*protein+9*fat > kcal) return {error:'Protein and fat already add up to more than your calories. Raise calories, or lower one of them.'};
    const carbs = Math.round((kcal-4*protein-9*fat)/4);
    return {error:'', low:kcal < warn, kcal:sum(protein,carbs,fat), protein, fat, carbs};
  }
  return {ACTIVITY, check, suggest, review, sum};
})();
