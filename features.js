// FitCo 2.0 | Per-account rollout. A missing module grant gives no client access.
window.FITCO_FEATURES = (() => {
  const list = [];
  function group(app, rows, opts={}) {
    for (const line of rows.trim().split('\n')) {
      const [key,...words]=line.trim().split(' ');
      list.push({app,key,label:words.join(' '),def:true,...opts});
    }
  }
  group('fitness','compactExerciseCards Compact workout cards',{def:true});
  group('fitness','inlineExerciseFeedback Exercise check-ins during workout',{def:true});
  group('fitness','workoutClock Workout duration timer',{def:false});
  group('fitness','progressionModels Volume Climb and Power + Size',{def:false});
  group('fitness','progressionWizard Progression setup wizard');
  group('fitness','guidedProgressionV2 Guided progression setup',{def:false});
  group('fitness','effortTargets Weekly effort targets and a lighter easy week',{def:true});
  group('fitness','groupCheckin Shorter check-ins, by muscle',{def:true});
  group('tracker','quickFood Log food opens the search',{def:true});
  group('tracker','easySetup One short setup for new people',{def:true});
  group('fitness','quickSettings Quick settings at the top of More',{def:true});
  group('fitness','editHistory Fix or add past workouts',{def:true});
  group('app','settingsList One settings list',{def:true});
  group('app','fewerSteps Fewer steps for daily tasks',{def:true});
  group('app','oneLook One look for every screen',{def:true});
  group('app','stillBackground Start with a still background',{def:false,adminDefault:false});
  group('fitness','roomyHistory Room for years of history',{def:true});
  group('tracker','preferredLogin Preferred Google account');
  group('tracker','menuReturn Stable menu navigation');
  group('tracker','hideInstalledInstall Hide redundant install option');
  group('tracker','notificationsMenu Group notifications in More');
  group('tracker','signalSpace Dedicated Signals');
  group('tracker','signalOutlook Signals next steps');
  group('tracker','workoutRotation Workout greeting choices');
  group('tracker','singleCalories One calorie total');
  group('tracker','signalDepth Expanded Signals',{def:false,adminDefault:true});
  group('tracker','signalRecovery Recovery patterns in Signals',{def:false,adminDefault:true});
  group('tracker','signalLink Compact Today insight');
  group('tracker','signalPreview Personal Signals preview',{def:false,adminDefault:true});
  group('tracker','essentialMode Essential mode',{def:false});
  group('tracker',`dailyPlan Today’s plan
simpleMore Streamlined More and settings
quickMeals Fast meal logging
clearSignals Plain-language Signals
unifiedStyle Consistent controls and spacing`);
  group('fitness','autonomousTraining Automatic progression');
  group('tracker',`menuFlow Menu navigation and food connection
safeControls Fit controls to screen`);
  group('tracker','sharedLayout Consistent app layout');
  group('fitness','adaptiveTraining Feedback-based progression');
  group('tracker',`settingsHub Grouped settings
skyScene Daytime sky
trainingWelcome Workout day greetings
blackSchedule Black background hours
moreGauges More calorie displays
phaseTrend Phase-aware weight chart`);
  group('fitness','clearFinish Clear workout finish controls');
  group('tracker',`phaseShortcut Phase and settings shortcuts
newScenes Northern Lights, Rain on Glass and Glowing Embers
wideAccent Extended accent palette
tabTop Return tabs to top
sceneGauge Match the calorie gauge to the background
curatedScenes Hide Mint pulse and Lagoon`);
  group('fitness','swiftSets Faster set entry');
  group('tracker',`
supportInbox Support inbox
supportAlerts Admin report notifications`,{def:false,adminDefault:true,safety:true});
  group('fitness',`completedDayOnly Completed day summary only
customWizard Guided custom program`);
  group('tracker', `
combined Combined app
nutrition Food
weight Weight and waist
photos Progress photos
workouts Workouts`,{def:false,adminDefault:true,core:true});
  group('tracker',`
pauseEnhancements Pause optional enhancements
compactMacros Compact food summary
resumeScans Resume queued photos after reconnect
plannedMeals Confirm planned meals`,{def:false});
  group('tracker',`
accessEdits Allow revision-checked permission edits
scanBudget Enforce scan budget or pause reading
sheetRecovery Protected Sheet creation
photoReceipts Verified Drive photo uploads
accountGuard Account and Sheet verification
singleEditor Single active editor
ctAccount Tracker account checks
ctSetup Guided Tracker setup
ctSafeSave Reliable Tracker storage
ctRecover Connection recovery
ctPush Reminder delivery checks
workerControls Worker processing
flagTools Advanced flag controls
flagHelp Feature explanations
safeLeave Verified account removal
isolatedChecks Isolated test runner
safeUpdates Verified offline updates
releaseChecks Release diagnostics
inviteTracking Verified onboarding
clientProfiles Client starting profiles
logTools Searchable logs`,{safety:true});
  group('fitness','approveProgram Save reviewed program as a new copy',{def:false});
  group('fitness',`
fitReadFirst Read before writing
fitBaselines Preserve exercise baselines
fitQueue Separate pending saves
fitSetup Guided workout setup
fitAtomic Protected workout saves
fitDates Local calendar dates
fitSignEvents Sign-in event accuracy
fitDrafts Per-program drafts`,{safety:true});
  group('tracker',`
invitePages Separate invitation pages
today Today overview
oneSettings Shared settings
centerLabels Center button and pill labels
smoothLaunch Single-screen welcome
slowWelcome Longer greeting
quietSync Pull to sync with quiet status
phaseLabel Bold current phase
dayMotion Day transition
singleFood One food at a time
scanFlow Guided nutrition label scan
homeTargets Nutrition targets on Today
signalAdvice Personal trend suggestions
signals Weekly nutrition and training signals
syncCenter Sync center
fastLaunch Quick launch controls
polish Shared styling
thumbNav Bottom navigation
keepPlace Restore position
lowLight Low-light schedule
gestures Gesture controls
findSettings Settings search
clientSummary Workout summary in Progress
foodConfirm Confirm food removal
systemTheme Follow system by default
macroSpacing Roomier macro bars
fluidWater Smooth water gauge
ekgScenes EKG backgrounds
extraScenes Nebula and meadow backgrounds
glassUI Liquid Glass
scenePicker Scene backgrounds
sceneMotion Background motion
liquidGauge Liquid calorie gauge
macroBars Macro progress bars
shortPhase Short phase badge
helpWiki Help Center
workoutDates Workout date browsing
recoveryGuide Rest day recovery
phaseBadge Match phase and day badges
progressTabs Progress sections
personalReports Personal reports
csvReports CSV download
pdfReports PDF download
foodGraphs Food charts
bodyGraphs Measurement charts
goalTrend Weight goal trend
trainingGraphs Workout charts
pairedGraphs Food and training comparisons
weeklyReview Seven-day scorecard
coverageNotes Data coverage
comparePeriods Previous period
milestones Personal milestones
todayLayout Customize Today
healthPanel Unified diagnostics
tidyMenu Simplify navigation
featurePresets Feature presets
mealMacros Meal totals
overTargets Over-target highlights
homePhase Eating phase on Today
phasePill Food phase pill
stableTabs Keep bottom tabs in view
barcodeShortcut Barcode from Scan
controlSpacing Button spacing
accentPicker Accent colors
calorieColors Calorie bar colors
quietNext Softer next workout button
foodUndo Food undo
quickPortions Repeat portions
portionScale Scale photo estimates
backgroundReads Background photo reading
photoInbox Photo inbox
aiRouting Adaptive photo reader
labelReview Label review
labelLog Save and log
copyChoices Flexible meal copying
foodIdeas Food suggestions
checkinEvidence Check-in evidence
guidedPhotos Guided check-in
comparePhotos Compare photos
pushRepair Repair expired phone notifications
reminderRecovery Bounded reminder retries
smartReminders Smart reminders
ctAdaptive Adaptive Tracker refresh`);
  group('fitness',`
programPreview New program preview
liftHistory Exercise history on cards
prCheers Record celebrations
liftGrid Exercise comparisons
focusMode Focus mode
clearExercise Clear exercise with undo
quietWorkout Hide progression hints
lastDone Completed workout summary
trainingDay Training day or rest day
tapSet One-tap set completion
finishReview Review before advancing
restPlus Extended timer
fillEmpty Fill blank weights
targetGuide Target explanations
waveEditor Individual wave weights
daySwap Temporary substitutions
recordTypes Record categories
plateauGuide Plateau insights
workoutUndo Quick undo
fitAdaptive Adaptive workout refresh`);
  // 2.3.4: these three are available to everyone (admin can still hide one from a person); each
  // person turns them on in Workout preferences, where they start off.
  group('fitness','restTimer Rest timer');
  group('fitness',`
setChecks Set check marks
setCounter Weight and reps counter`);
  // 2.3.3 build 2: the save review only appears when something needs a look.
  group('fitness','quietReview Skip the review when everything is done');
  group('tracker',`
peopleV2 Person pages in People & features
alphaLists A to Z lists
smoothTaps Smooth taps
closeConfirm Confirm before closing
backToToday Back returns to Today
pressEffect Button press effect`);
  return list;
})();

// Shared by the admin list and the original six switches in flags.js.
window.FITCO_FLAG_HELP = Object.freeze({
  "photoRead": "Allows Gemini to read meal and label photos with Nutrition. Manual entry stays available. The photo reader must also be set to Gemini.",
  "smartTargets": "Suggests target changes at check-in. The user reviews suggestions before changing targets.",
  "reminders": "Allows users to choose weigh-in, photo, missed workout and upcoming phase alerts for their enabled modules. Off stops all phone reminders.",
  "swipeDays": "Lets the user move between food log dates with a horizontal swipe. Date buttons still work when off.",
  "restTimer": "Makes the rest timer available. Each person turns it on, and picks rest lengths, in Workout preferences; it starts off. Turn this off to hide the option from this person.",
  "backToToday": "Back on Food, Workout, Progress or More goes to Today first. On Today, Back asks before closing when Confirm before closing is on.",
  "pressEffect": "Buttons shrink slightly while pressed so taps feel responsive. Skipped when the phone asks for reduced motion.",
  "setChecks": "Makes set check marks available. Each person turns them on in Workout preferences; they start off. One tap fills in the weight and reps, starts the rest timer and moves to the next set. Without them, typing the reps starts the timer. Needs One-tap set completion.",
  "quietReview": "When every set is entered and nothing looks unusual, Save finishes the workout straight away. The review still appears for skipped sets, missing reps, invalid entries or weights far from the target. Needs Review before advancing.",
  "setCounter": "Makes the − and + buttons for weight and reps available. Each person turns them on in Workout preferences; they start off. Needs One-tap set completion.",
  "peopleV2": "Admin only. Lists people as summary cards and opens one person at a time on a page with tabs and on/off switches. Off returns to the single long list.",
  "alphaLists": "Shows word lists A to Z: pick lists in settings, the More menu and its sections. Lists of numbers, times, days and workouts keep their order.",
  "smoothTaps": "Removes the grey or blue rectangle phones draw when a button is tapped. Keyboard focus outlines stay.",
  "closeConfirm": "On Today, Back asks \"Close The Fit Company?\" with Stay and Close. Close shuts the app; Stay keeps it open. Also warns if a closing browser tab still has changes waiting to upload.",
  "specialization": "Shows program controls for adding extra sets to selected muscles. Hiding these controls does not undo saved program changes.",
  "combined": "Adds permitted workout tools to the Tracker address. Turning this off leaves the separate workout address available to people with workout access.",
  "nutrition": "Opens food logging, meals and nutrition targets. Turning it off hides food tools and blocks new Gemini reads.",
  "weight": "Gives access to weight and waist tracking in Progress. Turning it off leaves saved measurements in place.",
  "photos": "Gives access to progress photos in Progress. Food photos use the Nutrition settings instead.",
  "workouts": "Gives access to training, programs and workout history. The Tracker address also needs Combined app enabled.",
  "pauseEnhancements": "Temporarily hides optional features such as Today, gestures and the welcome. Module access and data protections stay in place.",
  "compactMacros": "Shows a shorter calorie and macro summary in the food log. Turn off for the full display.",
  "resumeScans": "Resumes unsent food scans when online with the app open and signed in. Needs background reading and Photo inbox. Interrupted reads still need a manual retry.",
  "plannedMeals": "Counts planned foods toward totals only after confirmation. Turning it off includes unconfirmed bookings in the totals.",
  "accessEdits": "Lets this admin change permissions and create invitations. Turning it off blocks those actions. Revision checks still protect saved settings.",
  "scanBudget": "Allows photo reads within the server limits. Turning it off pauses scans for this account. Neither setting removes the daily cap.",
  "sheetRecovery": "Allows protected creation and recovery of a new Google Sheet. Turning it off blocks creation.",
  "photoReceipts": "Verifies Drive uploads before confirming a progress photo. Turning it off pauses new uploads and keeps pending photos on the device.",
  "accountGuard": "Checks the signed-in account against the linked Sheet. Turning it off pauses uploads and new Sheet creation.",
  "singleEditor": "Allows only one editing window across the two apps on supported browsers. Turning it off risks conflicting changes.",
  "ctAccount": "Verifies the account before Tracker uploads. Turning it off pauses Tracker uploads.",
  "ctSetup": "Walks the user through linking or creating a Tracker Sheet. Turning it off uses the earlier setup screen.",
  "ctSafeSave": "Groups related Tracker changes so a failed save can be rolled back. Turning it off uses separate writes that may only partly succeed.",
  "ctRecover": "Shows a Retry action when Tracker sync pauses. Waiting changes stay on the phone.",
  "ctPush": "Adds Check delivery for enabled phone notifications. Turning it off hides delivery diagnostics. Scheduled reminders continue.",
  "workerControls": "Allows server processing of food photos and phone reminders. Turning it off pauses both for this person.",
  "flagTools": "Adds search, last refresh status and a reset option in People & features. Turning it off leaves the individual controls available.",
  "flagHelp": "Shows searchable explanations under settings in People & features for this admin. Reopen the list after changing this. Safety warnings stay visible.",
  "safeLeave": "Offers a separate action to remove local app data after confirmation. Turning it off hides that action. Sign out remains available.",
  "isolatedChecks": "Allows admins to run built-in tests with temporary data. Turning it off blocks the test launcher.",
  "safeUpdates": "Shows Apply and Later for downloaded updates. Apply waits for edits and pending sync. Closing all windows can still activate an update.",
  "releaseChecks": "Shows admins the app version, offline installation and editor status in Sync.",
  "inviteTracking": "Records onboarding steps and enables invitation management so admins can see where someone stopped during setup.",
  "clientProfiles": "Lets an admin suggest starting targets and a workout program on an invitation. Existing personal settings are preserved.",
  "logTools": "Adds filtering and issue resolution to the activity log. Turning it off keeps the basic log.",
  "approveProgram": "Lets the user save a reviewed program as a new copy. Requires New program preview. Turning it off leaves the preview read-only.",
  "fitReadFirst": "Requires a read of remote workout data before writing. Turning it off pauses all workout sync.",
  "fitBaselines": "Protects starting exercise targets during workout sync. Turning it off pauses all workout sync.",
  "fitQueue": "Keeps unsent workout changes in a separate local queue. Turning it off pauses all workout sync.",
  "fitSetup": "Allows workout setup and reconnection to a Sheet. Turning it off pauses setup.",
  "fitAtomic": "Saves related workout changes together. Turning it off blocks local workout saves and pauses all workout sync.",
  "fitDates": "Uses the phone’s calendar date for workout history. Turning it off pauses all workout sync and changes date parsing.",
  "fitSignEvents": "Records successful sign-ins from the workout module in the activity log. Turning it off does not prevent signing in.",
  "fitDrafts": "Saves set edits immediately to the current program draft. Turning it off waits briefly after typing before saving.",
  "invitePages": "Loads invitations in separate pages so admins can browse older invites. Turning it off uses the initial list.",
  "today": "Opens a daily overview of enabled modules in the combined app. Turning it off removes Today from navigation.",
  "oneSettings": "Groups shared preferences and module shortcuts in App settings. Turning it off brings back separate settings controls.",
  "centerLabels": "Centers text inside supported buttons and pills across the app.",
  "smoothLaunch": "Keeps one 8A logo on navy through the greeting. Turning it off restores the earlier two-logo welcome. Requires Show welcome on launch for the greeting.",
  "slowWelcome": "Holds the greeting at full brightness for three seconds in the single-screen welcome. Turning it off shortens the hold to 1.6 seconds. Tap to skip either.",
  "quietSync": "Hides the permanent Sync button when idle and shows status when needed. Pull down to refresh with gestures enabled, or use More.",
  "phaseLabel": "Shows the active phase in bold on the food log for the selected date.",
  "dayMotion": "Animates changes between food log dates. Turning it off uses an immediate change with a date message.",
  "singleFood": "Shows one suggestion at a time in What can I eat. Turning it off shows several together. Needs Food suggestions.",
  "scanFlow": "Guides the user through scanning a label and reviewing the result. Turning it off uses the earlier scan screen.",
  "homeTargets": "Shows calorie, protein, carbohydrate and fat targets on Today after the first Nutrition sync.",
  "signalAdvice": "Adds a suggested next step to Signals when enough comparable data exists. No diet or program changes are made automatically.",
  "signals": "Compares weekly food intake and repeated lifts on Today and in Progress. Needs Nutrition, Workouts and at least three comparable weeks.",
  "syncCenter": "Shows pending counts, errors and last sync for each module in Sync. Turning it off keeps the basic connection screen.",
  "fastLaunch": "Lets the user choose a starting tab and show a personal greeting. Turning it off opens the first available tab without a greeting.",
  "polish": "Applies shared touch and keyboard focus styles to embedded food and workout screens.",
  "thumbNav": "Shows the bottom tab bar. When hidden, use the app name at the top to change sections.",
  "phaseShortcut": "Adds Phase & targets to More and App settings. Tap the phase on Today to open it. Requires nutrition access and Advanced mode. Keeps existing phase rules.",
  "newScenes": "Adds three animated backgrounds. Motion Off and system reduced motion show a still frame. Requires Scene backgrounds.",
  "wideAccent": "Adds five accent colors and applies your selection to tabs, settings, date controls and highlights. Warning colors stay independent.",
  "autonomousTraining": "Offers automatic next-session adjustments for eligible lifts. Requires feedback progression. Choose the method per program. Users can override a change and keep their saved volume schedule.",
  "menuFlow": "Places search first in More, adds one-level Back to nested menus, isolates food selection between tabs and simplifies reconnecting food data.",
  "safeControls": "Lets long actions wrap and keeps buttons reachable in narrow screens and dialogs.",
  "sharedLayout": "Uses grouped settings-style rows, spacing and controls across More, admin, dialogs, food and workouts. Includes the training program shortcut in My plan. Module permissions stay unchanged.",
  "adaptiveTraining": "Offers an optional feedback-based progression method in workout settings. Existing progression stays selected until you switch.",
  "effortTargets": "Shows how many reps to stop short each week: 3, 2, 1, then 0. New programs also do about half the sets in the easy week. Existing programs keep their sets.",
  "groupCheckin": "Asks two questions per muscle at Finish instead of four per exercise. Reps left starts at the week's target and can be changed. Needs adaptive progression.",
  "fewerSteps": "Weigh in without leaving Today, continue a workout from Today, type right after Log food, start with last time’s amounts and reps, and see new records and the next workout after finishing.",
  "settingsList": "Shows More as one short settings list. Each setting has one row, with its current value on the right. Off returns to the folders.",
  "oneLook": "Uses one set of buttons, text sizes, cards and pop-ups on every screen.",
  "stillBackground": "Shows a still picture instead of a moving background until the person chooses otherwise. Saves up to 1.4 MB on the first visit.",
  "editHistory": "Adds Fix this workout, Delete and Add a missed workout to History. Next targets change only when it was that lift's latest workout.",
  "roomyHistory": "Packs older workouts and foods so years of history fit on the phone. Recent days and the Google Sheet do not change.",
  "quickSettings": "Shows Training days, Daily targets and Reminders at the top of More, one tap each.",
  "quickFood": "Log food on Today opens the food search for the likely meal. The meal can be changed there.",
  "easySetup": "One setup for food and training that suggests starting targets. Age, height and sex are used once for the estimate and never saved.",
  "guidedProgressionV2": "Shows all four existing progression methods and a step-by-step unsaved settings review. No change to progression calculations. Requires the existing progression wizard.",
  "progressionWizard": "Adds Help me choose to Progression. Reviews a suggested training method before you save. Requires progression access.",
  "preferredLogin": "Use the verified account as a hint on sign-in. Google controls when authorization is required. Signing out clears the preference.",
  "inlineExerciseFeedback": "For feedback-based progression, log recovery before the exercise and reps left, pump and workload right after its main sets. Finish only asks for unanswered feedback; skipping still holds targets as before.",
  "compactExerciseCards": "Shows Target and Last once, groups drop sets, and moves secondary actions into More. Recovery and Notes stay available. Does not change workout saves, targets, or progression.",
  "progressionModels": "Adds the Volume Climb and Power + Size progression models and their two programs. Turning it off returns lifts to standard progression at their last targets.",
  "workoutClock": "Optional stopwatch for today’s workout. Saves elapsed time in workout history on this device. Does not change the rest countdown, training rotation or Sheets sync.",
  "hideInstalledInstall": "Hides Install on this device when FitCo is opened from its installed app icon. Keeps install help in browser mode.",
  "menuReturn": "Nests App settings and Sync now inside More and keeps the menu behind connection panels. Back restores the previous menu without opening Progress.",
  "notificationsMenu": "Puts Reminder settings inside a collapsed Notifications group in More. Existing reminder times, permissions and delivery stay the same. Turning it off restores the previous menu layout.",
  "signalSpace": "Separates Signals from Check-ins in Progress and opens it from the Today insight. Requires Signals and both relevant modules.",
  "signalOutlook": "Adds local forward-looking checks to Expanded Signals. Uses available logs and does not change targets.",
  "workoutRotation": "Choose which times use workout greetings on scheduled days and rotate custom messages. Other greetings stay intact.",
  "singleCalories": "Hides the duplicate Calories row when a gauge already shows the total and target. Other macros stay visible.",
  "signalRecovery": "Adds personal recovery patterns to Signals. Compares each person's own check-in answers with their weekly sets. Needs Signals and saved check-ins. Shows patterns only and never changes a program.",
  "signalDepth": "Private beta for deeper weekly comparisons. Uses logged nutrition, repeated weighted lifts, main sets and retained recovery answers. Requires Signals and both modules. No billing or automatic plan changes.",
  "signalLink": "Shows one short insight on Today and links to the full graphs in Progress when Check-ins is available. Does not remove exports or lift comparisons.",
  "signalPreview": "Only the primary admin can see this. Repeats the last seven days in three labeled preview columns until Signals has real comparisons. No records are written.",
  "phaseTrend": "Ends the weight graph at the planned phase boundary and distinguishes a projected goal date from a scheduled end.",
  "settingsHub": "Groups searchable settings by plan, appearance and profile. Moves the phase shortcut into My plan without changing access.",
  "skyScene": "Adds moving daytime clouds to Background and retires EKG Monitor grid. Motion Off keeps clouds still.",
  "trainingWelcome": "Uses a separate greeting on scheduled workout days. Customize it in Welcome messages. Requires training days.",
  "blackSchedule": "Lets you set local start and end times for scheduled black backgrounds. Legacy hours are 9 PM to 6 AM.",
  "moreGauges": "Adds a cumulative food-entry chart and progress ring to the calorie display choices. Your saved calorie target stays the same.",
  "tabTop": "Starts each tab at the top without resetting the selected date or unsaved entries. Overrides Restore position.",
  "clearFinish": "Keeps workout save and confirmation actions readable and reachable on small phone screens.",
  "sceneGauge": "Matches the water colors to the selected scene. The fill still tracks calories and the bar display is unchanged.",
  "curatedScenes": "Removes EKG Mint pulse and Lagoon from the background picker. Users with either saved see Moonlit Pacific until they choose another scene.",
  "keepPlace": "When Return tabs to top is off, restores the last scroll position when returning to a workout or Tracker section. Turning it off starts at the top.",
  "lowLight": "Offers a scheduled black background on this device. The default is 9 PM to 6 AM local time.",
  "gestures": "Enables pull-down refresh on supported screens. Today also needs quiet sync. Food date swipes have their own switch.",
  "findSettings": "Adds a search box to App settings to filter the available controls.",
  "clientSummary": "Adds a summary of saved workouts to Progress when the person has workout access.",
  "foodConfirm": "Asks before deleting food or replacing meals in a centered dialog. Hides the Undo pill. Turn off to use the earlier prompts and Food undo setting.",
  "supportInbox": "Shows admins a support queue, open count and status controls. Reports remain in the activity log when off.",
  "supportAlerts": "Allows admins to receive new report alerts on subscribed phones. The primary admin starts opted in. Other admins can opt in from the inbox.",
  "systemTheme": "Uses the device theme until a theme is chosen. Off restores the dark default and preserves explicit choices.",
  "essentialMode": "Off by default. Switch on for this person to simplify Today, Progress and settings. Hides advanced analysis and plan editing without changing module grants. Switch off for Advanced.",
  "dailyPlan": "Lists today’s scheduled workout, first confirmed food log and scheduled check-ins for available modules. Tasks update from actual records. Requires Today.",
  "simpleMore": "Organizes account, plan, notifications, help and settings in More. Turn off for the older folders. Essential mode always uses simplified navigation.",
  "swiftSets": "Highlights the next set and speeds up entry in Workout. Keeps personal timer and set preferences. Optional vibration depends on device support.",
  "quickMeals": "Surfaces meal repeats, saved combinations, recent items and quick macros in Food. Saved combinations stay on this device for this account and Sheet.",
  "clearSignals": "Explains food and matched lift trends in plain language and opens supporting graphs on Today. Requires Signals. Advice still follows its own switch.",
  "unifiedStyle": "Aligns spacing, touch controls and visual feedback across Today, food and workouts. Keeps the selected colors, background and motion preferences.",
  "fluidWater": "Gives the Today calorie bubble two water currents and smooth level changes. Requires the liquid gauge. Motion Off or reduced motion keeps it still.",
  "ekgScenes": "Adds Accent pulse. Older EKG choices depend on the sky and curated background switches. Decorative only. Motion uses the existing device and app settings.",
  "extraScenes": "Adds Nebula Flight and Windblown Meadow to Background. Off temporarily falls back to Moonlit Pacific for these choices.",
  "macroSpacing": "Aligns Today's macro values and increases space around the bars. Off restores compact rows.",
  "completedDayOnly": "With Completed workout summary enabled, shows only the saved workout on a completed day. Home opens a separate read-only preview. Turn off to restore the previous inline next workout.",
  "customWizard": "Offers guided day and exercise setup for new users and new programs. Off keeps the original program templates and blank program option.",
  "glassUI": "Rounds cards, adds translucent surfaces and floats the navigation bar across the app. Classic styling returns when disabled.",
  "scenePicker": "Lets this person select an ocean, space, stylized waves or Classic background on this device.",
  "sceneMotion": "Allows Subtle or Immersive animation. Off stops decorative motion. Device reduced motion takes priority.",
  "liquidGauge": "Offers a water gauge instead of the calorie bar when a calorie target is available.",
  "macroBars": "Displays daily protein, carbs and fat against their targets with individual bars.",
  "shortPhase": "Shows the eating phase name without the word Phase beside the day type in Food.",
  "helpWiki": "Adds the searchable illustrated Wiki in More, with troubleshooting, tours and admin-only controls.",
  "workoutDates": "Adds date arrows, a date picker and day swiping on Workout. Dates outside today are read-only.",
  "recoveryGuide": "Offers timed five-minute stretching and ten-minute beginner yoga on rest days with Workout date browsing.",
  "phaseBadge": "Uses the same size, padding and color treatment for phase and day on Food. Requires the Food phase pill.",
  "progressTabs": "Adds Trends and Reports to Progress for permitted modules. Turning it off restores the previous navigation.",
  "personalReports": "Lets the current user preview personal reports using data on this device. Disabling this hides both export formats.",
  "csvReports": "Downloads the selected report as spreadsheet rows. Requires Personal reports.",
  "pdfReports": "Creates a branded, printable personal report on this device. Requires Personal reports.",
  "foodGraphs": "Shows intake against targets, macro split, meal breakdown and a logging calendar in Trends.",
  "bodyGraphs": "Shows weight, seven-day averages, waist and weight change by phase where available.",
  "goalTrend": "Estimates when the recent trend might reach the goal range. Requires Measurement charts and enough weigh-ins.",
  "trainingGraphs": "Shows exercise performance, volume, sets by muscle, records and a training calendar.",
  "pairedGraphs": "Compares a repeated exercise with food and weight across weeks and compares training days with other days. Requires nutrition and workouts.",
  "weeklyReview": "Summarizes logging and training over seven days ending on the selected date.",
  "coverageNotes": "Shows how many days were logged and flags limited records. Missing measurements never count as zero.",
  "comparePeriods": "Adds changes versus the preceding equal number of days. Missing totals do not create a percentage.",
  "milestones": "Shows dated firsts, workout milestones and weight goals reached using available history.",
  "todayLayout": "Lets this user reorder, collapse and hide Today cards on this device and restore the defaults.",
  "healthPanel": "Adds connection, queue, notification and storage information to Sync. Technical details are for admins.",
  "tidyMenu": "Groups overlapping shortcuts in More while keeping original actions available.",
  "featurePresets": "Lets an admin preview and apply optional food or workout settings for one person. Module access and safety switches stay unchanged. Undo is available in the open list.",
  "liftHistory": "Opens earlier saved performances from a workout card without leaving the session.",
  "prCheers": "Shows a brief acknowledgment of a new personal record after a successful workout save.",
  "mealMacros": "Shows calories, protein, carbs and fat below each meal name for the selected day.",
  "overTargets": "Tints Today totals red above the upper target. A protein minimum alone has no upper limit.",
  "homePhase": "Shows the current eating phase and any scheduled maintenance day in Nutrition.",
  "phasePill": "Displays the daily phase as a pill when Bold current phase is enabled.",
  "stableTabs": "Fits the app to the visible phone screen as keyboards and screen sizes change. Bottom navigation must be enabled.",
  "barcodeShortcut": "Adds barcode scanning and typed digits to the Scan menu without a Gemini read.",
  "controlSpacing": "Adds space between adjacent buttons and pills in shared screens, food and workouts.",
  "accentPicker": "Offers personal accent colors in App settings. Theme and night mode are separate.",
  "calorieColors": "Changes the Today bar from green to yellow at 75%, orange at 90% and red above the calorie limit.",
  "quietNext": "Uses a muted button for Show next workout on Today.",
  "liftGrid": "Lines up Target, Last and personal record on each exercise. Tap Target for guidance when available.",
  "foodUndo": "Offers the earlier Undo pill only when Confirm food removal is off.",
  "quickPortions": "Offers recently used portions so a food can be repeated or adjusted with fewer taps.",
  "portionScale": "Lets the user resize a photo estimate and recalculates nutrients for the new portion.",
  "backgroundReads": "Lets the user continue in the open app while a food photo is read. Requires Photo inbox.",
  "photoInbox": "Keeps food scans available for review or retry in the app. Turning it off also disables background reading.",
  "aiRouting": "Lets the server choose among configured Gemini models for food scans. Turning it off uses the standard route. Read limits still apply.",
  "labelReview": "Shows a zoomable nutrition label and flags values worth checking before saving.",
  "labelLog": "Offers a single action to save the scanned food and add it to the log.",
  "copyChoices": "Lets the user choose the destination date and how to handle existing foods when copying a meal.",
  "foodIdeas": "Adds What can I eat to suggest foods that fit the remaining nutrition targets.",
  "checkinEvidence": "Checks two weeks of confirmed food logs and weigh-ins before suggesting new targets. Explains when more data is needed.",
  "guidedPhotos": "Counts a photo check-in as complete only after front, side and back are captured. Turning it off counts any one view.",
  "comparePhotos": "Adds a side-by-side comparison of saved progress photos. Needs access to progress photos.",
  "pushRepair": "Replaces expired phone subscriptions and retries a rejected test once. Check delivery must be enabled to detect scheduled failures on return. Reconnect allows a manual repair.",
  "reminderRecovery": "Lets the server retry eligible reminder failures a limited number of times. Turning it off disables that recovery step.",
  "smartReminders": "Adds quiet hours, a one-hour snooze and a dismissible Today reminder for changes waiting to sync.",
  "ctAdaptive": "Reduces routine Tracker refreshes when data is recent and nothing is waiting to upload.",
  "programPreview": "Shows the proposed exercises and schedule before creating a program. Saving a reviewed copy has its own permission.",
  "focusMode": "Lets the lifter show one exercise at a time with controls to move between exercises.",
  "clearExercise": "Replaces Refill all with Clear all and Undo for one exercise’s unsaved weights, reps and checks. Saved sessions, notes and targets stay intact.",
  "quietWorkout": "Hides routine progression hints below the exercise controls. Target calculations continue.",
  "lastDone": "Shows the latest completed session on Today and a completion summary after saving today’s workout.",
  "trainingDay": "Uses the training weekdays in program setup to show the scheduled routine or Rest day. It does not advance the rotation.",
  "tapSet": "Master switch for one-tap set tools. The check marks and the weight and reps counter each have their own switch as well. Turning it off uses typed reps to trigger the rest timer.",
  "finishReview": "Shows skipped sets and unusual entries before saving a session. Turning it off goes straight to the usual save action.",
  "restPlus": "Remembers a running rest timer, shows the next set and offers Keep awake on supported devices.",
  "fillEmpty": "Adds Fill empty weights for one exercise without replacing weights already entered.",
  "targetGuide": "Adds an explanation of how the suggested exercise target was calculated.",
  "waveEditor": "Lets the user enter separate working weights for each wave of a compatible exercise.",
  "daySwap": "Lets the lifter substitute an exercise for this workout without rewriting the normal program.",
  "recordTypes": "Separates best weight, reps, estimated max and session volume in workout history. Uses main sets only.",
  "plateauGuide": "Looks for stalled progress across comparable build sessions and excludes easy weeks. It explains the result without changing targets.",
  "workoutUndo": "Offers Undo save for 12 seconds after saving a workout. Confirmation restores prior targets and workout order while keeping notes.",
  "fitAdaptive": "Avoids reloading workout data on return when the last refresh was less than five minutes ago. Pending uploads still take priority."
});
