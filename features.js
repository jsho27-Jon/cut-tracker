// The switches: one line each, "key Label". Everyone starts with a switch on unless def is false; adminDefault is for admins.
// A module somebody was not given stays off. To add a switch, add a line and its help text below, then guard the code with
// FitcoFlags.on('key'). Once a switch has been on for everyone for a whole release, take it out: the code stays, the choice goes.
window.FITCO_FEATURES = (() => {
  const list = [];
  function group(app, rows, opts={}) {
    for (const line of rows.trim().split('\n')) {
      const [key,...words]=line.trim().split(' ');
      list.push({app,key,label:words.join(' '),def:true,...opts});
    }
  }
  group('fitness',`
inlineExerciseFeedback Exercise check-ins during workout
groupCheckin Shorter check-ins, by muscle
autonomousTraining Automatic progression
adaptiveTraining Feedback-based progression
prCheers Record celebrations
focusMode Focus mode
quietWorkout Hide progression hints
daySwap Temporary substitutions
recordTypes Record categories
plateauGuide Plateau insights
restTimer Rest timer
setChecks Set check marks
setCounter Weight and reps counter`);
  group('fitness',`
prMoment New personal record moment
workoutClock Workout duration timer
workoutClockAuto Automatic workout timer and pause
progressionModels Volume Climb and Power + Size
guidedProgressionV2 Guided progression setup
approveProgram Save reviewed program as a new copy`,{def:false});
  group('fitness',`
workoutTimesSync Sync workout times to Google Sheet`,{def:false,adminDefault:false});
  group('fitness',`
workoutReadRetry Retry deferred workout history reads`,{safety:true});
  group('app',`
finishing Finishing touches
workoutBar Workout bar on every screen
welcomeMotion Welcome animation and screen changes
modularScenes Modular animated backgrounds
liquidGlass Liquid Glass 2 (deeper glass)`);
  group('app',`
greetingMix Mix both welcome messages
macroRings Macro rings calorie display
stillBackground Start with a still background
staySignedIn Stay signed in for a week
askCoach Ask the Coach
coachQuestions Ask the Coach: training and food
coachWording Ask the Coach: wording help (paused)`,{def:false,adminDefault:false});
  group('app',`
trainingWelcomeV2 Five workout messages
freshGreetings Fresh welcome messages
coachNudge Coaches Nudge
smartDrift Smart Drift
clearGlass Glass on every screen, background stays sharp
springMotion Sliding pop-ups, pull down to close, matching corners`);
  group('fitness',`
muscleMap Muscle map in Progress
plateLoader Plate loader on barbell and plate-loaded lifts`);
  group('tracker',`
signalDepth Expanded Signals
signalRecovery Recovery patterns in Signals
signalPreview Personal Signals preview`,{def:false,adminDefault:true});
  group('tracker',`
essentialMode Essential mode
pauseEnhancements Pause optional enhancements
compactMacros Compact food summary
dailyBurn Daily burn estimate
tidyLayout Tidier layout
coachInsight Ask the Coach: reasons, what-ifs and weekly review
resumeScans Resume queued photos after reconnect
pastBookings Confirm past booked meals
plannedMeals Confirm planned meals
smartMealPlanner Smart Meal Planner`,{def:false});
  group('tracker',`
supportInbox Support inbox
supportAlerts Admin report notifications`,{def:false,adminDefault:true,safety:true});
  group('tracker',`
nutrition Food
weight Weight and waist
photos Progress photos
workouts Workouts`,{def:false,adminDefault:true,core:true});
  group('tracker',`
scanBudget Enforce scan budget or pause reading
workerControls Worker processing`,{safety:true});
  group('tracker',`
foodCleanup Food display and recovery
signalAdvice Personal trend suggestions
signals Weekly nutrition and training signals
gestures Gesture controls
glassUI Liquid Glass
sceneMotion Background motion
personalReports Personal reports
csvReports CSV download
pdfReports PDF download
milestones Personal milestones
mealMacros Meal totals
backgroundReads Background photo reading
aiRouting Adaptive photo reader
foodIdeas Food suggestions
guidedPhotos Guided check-in
smartReminders Smart reminders`);
  return list;
})();

// What each switch does, in the words an admin sees.
window.FITCO_FLAG_HELP = Object.freeze({
  photoRead: "Allows Gemini to read meal and label photos with Nutrition. Manual entry stays available. The photo reader must also be set to Gemini.",
  smartTargets: "Suggests target changes at check-in. The user reviews suggestions before changing targets.",
  reminders: "Allows users to choose weigh-in, photo, missed workout and upcoming phase alerts for their enabled modules. Off stops all phone reminders.",
  swipeDays: "Lets the user move between food log dates with a horizontal swipe. Date buttons still work when off.",
  restTimer: "Makes the rest timer available. Each person turns it on, and picks rest lengths, in Workout preferences; it starts off. Turn this off to hide the option from this person.",
  specialization: "Shows program controls for adding extra sets to selected muscles. Hiding these controls does not undo saved program changes.",
  inlineExerciseFeedback: "For feedback-based progression, log recovery before the exercise and reps left, pump and workload right after its main sets. Finish only asks for unanswered feedback; skipping still holds targets as before.",
  workoutReadRetry: "Retries a discarded workout history read after editing and uploads finish. Off leaves manual refresh available; account and storage safety still apply.",
  workoutTimesSync: "With Workout duration timer on, save newly observed UTC start/end and active time in your private Google Sheet. Undo hides the time but retains prior ledger rows in your Sheet. Off stops new capture; pending recovery remains available.",
  workoutClockAuto: "With Workout duration timer on, start when you log your first valid set. Pause and resume or stop manually. Off by default; elapsed time remains on this phone.",
  workoutClock: "Optional stopwatch for today’s workout. Saves elapsed time in workout history on this device. Does not change the rest countdown, training rotation or Sheets sync.",
  progressionModels: "Adds the Volume Climb and Power + Size progression models and their two programs. Turning it off returns lifts to standard progression at their last targets.",
  guidedProgressionV2: "Shows all four existing progression methods and a step-by-step unsaved settings review. No change to progression calculations.",
  groupCheckin: "Asks two questions per muscle at Finish instead of four per exercise. Reps left starts at the week's target and can be changed. Needs adaptive progression.",
  finishing: "One Fill and Clear button on each exercise, the workout timer in the toolbar, shorter target lines, one row of food buttons, softer screen changes and each reminder only once. Off brings back the 3.0.1 layout.",
  workoutBar: "Shows the sets you have done and the rest timer above the tabs while a workout is under way. Tap it to go back to the workout.",
  welcomeMotion: "The opening with the logo, floating gym gear and large type, and the way screens slide when you change tabs. The welcome stays up 3.5 seconds instead of 2.5, and a tap skips it. Off brings back the earlier opening and screen fade. A phone set to less motion, or Motion set to Off, shows a still picture.",
  staySignedIn: "Signs in through our own server, so a person signs in about once a week instead of every hour. The server keeps an encrypted Google key for them. Needs the sign-in server to be live. Off goes back to one hour.",
  askCoach: "Adds Ask the Coach to More. It answers one kind of question, the average weight over a number of days, from the weigh-ins on the phone. No AI, and nothing is sent or saved. Needs Weight and waist.",
  coachQuestions: "Ask the Coach answers questions about stalled lifts, weekly sets (MEV and MRV), changing the workout, exercises by muscle, calories, protein, macros and weight pace. Everything is worked out on the phone from the person's own log. It suggests, and never changes a plan or target. Each person sees only the questions for the parts they have.",
  coachWording: "External wording help is paused for privacy regardless of this switch. All supported questions and tap choices work locally. Existing permission can be forgotten in Ask the Coach.",
  greetingMix: "Rotate saved local messages with Fresh greetings.",
  freshGreetings: "Context-aware greetings on this phone. Off restores the previous welcome behavior and preserves your settings.",
  trainingWelcomeV2: "Two more workout-day messages, five in all, and a shorter opening on workout days. Off brings back the three messages and keeps the other two for later.",
  coachNudge: "Lets a person write their own reminders, once or every week, up to 20. Needs Phone reminders, Worker processing and reminder server 3.1.",
  smartDrift: "Looks at the day once, at a time the person picks, and sends one alert only when something is off. Each person turns it on in Reminders. Today's totals stay on the reminder server for up to 48 hours. Needs Food, Phone reminders, Worker processing and reminder server 3.1.",
  stillBackground: "Shows a still picture instead of a moving background until the person chooses otherwise. Saves up to 1.4 MB on the first visit.",
  signalDepth: "Private beta for deeper weekly comparisons. Uses logged nutrition, repeated weighted lifts, main sets and retained recovery answers. Requires Signals and both modules. No billing or automatic plan changes.",
  signalRecovery: "Adds personal recovery patterns to Signals. Compares each person's own check-in answers with their weekly sets. Needs Signals and saved check-ins. Shows patterns only and never changes a program.",
  signalPreview: "Only the primary admin can see this. Repeats the last seven days in three labeled preview columns until Signals has real comparisons. No records are written.",
  essentialMode: "Off by default. Switch on for this person to simplify Today, Progress and settings. Hides advanced analysis and plan editing without changing module grants. Switch off for Advanced.",
  autonomousTraining: "Offers automatic next-session adjustments for eligible lifts. Requires feedback progression. Choose the method per program. Users can override a change and keep their saved volume schedule.",
  adaptiveTraining: "Offers an optional feedback-based progression method in workout settings. Existing progression stays selected until you switch.",
  supportInbox: "Shows admins a support queue, open count and status controls. Reports remain in the activity log when off.",
  supportAlerts: "Allows admins to receive new report alerts on subscribed phones. The primary admin starts opted in. Other admins can opt in from the inbox.",
  nutrition: "Opens food logging, meals and nutrition targets. Turning it off hides food tools and blocks new Gemini reads.",
  weight: "Gives access to weight and waist tracking in Progress. Turning it off leaves saved measurements in place.",
  photos: "Gives access to progress photos in Progress. Food photos use the Nutrition settings instead.",
  workouts: "Gives access to training, programs and workout history.",
  pauseEnhancements: "Turns off every optional extra for this person at once, such as Signals, focus mode, set check marks and moving backgrounds. Food, workouts, saving and access stay on.",
  compactMacros: "Shows a shorter calorie and macro summary in the food log. Turn off for the full display.",
  resumeScans: "Resumes unsent food scans when online with the app open and signed in. Needs background reading. Interrupted reads still need a manual retry.",
  foodCleanup: "Show rounded limits and move completed Undo and Photo inbox to Food settings.",
  pastBookings: "Allow one reviewed batch of past booked meals on this phone. Requires Confirm planned meals. Includes Undo.",
  smartMealPlanner: "Optional recipe library, flexible batch planning, grocery lists and reviewed coach drafts. Planned meals stay on this phone until explicitly confirmed eaten. Off preserves saved drafts.",
  plannedMeals: "Shows all planned food alongside eaten totals. Bookings count as eaten after confirmation. Turning it off includes unconfirmed bookings in the totals.",
  scanBudget: "Allows photo reads within the server limits. Turning it off pauses scans for this account. Neither setting removes the daily cap.",
  workerControls: "Allows server processing of food photos and phone reminders. Turning it off pauses both for this person.",
  approveProgram: "Lets the user save a reviewed program as a new copy. Turning it off leaves the preview read-only.",
  signalAdvice: "Adds a suggested next step to Signals when enough comparable data exists. No diet or program changes are made automatically.",
  signals: "Compares weekly food intake and repeated lifts on Today and in Progress. Needs Nutrition, Workouts and at least three comparable weeks.",
  gestures: "Enables pull-down refresh on supported screens. Food date swipes have their own switch.",
  glassUI: "Rounds cards, adds translucent surfaces and floats the navigation bar across the app. Classic styling returns when disabled.",
  liquidGlass: "Needs Liquid Glass. Gives cards, buttons and the bar thicker, clearer glass and lets the background show through. Off returns to the glass before it.",
  springMotion: "Pop-ups slide up from the tab bar, can be pulled down to close, and slide away. A tab change is one smooth movement, and cards, buttons and pills use three corner sizes. Nothing moves with Motion off or a phone set to less motion. Off brings back the earlier look.",
  plateLoader: "Adds a Plates button to barbell, Smith and plate-loaded lifts. It shows which plates go on each side for the next set, or the closest weight that can be loaded. Each person sets their bar and plates on their phone. Never changes a set or a target.",
  muscleMap: "Shows a body in Progress that lights up with this week's hard sets for each muscle, next to the weekly goal in the plan. Counted on the phone from saved workouts. Never changes a plan. Needs Workouts.",
  clearGlass: "Needs Liquid Glass 2. Food, Workout, Progress and More keep the background sharp and frost only their cards, like Today. Pop-ups, menus and Help become clear glass too. Off returns to the frosted background and solid pop-ups.",
  modularScenes: "Uses the new scene engine with still fallbacks and rests after a minute. Off returns to the previous renderer.",
  sceneMotion: "Allows Subtle or Immersive animation. Off stops decorative motion. Device reduced motion takes priority.",
  personalReports: "Lets the current user preview personal reports using data on this device. Disabling this hides both export formats.",
  csvReports: "Downloads the selected report as spreadsheet rows. Requires Personal reports.",
  pdfReports: "Creates a branded, printable personal report on this device. Requires Personal reports.",
  milestones: "Shows dated firsts, workout milestones and weight goals reached using available history.",
  mealMacros: "Shows calories, protein, carbs and fat below each meal name for the selected day.",
  backgroundReads: "Lets the user continue in the open app while a food photo is read.",
  aiRouting: "Lets the server choose among configured Gemini models for food scans. Turning it off uses the standard route. Read limits still apply.",
  foodIdeas: "Adds What can I eat to suggest foods that fit the remaining nutrition targets.",
  guidedPhotos: "Counts a photo check-in as complete only after front, side and back are captured. Turning it off counts any one view.",
  smartReminders: "Adds quiet hours, a one-hour snooze and a dismissible Today reminder for changes waiting to sync.",
  dailyBurn: "Shows an estimate of the calories you burn a day on Progress, from your own food log and weigh-ins. Needs Food and Weight and waist. Hides the older calorie suggestion. Never changes your targets.",
  coachInsight: "Ask the Coach also explains why a lift or your weight moved, answers what-if questions, reviews the week and answers Daily burn questions when that is on. With Tidier layout, one line about your own log shows in the Ask bar on Today. Everything is worked out on the phone. It never sends anything, and never changes a plan, target or log. Needs Ask the Coach: training and food.",
  tidyLayout: "Puts Ask the Coach at the top of Today when it is on for this person, sorts Progress into Body, Training and Insights, and shortens More. Nothing saved is moved or deleted. Off brings the earlier layout back.",
  macroRings: "Adds optional Macro rings to Calorie display on Today. Does not change your targets.",
  prMoment: "Shows a short 3D celebration after a new personal record is saved. Requires Record celebrations.",
  prCheers: "Shows a brief acknowledgment of a new personal record after a successful workout save.",
  focusMode: "Lets the lifter show one exercise at a time with controls to move between exercises.",
  quietWorkout: "Hides routine progression hints below the exercise controls. Target calculations continue.",
  daySwap: "Lets the lifter substitute an exercise for this workout without rewriting the normal program.",
  recordTypes: "Separates best weight, reps, estimated max and session volume in workout history. Uses main sets only.",
  plateauGuide: "Looks for stalled progress across comparable build sessions and excludes easy weeks. It explains the result without changing targets.",
  setChecks: "Makes set check marks available. Each person turns them on in Workout preferences; they start off. One tap fills in the weight and reps, starts the rest timer and moves to the next set. Without them, typing the reps starts the timer.",
  setCounter: "Makes the − and + buttons for weight and reps available. Each person turns them on in Workout preferences; they start off."
});
