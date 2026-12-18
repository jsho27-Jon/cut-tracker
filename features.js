// FitCo 2.0 | Per-account rollout. A missing module grant gives no client access.
window.FITCO_FEATURES = (() => {
  const list = [];
  function group(app, rows, opts={}) {
    for (const line of rows.trim().split('\n')) {
      const [key,...words]=line.trim().split(' ');
      list.push({app,key,label:words.join(' '),def:true,...opts});
    }
  }
  group('tracker', `
combined Combined FitCo app
nutrition Nutrition module
weight Weight and waist module
photos Progress photo module
workouts Workout module`,{def:false,adminDefault:true,core:true});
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
slowWelcome Slower logo welcome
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
reminderRecovery Bounded reminder retries
smartReminders Smart reminders
ctAdaptive Adaptive Tracker refresh`);
  group('fitness',`
programPreview New program preview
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
  return list;
})();
