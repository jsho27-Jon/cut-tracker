/* Ask the Coach: the facts it looks things up in (switch: coachQuestions). No code that decides anything, so a coach can check and edit it. */
window.CoachFacts=(()=>{
 'use strict';
 /* Hard sets a week with that muscle as the main mover: [least that usually grows it (MEV)], [most that people usually recover from (MRV)].
    RP Strength's per-muscle guides, for people who have trained 3 to 7 years. Read on 2026-12-24 at rpstrength.com/blogs/articles/…-hypertrophy-training-tips.
    RP shows the numbers for back only in a picture. Those come from a 2026 table at liftvault.com that lists the same guides. */
 const RANGES={
  Chest:[[4,6],[16,24]],Back:[[6,8],[20,26]],'Side delts':[[6,8],[24,30]],'Rear delts':[[0,4],[12,20]],Biceps:[[8,10],[20,26]],Triceps:[[4,6],[16,20]],
  Quads:[[4,6],[14,18]],Hamstrings:[[2,4],[8,14]],Glutes:[[6,8],[24,30]],Calves:[[4,6],[16,24]],Abs:[[0,4],[12,20]]
 };
 /* A second opinion: James Krieger's averages, the same for every muscle, with long rests (2 minutes or more).
    [best weekly range], and the sets in one workout after which more adds little. He counts a set for every muscle that does much of the work,
    so rows count for biceps and presses for triceps. weightology.net, "Set Volume for Muscle Size", read on 2026-12-24. */
 const KRIEGER={week:[12,24],workout:8};
 /* What people type, and the muscles the app tracks. The first name is the one to show. */
 const MUSCLES=[
  ['Upper chest',['Chest'],'upper chest|upper pecs?|clavicular'],['Chest',['Chest'],'chest|pecs?|pectorals?'],
  ['Lats',['Back'],'lats?|latissimus'],['Traps',['Back'],'traps?|trapezius'],['Upper back',['Back'],'upper back|mid back|rhomboids?'],['Lower back',['Back'],'lower back|spinal erectors?|erectors?'],['Back',['Back'],'back'],
  ['Side delts',['Side delts'],'side delts?|lateral delts?|side shoulders?|medial delts?'],['Rear delts',['Rear delts'],'rear delts?|rear shoulders?|posterior delts?'],['Front delts',['Side delts'],'front delts?|anterior delts?|front shoulders?'],
  ['Shoulders',['Side delts','Rear delts'],'shoulders?|delts?|deltoids?'],
  ['Biceps',['Biceps'],'biceps?|bis'],['Triceps',['Triceps'],'triceps?|tris'],['Forearms',['Biceps'],'forearms?|grip'],['Arms',['Biceps','Triceps'],'arms?'],
  ['Quads',['Quads'],'quads?|quadriceps|thighs?'],['Hamstrings',['Hamstrings'],'hamstrings?|hammies|hams'],['Glutes',['Glutes'],'glutes?|butt|gluteus'],['Calves',['Calves'],'calves|calf|calfs'],
  ['Legs',['Quads','Hamstrings','Glutes','Calves'],'legs?|lower body'],['Abs',['Abs'],'abs|core|abdominals?|obliques?|stomach']
 ].map(([name,tracks,words])=>({name,tracks,re:new RegExp('\\b(?:'+words+')\\b')}));
 /* Full gym. [name, why, muscles it also works]. Best starting points first. */
 const EXERCISES={
  'Upper chest':[['Incline DB Press','Deep stretch, and easy to raise in small steps',['Triceps']],['Incline Machine Press','Steady, so you can push close to your limit',['Triceps']],['Incline Barbell Press','The heaviest upper-chest press',['Triceps']],['Incline Smith Press','Barbell weight without the balance',['Triceps']],['Low-to-High Cable Fly','Works the chest without tiring your triceps',[]]],
  Chest:[['Barbell Bench Press','The most weight, and simple to progress',['Triceps']],['Flat DB Press','More stretch than a barbell, kinder to many shoulders',['Triceps']],['Machine Chest Press','Steady, so you can push close to your limit',['Triceps']],['Weighted Dips','Lower chest and triceps together. Lean forward',['Triceps']],['Cable Fly','Works the chest without tiring your triceps',[]],['Pec Deck','The easiest fly to do well',[]]],
  Lats:[['Pull-Up (weighted or assisted)','Heavy, with a full stretch at the bottom',['Biceps']],['Neutral-Grip Pulldown','The same path as a pull-up, at any weight',['Biceps']],['Lat Pulldown','Easy to raise in small steps',['Biceps']],['Straight-Arm Pulldown','Lats without the biceps',[]],['One-Arm DB Row','Pull the elbow to your hip for more lat',['Biceps']]],
  'Upper back':[['Chest-Supported T-Bar Row','Heavy rows with no strain on the lower back',['Biceps','Rear delts']],['Seated Cable Row','Even tension the whole way',['Biceps','Rear delts']],['Machine Row (plate-loaded)','Steady, so you can push close to your limit',['Biceps','Rear delts']],['Seal Row','Strict: no body swing',['Biceps','Rear delts']],['Face Pull','Upper back and rear delts together',['Rear delts']]],
  Traps:[['DB Shrug','Long range and easy on the back',[]],['Cable Shrug','Even tension the whole way',[]],['Barbell Shrug','The most weight',[]],['Face Pull','Middle and lower traps',['Rear delts']],['Romanian Deadlift','Your traps hold the weight the whole time',['Hamstrings','Glutes']]],
  'Lower back':[['Back Extension','Direct and easy to control',['Glutes','Hamstrings']],['Romanian Deadlift','Holds the lower back tight under load',['Hamstrings','Glutes']],['Good Morning','Start very light',['Hamstrings','Glutes']],['Deadlift','The heaviest option, and the most tiring',['Hamstrings','Glutes']]],
  'Side delts':[['Cable Lateral Raise','Tension from the very bottom',[]],['DB Lateral Raise','Simple. Stop when you start to swing',[]],['Machine Lateral Raise','The easiest one to take close to your limit',[]],['Seated DB Shoulder Press','Heavier, with more front delt',['Triceps']],['Upright Cable Row','Wide grip, elbows no higher than your shoulders',['Back']]],
  'Front delts':[['Overhead Press','The heaviest press overhead',['Triceps']],['Seated DB Shoulder Press','Free path for your shoulders',['Triceps']],['Machine Shoulder Press','Steady, so you can push close to your limit',['Triceps']],['Incline DB Press','Often enough by itself: chest pressing already works the front delts',['Chest','Triceps']]],
  'Rear delts':[['Reverse Pec Deck','The easiest one to feel',[]],['Cable Rear Delt Fly','Even tension the whole way',[]],['Face Pull','Rear delts and upper back together',['Back']],['Chest-Supported Rear Delt Raise','No body swing',[]],['Chest-Supported DB Row','Elbows wide for more rear delt',['Back','Biceps']]],
  Biceps:[['Incline DB Curl','A long stretch at the bottom',[]],['EZ-Bar Curl','The most weight, kind to the wrists',[]],['Machine Preacher Curl','Strict: no swinging',[]],['Bayesian Cable Curl','A stretch with even tension',[]],['DB Hammer Curl','Also builds the forearm',[]]],
  Triceps:[['Overhead Cable Triceps Extension','Trains the long head in a stretch',[]],['Rope Pressdown','Easy on the elbows',[]],['EZ-Bar Skull Crusher','Heavy. Lower it behind your head',[]],['Close-Grip Bench Press','The most weight, with some chest',['Chest']],['Weighted Dips','Stay upright for more triceps',['Chest']]],
  Forearms:[['DB Hammer Curl','Forearm and biceps together',['Biceps']],['Reverse EZ-Bar Curl','The top of the forearm',['Biceps']],['Cable Wrist Curl','Direct, for higher reps',[]],['Farmer’s Carry','Grip and forearms together',['Back']]],
  Quads:[['Hack Squat','Deep and steady, with little lower back',['Glutes']],['Back Squat','The most weight, whole leg',['Glutes']],['45° Leg Press','Heavy with no balance needed. Feet low for more quad',['Glutes']],['Leg Extension','Quads alone',[]],['DB Bulgarian Split Squat','One leg at a time, light weights work well',['Glutes']],['Pendulum Squat','Deep, and easy on the back',['Glutes']]],
  Hamstrings:[['Seated Leg Curl','Trains them in a stretch',[]],['Romanian Deadlift','Heavy, with a long stretch',['Glutes']],['Lying Leg Curl','Easy to take close to your limit',[]],['Good Morning','Start very light',['Glutes']],['Back Extension','Lighter on the back than deadlifts',['Glutes']]],
  Glutes:[['Barbell Hip Thrust','Hardest at the top, where the glutes work most',[]],['Machine Hip Thrust','The same, with less setup',[]],['DB Bulgarian Split Squat','A long stretch. Lean forward a little',['Quads']],['Romanian Deadlift','Glutes and hamstrings together',['Hamstrings']],['Cable Kickback','Glutes alone, one side at a time',[]],['Walking Lunge','Long steps for more glute',['Quads']]],
  Calves:[['Standing Calf Raise Machine','Straight knee: the bigger calf muscle',[]],['Leg Press Calf Raise','Easy to load heavy',[]],['Seated Calf Raise','Bent knee: the deeper calf muscle',[]],['Single-Leg Calf Raise','Needs only a step and one dumbbell',[]]],
  Abs:[['Cable Crunch','Easy to raise in small steps',[]],['Hanging Leg Raise','Curl your hips up, do not swing',[]],['Machine Crunch','The easiest one to load',[]],['Ab Wheel Rollout','Hard. Start from your knees',[]]]
 };
 const GROUPS={Back:['Lats','Upper back'],Shoulders:['Side delts','Rear delts'],Arms:['Biceps','Triceps'],Legs:['Quads','Hamstrings','Glutes','Calves']};
 /* [what, about how much protein in grams, about how many calories]. Typical values from USDA FoodData Central, rounded. Brands differ. */
 const PROTEIN=[
  ['No cooking',[['Protein shake, 1 scoop in water',24,120],['Fat-free Greek yogurt, 3/4 cup',17,100],['Low-fat cottage cheese, 1 cup',24,185],['Canned tuna in water, 3 oz',20,95],['Deli turkey, 3 oz',15,90],['Beef jerky, 1 oz',9,115]]],
  ['Batch cook once',[['Chicken breast, 4 oz cooked',35,185],['Shrimp, 4 oz cooked',27,110],['Shelled edamame, 1 cup',18,190],['Lentils, 1 cup cooked',18,230],['Extra-firm tofu, 7 oz',20,180]]]
 ];
 const SWAPS=['Mix a cup of egg whites into eggs or oatmeal: about 26 g for 125 calories.','Use Greek yogurt instead of sour cream or mayo.','Cook oatmeal in milk instead of water: about 8 g more per cup.','Start each meal with the protein, and aim for a palm-size piece or more.'];
 return {RANGES,KRIEGER,MUSCLES,EXERCISES,GROUPS,PROTEIN,SWAPS};
})();
