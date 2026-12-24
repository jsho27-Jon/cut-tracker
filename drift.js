/* Smart Drift (switch: smartDrift): one look a day at whether something is off. The rules, and nothing else.
   fitco-push has the same function and runs it at the time the person chose. The app runs it on Today when no push could go out.
   tests/drift-cases.json is the same file in both repos and checks that both say the same. */
window.FitDrift=(()=>{
 'use strict';
/* drift:start */
function drift(day,rules){
  const n=x=>Math.round(x).toLocaleString('en-US'),hits=[];
  const food=day.kcal!=null&&day.kcalGoal>0&&day.foods!=null,share=food?day.kcal/day.kcalGoal:0,gap=Math.round((day.proteinGoal||0)-(day.protein||0));
  if(rules.log&&food&&(day.foods===0||share<.25))hits.push({rule:'log',go:'food',title:day.foods===0?'Nothing logged today':'Only '+n(day.kcal)+' calories logged',body:(day.foods===0?'':'Your target is '+n(day.kcalGoal)+'. ')+'Log what you remember. Rough amounts are fine.',short:'food is not logged'});
  if(rules.kcal&&food&&/^(cut|minicut)$/.test(day.phase)&&!day.maint&&day.foods>0&&day.kcal>=day.kcalGoal&&!day.supper)hits.push({rule:'kcal',go:'food',title:'Today’s calories are used',body:n(day.kcal)+' of '+n(day.kcalGoal)+', and supper is not logged. Chicken or fish with vegetables is about 300.',short:'today’s calories are used'});
  if(rules.protein&&food&&day.proteinGoal>0&&day.protein!=null&&share>=.6&&gap>=35)hits.push({rule:'protein',go:'food',title:'Protein is '+gap+' g short',body:n(day.protein)+' of '+n(day.proteinGoal)+' g so far. '+(gap>60?'5 oz of cooked chicken and a scoop of whey is about 70 g.':'5 oz of cooked chicken is about 45 g.'),short:'protein is '+gap+' g short'});
  if(rules.session&&day.train&&day.session==='none')hits.push({rule:'session',go:'workout',title:'Today’s workout is still open',body:'Train now, or tap Skip on Today. It stays next in line.',short:'today’s workout is still open'});
  if(!hits.length)return null;
  const [first,...more]=hits;
  return {rule:first.rule,go:first.go,title:first.title,body:first.body+(more.length?' Also, '+more.map(h=>h.short).join(' and ')+'.':''),rules:hits.map(h=>h.rule)};
}
/* drift:end */
 const RULES=[['log','Almost nothing logged'],['kcal','Calories used before supper (cut only)'],['protein','Protein far short'],['session','Workout still open']];
 return {drift,RULES};
})();
