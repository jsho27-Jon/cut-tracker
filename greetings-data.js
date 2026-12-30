/* Approved greeting corpus, December 25, 2026. No network access. */
(function(root){const data={
 "name": "The Fit Company greeting library",
 "version": "1.0.0",
 "made": "2026-12-25",
 "for": "Halpert integrates. Doogs checks.",
 "runtime": "Plain text only. No network and no AI when it is shown.",
 "limits": {
  "maxCharacters": 40,
  "countedWith": "an 11-letter first name in place of {name}",
  "maxEmojiPerMessage": 1
 },
 "counts": {
  "messages": 355,
  "categories": 30,
  "withName": 75,
  "withEmoji": 49
 },
 "howToChoose": [
  "Work out which categories are eligible, using only facts on the phone. If a fact is missing or uncertain, the category is not eligible.",
  "Take the eligible categories with the lowest priority number. If several share it, for example morning and weekend, put their messages in one pool.",
  "About 1 time in 4, use the next eligible priority instead, so it does not feel scripted. Never do this for birthday, new_pr or workout_completed.",
  "Shuffle the pool and go through it without repeating. Remember the shown ids on the phone, for each account. Start again only when at least three quarters of the pool has been shown, and never show the same message twice in a row.",
  "Keep one message while the person moves between tabs. Choose again when the app is opened, or after 4 hours away, or when a workout is finished.",
  "Use the name in settings, else the first word of the Google name. With no name, or a name over 11 letters that would pass 40 characters, use textWithoutName. If that is null, pick another message.",
  "The emoji is decoration: hide it from screen readers with aria-hidden.",
  "People who typed their own welcome messages keep them. The library must never replace or overwrite them."
 ],
 "never": [
  "Never claim something the log or settings do not prove.",
  "Nothing about weight, looks, calories, missed days or guilt.",
  "Never work out a birthday from another account or from Google. Only one the person typed in.",
  "Put the name on the screen as text, never as code.",
  "Never name a single muscle group as the day, such as \"chest day\". Workouts here train several."
 ],
 "eligibility": {
  "birthday": {
   "priority": 1,
   "when": "Today is the month and day the person typed in themselves. On February 28 use February 29 birthdays in years without one.",
   "needs": [
    "a birthday the person supplied in settings"
   ]
  },
  "new_pr": {
   "priority": 2,
   "when": "The app's own record check marked a record in a workout saved today. The record still stands after any fix or Undo. Show for the rest of that day only.",
   "needs": [
    "records from the workout log, the same calculation Reports uses"
   ]
  },
  "workout_completed": {
   "priority": 3,
   "when": "A workout with today's date is saved in the log and has not been undone.",
   "needs": [
    "workout log"
   ]
  },
  "welcome_back": {
   "priority": 4,
   "when": "The app was last opened on this phone 4 or more full days ago. Never mention how long, or anything missed.",
   "needs": [
    "the last-opened date kept on this phone"
   ]
  },
  "holiday_christmas": {
   "priority": 5,
   "when": "December 25, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_christmas_eve": {
   "priority": 5,
   "when": "December 24, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_halloween": {
   "priority": 5,
   "when": "October 31, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_july_4": {
   "priority": 5,
   "when": "July 4, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_juneteenth": {
   "priority": 5,
   "when": "June 19, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_labor_day": {
   "priority": 5,
   "when": "The first Monday in September, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_memorial_day": {
   "priority": 5,
   "when": "The last Monday in May, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_new_year": {
   "priority": 5,
   "when": "January 1, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_new_years_eve": {
   "priority": 5,
   "when": "December 31, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_st_patricks": {
   "priority": 5,
   "when": "March 17, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_thanksgiving": {
   "priority": 5,
   "when": "The fourth Thursday in November, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "holiday_valentines": {
   "priority": 5,
   "when": "February 14, all day. Not when the person has turned Holiday greetings off.",
   "needs": [
    "phone date",
    "the Holiday greetings choice"
   ]
  },
  "training_full": {
   "priority": 6,
   "when": "Today is a scheduled training day, today's workout is not finished, and its main sets train at least one of chest or back AND at least one of quads, hamstrings or glutes.",
   "needs": [
    "training days",
    "next workout from the program"
   ]
  },
  "rest_day": {
   "priority": 7,
   "when": "The person has set training days, today is not one of them, and no workout is logged today. Never when training days are unknown.",
   "needs": [
    "training days",
    "workout log"
   ]
  },
  "training_day": {
   "priority": 7,
   "when": "Today is a scheduled training day and today's workout is not finished.",
   "needs": [
    "training days"
   ]
  },
  "afternoon": {
   "priority": 8,
   "when": "12:00 to 4:59 pm, local time.",
   "needs": [
    "the phone's own local date and time"
   ]
  },
  "early_morning": {
   "priority": 8,
   "when": "3:00 to 6:59 am, local time.",
   "needs": [
    "the phone's own local date and time"
   ]
  },
  "evening": {
   "priority": 8,
   "when": "5:00 to 9:59 pm, local time.",
   "needs": [
    "the phone's own local date and time"
   ]
  },
  "late_night": {
   "priority": 8,
   "when": "10:00 pm to 2:59 am, local time.",
   "needs": [
    "the phone's own local date and time"
   ]
  },
  "morning": {
   "priority": 8,
   "when": "7:00 to 11:59 am, local time.",
   "needs": [
    "the phone's own local date and time"
   ]
  },
  "weekend": {
   "priority": 8,
   "when": "Saturday or Sunday.",
   "needs": [
    "phone date"
   ]
  },
  "general": {
   "priority": 9,
   "when": "Always.",
   "needs": []
  },
  "season_fall": {
   "priority": 9,
   "when": "September 22 to December 20. Only when the person's time zone is in North America. Elsewhere the seasons differ, so skip.",
   "needs": [
    "phone date and time zone"
   ]
  },
  "season_spring": {
   "priority": 9,
   "when": "March 20 to June 20. Only when the person's time zone is in North America. Elsewhere the seasons differ, so skip.",
   "needs": [
    "phone date and time zone"
   ]
  },
  "season_summer": {
   "priority": 9,
   "when": "June 21 to September 21. Only when the person's time zone is in North America. Elsewhere the seasons differ, so skip.",
   "needs": [
    "phone date and time zone"
   ]
  },
  "season_winter": {
   "priority": 9,
   "when": "December 21 to March 19. Only when the person's time zone is in North America. Elsewhere the seasons differ, so skip.",
   "needs": [
    "phone date and time zone"
   ]
  }
 },
 "messages": [
  {
   "id": "training_day-01",
   "category": "training_day",
   "text": "Lift time, {name}",
   "textWithoutName": "Lift time",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "training_day-02",
   "category": "training_day",
   "text": "What are we lifting?",
   "textWithoutName": "What are we lifting?",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-03",
   "category": "training_day",
   "text": "The bar missed you",
   "textWithoutName": "The bar missed you",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-04",
   "category": "training_day",
   "text": "Let's move some iron 🏋️",
   "textWithoutName": "Let's move some iron 🏋️",
   "usesName": false,
   "emoji": "🏋"
  },
  {
   "id": "training_day-05",
   "category": "training_day",
   "text": "Chalk up",
   "textWithoutName": "Chalk up",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-06",
   "category": "training_day",
   "text": "Ready when you are",
   "textWithoutName": "Ready when you are",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-07",
   "category": "training_day",
   "text": "Game on, {name}",
   "textWithoutName": "Game on",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "training_day-08",
   "category": "training_day",
   "text": "Warm up, then show up",
   "textWithoutName": "Warm up, then show up",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-09",
   "category": "training_day",
   "text": "Today has a workout in it",
   "textWithoutName": "Today has a workout in it",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-10",
   "category": "training_day",
   "text": "Big plans?",
   "textWithoutName": "Big plans?",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-11",
   "category": "training_day",
   "text": "Your rack is waiting",
   "textWithoutName": "Your rack is waiting",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-12",
   "category": "training_day",
   "text": "Lace up 👟",
   "textWithoutName": "Lace up 👟",
   "usesName": false,
   "emoji": "👟"
  },
  {
   "id": "training_day-13",
   "category": "training_day",
   "text": "One set at a time, {name}",
   "textWithoutName": "One set at a time",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "training_day-14",
   "category": "training_day",
   "text": "Press play on today",
   "textWithoutName": "Press play on today",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_day-15",
   "category": "training_day",
   "text": "Gym o'clock ⏰",
   "textWithoutName": "Gym o'clock ⏰",
   "usesName": false,
   "emoji": "⏰"
  },
  {
   "id": "training_full-01",
   "category": "training_full",
   "text": "Full body, {name}",
   "textWithoutName": "Full body",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "training_full-02",
   "category": "training_full",
   "text": "A little of everything today",
   "textWithoutName": "A little of everything today",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "training_full-03",
   "category": "training_full",
   "text": "The whole crew's working 🎶",
   "textWithoutName": "The whole crew's working 🎶",
   "usesName": false,
   "emoji": "🎶"
  },
  {
   "id": "training_full-04",
   "category": "training_full",
   "text": "Head to toe today",
   "textWithoutName": "Head to toe today",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-01",
   "category": "workout_completed",
   "text": "Done and logged, {name} ✅",
   "textWithoutName": "Done and logged ✅",
   "usesName": true,
   "emoji": "✅"
  },
  {
   "id": "workout_completed-02",
   "category": "workout_completed",
   "text": "That's a wrap, {name}",
   "textWithoutName": "That's a wrap",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "workout_completed-03",
   "category": "workout_completed",
   "text": "Work's in the book",
   "textWithoutName": "Work's in the book",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-04",
   "category": "workout_completed",
   "text": "Session saved",
   "textWithoutName": "Session saved",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-05",
   "category": "workout_completed",
   "text": "Workout: handled",
   "textWithoutName": "Workout: handled",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-06",
   "category": "workout_completed",
   "text": "Nice work today, {name}",
   "textWithoutName": "Nice work today",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "workout_completed-07",
   "category": "workout_completed",
   "text": "Bar's back on the rack",
   "textWithoutName": "Bar's back on the rack",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-08",
   "category": "workout_completed",
   "text": "Logged it. Love it.",
   "textWithoutName": "Logged it. Love it.",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-09",
   "category": "workout_completed",
   "text": "Another one in the log 📓",
   "textWithoutName": "Another one in the log 📓",
   "usesName": false,
   "emoji": "📓"
  },
  {
   "id": "workout_completed-10",
   "category": "workout_completed",
   "text": "You showed up, {name}",
   "textWithoutName": "You showed up",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "workout_completed-11",
   "category": "workout_completed",
   "text": "Checked off",
   "textWithoutName": "Checked off",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "workout_completed-12",
   "category": "workout_completed",
   "text": "Clocked out of the gym 🕶️",
   "textWithoutName": "Clocked out of the gym 🕶️",
   "usesName": false,
   "emoji": "🕶"
  },
  {
   "id": "rest_day-01",
   "category": "rest_day",
   "text": "Rest day, {name} 😴",
   "textWithoutName": "Rest day 😴",
   "usesName": true,
   "emoji": "😴"
  },
  {
   "id": "rest_day-02",
   "category": "rest_day",
   "text": "Nothing to lift today",
   "textWithoutName": "Nothing to lift today",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "rest_day-03",
   "category": "rest_day",
   "text": "Growing counts too, {name}",
   "textWithoutName": "Growing counts too",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "rest_day-04",
   "category": "rest_day",
   "text": "Feet up",
   "textWithoutName": "Feet up",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "rest_day-05",
   "category": "rest_day",
   "text": "Recovery mode, {name}",
   "textWithoutName": "Recovery mode",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "rest_day-06",
   "category": "rest_day",
   "text": "The weights can wait",
   "textWithoutName": "The weights can wait",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "rest_day-07",
   "category": "rest_day",
   "text": "Couch day. Enjoy it 🛋️",
   "textWithoutName": "Couch day. Enjoy it 🛋️",
   "usesName": false,
   "emoji": "🛋"
  },
  {
   "id": "rest_day-08",
   "category": "rest_day",
   "text": "Take it easy, {name}",
   "textWithoutName": "Take it easy",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "rest_day-09",
   "category": "rest_day",
   "text": "Day off from the bar",
   "textWithoutName": "Day off from the bar",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "rest_day-10",
   "category": "rest_day",
   "text": "Rest is on the plan, {name}",
   "textWithoutName": "Rest is on the plan",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "rest_day-11",
   "category": "rest_day",
   "text": "Your gym bag gets a nap",
   "textWithoutName": "Your gym bag gets a nap",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "rest_day-12",
   "category": "rest_day",
   "text": "Stretch, stroll, snooze",
   "textWithoutName": "Stretch, stroll, snooze",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "new_pr-01",
   "category": "new_pr",
   "text": "New record, {name}! 🏆",
   "textWithoutName": "New record! 🏆",
   "usesName": true,
   "emoji": "🏆"
  },
  {
   "id": "new_pr-02",
   "category": "new_pr",
   "text": "That one's a record",
   "textWithoutName": "That one's a record",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "new_pr-03",
   "category": "new_pr",
   "text": "PR in the book",
   "textWithoutName": "PR in the book",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "new_pr-04",
   "category": "new_pr",
   "text": "Records fall. Yours just did.",
   "textWithoutName": "Records fall. Yours just did.",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "new_pr-05",
   "category": "new_pr",
   "text": "Ring the bell, {name} 🔔",
   "textWithoutName": "Ring the bell 🔔",
   "usesName": true,
   "emoji": "🔔"
  },
  {
   "id": "new_pr-06",
   "category": "new_pr",
   "text": "New best, {name}",
   "textWithoutName": "New best",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "new_pr-07",
   "category": "new_pr",
   "text": "History, updated",
   "textWithoutName": "History, updated",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "new_pr-08",
   "category": "new_pr",
   "text": "You vs. old you: you won 🥇",
   "textWithoutName": "You vs. old you: you won 🥇",
   "usesName": false,
   "emoji": "🥇"
  },
  {
   "id": "welcome_back-01",
   "category": "welcome_back",
   "text": "Good to see you, {name} 👋",
   "textWithoutName": "Good to see you 👋",
   "usesName": true,
   "emoji": "👋"
  },
  {
   "id": "welcome_back-02",
   "category": "welcome_back",
   "text": "Back for more?",
   "textWithoutName": "Back for more?",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "welcome_back-03",
   "category": "welcome_back",
   "text": "Hey, {name}. Pick up anywhere",
   "textWithoutName": "Hey. Pick up anywhere",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "welcome_back-04",
   "category": "welcome_back",
   "text": "Right where you left it",
   "textWithoutName": "Right where you left it",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "welcome_back-05",
   "category": "welcome_back",
   "text": "Welcome back, {name}",
   "textWithoutName": "Welcome back",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "welcome_back-06",
   "category": "welcome_back",
   "text": "The door's always open 🚪",
   "textWithoutName": "The door's always open 🚪",
   "usesName": false,
   "emoji": "🚪"
  },
  {
   "id": "welcome_back-07",
   "category": "welcome_back",
   "text": "There you are, {name}",
   "textWithoutName": "There you are",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "welcome_back-08",
   "category": "welcome_back",
   "text": "Let's ease back in, {name}",
   "textWithoutName": "Let's ease back in",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "early_morning-01",
   "category": "early_morning",
   "text": "Up before the sun, {name} 🌅",
   "textWithoutName": "Up before the sun 🌅",
   "usesName": true,
   "emoji": "🌅"
  },
  {
   "id": "early_morning-02",
   "category": "early_morning",
   "text": "Early one today",
   "textWithoutName": "Early one today",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "early_morning-03",
   "category": "early_morning",
   "text": "The birds aren't up yet",
   "textWithoutName": "The birds aren't up yet",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "early_morning-04",
   "category": "early_morning",
   "text": "Quiet hours, {name}",
   "textWithoutName": "Quiet hours",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "early_morning-05",
   "category": "early_morning",
   "text": "You and the sunrise 🌄",
   "textWithoutName": "You and the sunrise 🌄",
   "usesName": false,
   "emoji": "🌄"
  },
  {
   "id": "early_morning-06",
   "category": "early_morning",
   "text": "Dawn patrol 🐓",
   "textWithoutName": "Dawn patrol 🐓",
   "usesName": false,
   "emoji": "🐓"
  },
  {
   "id": "morning-01",
   "category": "morning",
   "text": "Morning, {name} ☀️",
   "textWithoutName": "Morning ☀️",
   "usesName": true,
   "emoji": "☀"
  },
  {
   "id": "morning-02",
   "category": "morning",
   "text": "Rise and shine, {name}",
   "textWithoutName": "Rise and shine",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "morning-03",
   "category": "morning",
   "text": "Coffee first? ☕",
   "textWithoutName": "Coffee first? ☕",
   "usesName": false,
   "emoji": "☕"
  },
  {
   "id": "morning-04",
   "category": "morning",
   "text": "Fresh day",
   "textWithoutName": "Fresh day",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "morning-05",
   "category": "morning",
   "text": "Good morning, {name}",
   "textWithoutName": "Good morning",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "morning-06",
   "category": "morning",
   "text": "New day, clean slate",
   "textWithoutName": "New day, clean slate",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "afternoon-01",
   "category": "afternoon",
   "text": "Afternoon, {name}",
   "textWithoutName": "Afternoon",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "afternoon-02",
   "category": "afternoon",
   "text": "Halfway through the day",
   "textWithoutName": "Halfway through the day",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "afternoon-03",
   "category": "afternoon",
   "text": "Hey there, {name}",
   "textWithoutName": "Hey there",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "afternoon-04",
   "category": "afternoon",
   "text": "Midday check-in",
   "textWithoutName": "Midday check-in",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "afternoon-05",
   "category": "afternoon",
   "text": "Lunch break or gym break? 🥪",
   "textWithoutName": "Lunch break or gym break? 🥪",
   "usesName": false,
   "emoji": "🥪"
  },
  {
   "id": "afternoon-06",
   "category": "afternoon",
   "text": "How's the day going, {name}?",
   "textWithoutName": "How's the day going?",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "evening-01",
   "category": "evening",
   "text": "Evening, {name} 🌆",
   "textWithoutName": "Evening 🌆",
   "usesName": true,
   "emoji": "🌆"
  },
  {
   "id": "evening-02",
   "category": "evening",
   "text": "Good evening, {name}",
   "textWithoutName": "Good evening",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "evening-03",
   "category": "evening",
   "text": "Winding down?",
   "textWithoutName": "Winding down?",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "evening-04",
   "category": "evening",
   "text": "Day's nearly done",
   "textWithoutName": "Day's nearly done",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "evening-05",
   "category": "evening",
   "text": "Evening shift, {name}",
   "textWithoutName": "Evening shift",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "evening-06",
   "category": "evening",
   "text": "Sunset check-in 🌇",
   "textWithoutName": "Sunset check-in 🌇",
   "usesName": false,
   "emoji": "🌇"
  },
  {
   "id": "late_night-01",
   "category": "late_night",
   "text": "Still up, {name}? 🌙",
   "textWithoutName": "Still up? 🌙",
   "usesName": true,
   "emoji": "🌙"
  },
  {
   "id": "late_night-02",
   "category": "late_night",
   "text": "Night owl, {name}",
   "textWithoutName": "Night owl",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "late_night-03",
   "category": "late_night",
   "text": "Late one, {name}",
   "textWithoutName": "Late one",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "late_night-04",
   "category": "late_night",
   "text": "The moon says hi",
   "textWithoutName": "The moon says hi",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "late_night-05",
   "category": "late_night",
   "text": "Burning the midnight oil 🦉",
   "textWithoutName": "Burning the midnight oil 🦉",
   "usesName": false,
   "emoji": "🦉"
  },
  {
   "id": "late_night-06",
   "category": "late_night",
   "text": "Quiet out there",
   "textWithoutName": "Quiet out there",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "weekend-01",
   "category": "weekend",
   "text": "Happy weekend, {name}",
   "textWithoutName": "Happy weekend",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "weekend-02",
   "category": "weekend",
   "text": "Weekend. Finally. 🙌",
   "textWithoutName": "Weekend. Finally. 🙌",
   "usesName": false,
   "emoji": "🙌"
  },
  {
   "id": "weekend-03",
   "category": "weekend",
   "text": "Weekend mode, {name}",
   "textWithoutName": "Weekend mode",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "weekend-04",
   "category": "weekend",
   "text": "It's the weekend, {name} 🎉",
   "textWithoutName": "It's the weekend 🎉",
   "usesName": true,
   "emoji": "🎉"
  },
  {
   "id": "weekend-05",
   "category": "weekend",
   "text": "Weekend, meet {name}",
   "textWithoutName": null,
   "usesName": true,
   "emoji": null
  },
  {
   "id": "weekend-06",
   "category": "weekend",
   "text": "Weekend rules apply",
   "textWithoutName": "Weekend rules apply",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "holiday_new_year-01",
   "category": "holiday_new_year",
   "text": "Happy New Year, {name} 🎆",
   "textWithoutName": "Happy New Year 🎆",
   "usesName": true,
   "emoji": "🎆"
  },
  {
   "id": "holiday_new_year-02",
   "category": "holiday_new_year",
   "text": "New year, same crew",
   "textWithoutName": "New year, same crew",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "holiday_new_year-03",
   "category": "holiday_new_year",
   "text": "Hello, new year",
   "textWithoutName": "Hello, new year",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "holiday_valentines-01",
   "category": "holiday_valentines",
   "text": "Happy Valentine's, {name} ❤️",
   "textWithoutName": "Happy Valentine's ❤️",
   "usesName": true,
   "emoji": "❤"
  },
  {
   "id": "holiday_valentines-02",
   "category": "holiday_valentines",
   "text": "Love is in the log",
   "textWithoutName": "Love is in the log",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "holiday_st_patricks-01",
   "category": "holiday_st_patricks",
   "text": "Happy St. Patrick's, {name} 🍀",
   "textWithoutName": "Happy St. Patrick's 🍀",
   "usesName": true,
   "emoji": "🍀"
  },
  {
   "id": "holiday_st_patricks-02",
   "category": "holiday_st_patricks",
   "text": "Feeling lucky, {name}?",
   "textWithoutName": "Feeling lucky?",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_memorial_day-01",
   "category": "holiday_memorial_day",
   "text": "Memorial Day. Remembering today.",
   "textWithoutName": "Memorial Day. Remembering today.",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "holiday_juneteenth-01",
   "category": "holiday_juneteenth",
   "text": "Happy Juneteenth, {name}",
   "textWithoutName": "Happy Juneteenth",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_july_4-01",
   "category": "holiday_july_4",
   "text": "Happy Fourth, {name} 🎇",
   "textWithoutName": "Happy Fourth 🎇",
   "usesName": true,
   "emoji": "🎇"
  },
  {
   "id": "holiday_july_4-02",
   "category": "holiday_july_4",
   "text": "Fireworks later, {name}?",
   "textWithoutName": "Fireworks later?",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_labor_day-01",
   "category": "holiday_labor_day",
   "text": "Happy Labor Day, {name}",
   "textWithoutName": "Happy Labor Day",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_labor_day-02",
   "category": "holiday_labor_day",
   "text": "A day off from the labor",
   "textWithoutName": "A day off from the labor",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "holiday_halloween-01",
   "category": "holiday_halloween",
   "text": "Happy Halloween, {name} 🎃",
   "textWithoutName": "Happy Halloween 🎃",
   "usesName": true,
   "emoji": "🎃"
  },
  {
   "id": "holiday_halloween-02",
   "category": "holiday_halloween",
   "text": "Boo, {name}",
   "textWithoutName": "Boo",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_halloween-03",
   "category": "holiday_halloween",
   "text": "Skeletons need muscles too 💀",
   "textWithoutName": "Skeletons need muscles too 💀",
   "usesName": false,
   "emoji": "💀"
  },
  {
   "id": "holiday_thanksgiving-01",
   "category": "holiday_thanksgiving",
   "text": "Happy Thanksgiving, {name} 🦃",
   "textWithoutName": "Happy Thanksgiving 🦃",
   "usesName": true,
   "emoji": "🦃"
  },
  {
   "id": "holiday_thanksgiving-02",
   "category": "holiday_thanksgiving",
   "text": "Thankful for you, {name}",
   "textWithoutName": "Thankful for you",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_christmas_eve-01",
   "category": "holiday_christmas_eve",
   "text": "Merry Christmas Eve, {name}",
   "textWithoutName": "Merry Christmas Eve",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_christmas_eve-02",
   "category": "holiday_christmas_eve",
   "text": "The night before the presents 🎁",
   "textWithoutName": "The night before the presents 🎁",
   "usesName": false,
   "emoji": "🎁"
  },
  {
   "id": "holiday_christmas-01",
   "category": "holiday_christmas",
   "text": "Merry Christmas, {name} 🎄",
   "textWithoutName": "Merry Christmas 🎄",
   "usesName": true,
   "emoji": "🎄"
  },
  {
   "id": "holiday_christmas-02",
   "category": "holiday_christmas",
   "text": "Ho ho hello, {name}",
   "textWithoutName": "Ho ho hello",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_new_years_eve-01",
   "category": "holiday_new_years_eve",
   "text": "Happy New Year's Eve, {name}",
   "textWithoutName": "Happy New Year's Eve",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "holiday_new_years_eve-02",
   "category": "holiday_new_years_eve",
   "text": "Last page of the year 🥂",
   "textWithoutName": "Last page of the year 🥂",
   "usesName": false,
   "emoji": "🥂"
  },
  {
   "id": "birthday-01",
   "category": "birthday",
   "text": "Happy birthday, {name} 🎂",
   "textWithoutName": "Happy birthday 🎂",
   "usesName": true,
   "emoji": "🎂"
  },
  {
   "id": "birthday-02",
   "category": "birthday",
   "text": "It's your day, {name}",
   "textWithoutName": "It's your day",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "birthday-03",
   "category": "birthday",
   "text": "Birthday crew reporting, {name} 🎈",
   "textWithoutName": "Birthday crew reporting 🎈",
   "usesName": true,
   "emoji": "🎈"
  },
  {
   "id": "birthday-04",
   "category": "birthday",
   "text": "Make a wish, {name}",
   "textWithoutName": "Make a wish",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "birthday-05",
   "category": "birthday",
   "text": "Big day, {name} 🎁",
   "textWithoutName": "Big day 🎁",
   "usesName": true,
   "emoji": "🎁"
  },
  {
   "id": "season_spring-01",
   "category": "season_spring",
   "text": "Spring's here, {name} 🌱",
   "textWithoutName": "Spring's here 🌱",
   "usesName": true,
   "emoji": "🌱"
  },
  {
   "id": "season_spring-02",
   "category": "season_spring",
   "text": "Open a window",
   "textWithoutName": "Open a window",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "season_spring-03",
   "category": "season_spring",
   "text": "Fresh air, fresh start",
   "textWithoutName": "Fresh air, fresh start",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "season_spring-04",
   "category": "season_spring",
   "text": "Spring in your step, {name}?",
   "textWithoutName": "Spring in your step?",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "season_summer-01",
   "category": "season_summer",
   "text": "Hello, summer ☀️",
   "textWithoutName": "Hello, summer ☀️",
   "usesName": false,
   "emoji": "☀"
  },
  {
   "id": "season_summer-02",
   "category": "season_summer",
   "text": "Long days, {name}",
   "textWithoutName": "Long days",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "season_summer-03",
   "category": "season_summer",
   "text": "Water bottle season, {name}",
   "textWithoutName": "Water bottle season",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "season_summer-04",
   "category": "season_summer",
   "text": "Summer's on, {name} 🕶️",
   "textWithoutName": "Summer's on 🕶️",
   "usesName": true,
   "emoji": "🕶"
  },
  {
   "id": "season_fall-01",
   "category": "season_fall",
   "text": "Hoodie season, {name} 🍂",
   "textWithoutName": "Hoodie season 🍂",
   "usesName": true,
   "emoji": "🍂"
  },
  {
   "id": "season_fall-02",
   "category": "season_fall",
   "text": "Crisp out there",
   "textWithoutName": "Crisp out there",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "season_fall-03",
   "category": "season_fall",
   "text": "Hello, fall",
   "textWithoutName": "Hello, fall",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "season_fall-04",
   "category": "season_fall",
   "text": "Leaves down, bars up 🍁",
   "textWithoutName": "Leaves down, bars up 🍁",
   "usesName": false,
   "emoji": "🍁"
  },
  {
   "id": "season_winter-01",
   "category": "season_winter",
   "text": "Bundle up, {name} ❄️",
   "textWithoutName": "Bundle up ❄️",
   "usesName": true,
   "emoji": "❄"
  },
  {
   "id": "season_winter-02",
   "category": "season_winter",
   "text": "Warm up twice today",
   "textWithoutName": "Warm up twice today",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "season_winter-03",
   "category": "season_winter",
   "text": "Cold out, warm in here",
   "textWithoutName": "Cold out, warm in here",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "season_winter-04",
   "category": "season_winter",
   "text": "Winter crew, {name} 🧣",
   "textWithoutName": "Winter crew 🧣",
   "usesName": true,
   "emoji": "🧣"
  },
  {
   "id": "general-01",
   "category": "general",
   "text": "Hey, {name}",
   "textWithoutName": "Hey",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "general-02",
   "category": "general",
   "text": "Good to see you",
   "textWithoutName": "Good to see you",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "general-03",
   "category": "general",
   "text": "What's the plan, {name}?",
   "textWithoutName": "What's the plan?",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "general-04",
   "category": "general",
   "text": "Look who's here 👀",
   "textWithoutName": "Look who's here 👀",
   "usesName": false,
   "emoji": "👀"
  },
  {
   "id": "general-05",
   "category": "general",
   "text": "Hi, {name}. Let's go",
   "textWithoutName": "Hi. Let's go",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "general-06",
   "category": "general",
   "text": "Ready to roll?",
   "textWithoutName": "Ready to roll?",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "general-07",
   "category": "general",
   "text": "Your day, your pace",
   "textWithoutName": "Your day, your pace",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "general-08",
   "category": "general",
   "text": "Here we go, {name} 🚀",
   "textWithoutName": "Here we go 🚀",
   "usesName": true,
   "emoji": "🚀"
  },
  {
   "id": "general-09",
   "category": "general",
   "text": "Hello again",
   "textWithoutName": "Hello again",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "general-10",
   "category": "general",
   "text": "Pull up a bench",
   "textWithoutName": "Pull up a bench",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "general-11",
   "category": "general",
   "text": "Let's get into it, {name}",
   "textWithoutName": "Let's get into it",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "general-12",
   "category": "general",
   "text": "All set when you are, {name}",
   "textWithoutName": "All set when you are",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "general-13",
   "category": "general",
   "text": "Right on time",
   "textWithoutName": "Right on time",
   "usesName": false,
   "emoji": null
  },
  {
   "id": "general-14",
   "category": "general",
   "text": "Back at it, {name}",
   "textWithoutName": "Back at it",
   "usesName": true,
   "emoji": null
  },
  {
   "id": "general-15",
   "category": "general",
   "text": "Tiny wins count 🙌",
   "textWithoutName": "Tiny wins count 🙌",
   "usesName": false,
   "emoji": "🙌"
  }
 ,{"id":"exp-training_day-01","category":"training_day","text":"Today's plan is ready","textWithoutName":"Today's plan is ready","usesName":false,"emoji":null},
{"id":"exp-training_day-02","category":"training_day","text":"A session awaits","textWithoutName":"A session awaits","usesName":false,"emoji":null},
{"id":"exp-training_day-03","category":"training_day","text":"Follow the next set on your plan","textWithoutName":"Follow the next set on your plan","usesName":false,"emoji":null},
{"id":"exp-training_day-04","category":"training_day","text":"Find your training rhythm","textWithoutName":"Find your training rhythm","usesName":false,"emoji":null},
{"id":"exp-training_day-05","category":"training_day","text":"Choose your starting point","textWithoutName":"Choose your starting point","usesName":false,"emoji":null},
{"id":"exp-training_day-06","category":"training_day","text":"Your program is on deck","textWithoutName":"Your program is on deck","usesName":false,"emoji":null},
{"id":"exp-training_day-07","category":"training_day","text":"Time for your training plan","textWithoutName":"Time for your training plan","usesName":false,"emoji":null},
{"id":"exp-training_day-08","category":"training_day","text":"Set up, then settle in","textWithoutName":"Set up, then settle in","usesName":false,"emoji":null},
{"id":"exp-training_day-09","category":"training_day","text":"The next set is yours","textWithoutName":"The next set is yours","usesName":false,"emoji":null},
{"id":"exp-training_day-10","category":"training_day","text":"Pick up where you planned","textWithoutName":"Pick up where you planned","usesName":false,"emoji":null},
{"id":"exp-training_day-11","category":"training_day","text":"Make room for a session","textWithoutName":"Make room for a session","usesName":false,"emoji":null},
{"id":"exp-training_day-12","category":"training_day","text":"Your workout is lined up","textWithoutName":"Your workout is lined up","usesName":false,"emoji":null},
{"id":"exp-training_day-13","category":"training_day","text":"Let's open the workout","textWithoutName":"Let's open the workout","usesName":false,"emoji":null},
{"id":"exp-training_day-14","category":"training_day","text":"A little training time","textWithoutName":"A little training time","usesName":false,"emoji":null},
{"id":"exp-training_day-15","category":"training_day","text":"Plan, set, repeat","textWithoutName":"Plan, set, repeat","usesName":false,"emoji":null},
{"id":"exp-training_day-16","category":"training_day","text":"Meet today's program","textWithoutName":"Meet today's program","usesName":false,"emoji":null},
{"id":"exp-training_day-17","category":"training_day","text":"Take it rep by rep","textWithoutName":"Take it rep by rep","usesName":false,"emoji":null},
{"id":"exp-training_day-18","category":"training_day","text":"Your session, your pace","textWithoutName":"Your session, your pace","usesName":false,"emoji":null},
{"id":"exp-training_day-19","category":"training_day","text":"Start with a warm-up","textWithoutName":"Start with a warm-up","usesName":false,"emoji":null},
{"id":"exp-training_day-20","category":"training_day","text":"Let's get the log open","textWithoutName":"Let's get the log open","usesName":false,"emoji":null},
{"id":"exp-training_day-21","category":"training_day","text":"Pick a comfortable starting load","textWithoutName":"Pick a comfortable starting load","usesName":false,"emoji":null},
{"id":"exp-training_day-22","category":"training_day","text":"Set the tempo for today","textWithoutName":"Set the tempo for today","usesName":false,"emoji":null},
{"id":"exp-training_day-23","category":"training_day","text":"Bring your own pace","textWithoutName":"Bring your own pace","usesName":false,"emoji":null},
{"id":"exp-training_day-24","category":"training_day","text":"The weights can wait a minute","textWithoutName":"The weights can wait a minute","usesName":false,"emoji":null},
{"id":"exp-training_day-25","category":"training_day","text":"Training is on the calendar","textWithoutName":"Training is on the calendar","usesName":false,"emoji":null},
{"id":"exp-training_day-26","category":"training_day","text":"Get your setup just right","textWithoutName":"Get your setup just right","usesName":false,"emoji":null},
{"id":"exp-training_day-27","category":"training_day","text":"A session to make your own","textWithoutName":"A session to make your own","usesName":false,"emoji":null},
{"id":"exp-training_day-28","category":"training_day","text":"Today's sets are waiting","textWithoutName":"Today's sets are waiting","usesName":false,"emoji":null},
{"id":"exp-training_day-29","category":"training_day","text":"Let's see what's scheduled","textWithoutName":"Let's see what's scheduled","usesName":false,"emoji":null},
{"id":"exp-training_day-30","category":"training_day","text":"Time to check your routine","textWithoutName":"Time to check your routine","usesName":false,"emoji":null},
{"id":"exp-rest_day-01","category":"rest_day","text":"A day away from the weights","textWithoutName":"A day away from the weights","usesName":false,"emoji":null},
{"id":"exp-rest_day-02","category":"rest_day","text":"A break in the schedule","textWithoutName":"A break in the schedule","usesName":false,"emoji":null},
{"id":"exp-rest_day-03","category":"rest_day","text":"Nothing on the lifting calendar","textWithoutName":"Nothing on the lifting calendar","usesName":false,"emoji":null},
{"id":"exp-rest_day-04","category":"rest_day","text":"Rest is on today's plan","textWithoutName":"Rest is on today's plan","usesName":false,"emoji":null},
{"id":"exp-rest_day-05","category":"rest_day","text":"A quieter day on the schedule","textWithoutName":"A quieter day on the schedule","usesName":false,"emoji":null},
{"id":"exp-rest_day-06","category":"rest_day","text":"Take today at your own pace","textWithoutName":"Take today at your own pace","usesName":false,"emoji":null},
{"id":"exp-rest_day-07","category":"rest_day","text":"The gym can wait","textWithoutName":"The gym can wait","usesName":false,"emoji":null},
{"id":"exp-rest_day-08","category":"rest_day","text":"Room for a little downtime","textWithoutName":"Room for a little downtime","usesName":false,"emoji":null},
{"id":"exp-rest_day-09","category":"rest_day","text":"No lifting on the plan today","textWithoutName":"No lifting on the plan today","usesName":false,"emoji":null},
{"id":"exp-rest_day-10","category":"rest_day","text":"A pause between sessions","textWithoutName":"A pause between sessions","usesName":false,"emoji":null},
{"id":"exp-rest_day-11","category":"rest_day","text":"Today's agenda: your choice","textWithoutName":"Today's agenda: your choice","usesName":false,"emoji":null},
{"id":"exp-rest_day-12","category":"rest_day","text":"A little breathing room","textWithoutName":"A little breathing room","usesName":false,"emoji":null},
{"id":"exp-rest_day-13","category":"rest_day","text":"An open spot in your schedule","textWithoutName":"An open spot in your schedule","usesName":false,"emoji":null},
{"id":"exp-rest_day-14","category":"rest_day","text":"A day without scheduled sets","textWithoutName":"A day without scheduled sets","usesName":false,"emoji":null},
{"id":"exp-rest_day-15","category":"rest_day","text":"Enjoy the gap between workouts","textWithoutName":"Enjoy the gap between workouts","usesName":false,"emoji":null},
{"id":"exp-rest_day-16","category":"rest_day","text":"A change of pace today","textWithoutName":"A change of pace today","usesName":false,"emoji":null},
{"id":"exp-rest_day-17","category":"rest_day","text":"The routine has a pause","textWithoutName":"The routine has a pause","usesName":false,"emoji":null},
{"id":"exp-rest_day-18","category":"rest_day","text":"A day to keep things simple","textWithoutName":"A day to keep things simple","usesName":false,"emoji":null},
{"id":"exp-rest_day-19","category":"rest_day","text":"Time away from the rack","textWithoutName":"Time away from the rack","usesName":false,"emoji":null},
{"id":"exp-rest_day-20","category":"rest_day","text":"Your next session can wait","textWithoutName":"Your next session can wait","usesName":false,"emoji":null},
{"id":"exp-rest_day-21","category":"rest_day","text":"No scheduled reps today","textWithoutName":"No scheduled reps today","usesName":false,"emoji":null},
{"id":"exp-rest_day-22","category":"rest_day","text":"The calendar says rest","textWithoutName":"The calendar says rest","usesName":false,"emoji":null},
{"id":"exp-rest_day-23","category":"rest_day","text":"Keep today low-key","textWithoutName":"Keep today low-key","usesName":false,"emoji":null},
{"id":"exp-rest_day-24","category":"rest_day","text":"An easygoing day awaits","textWithoutName":"An easygoing day awaits","usesName":false,"emoji":null},
{"id":"exp-rest_day-25","category":"rest_day","text":"A day off the training plan","textWithoutName":"A day off the training plan","usesName":false,"emoji":null},
{"id":"exp-workout_completed-01","category":"workout_completed","text":"Today's session is recorded","textWithoutName":"Today's session is recorded","usesName":false,"emoji":null},
{"id":"exp-workout_completed-02","category":"workout_completed","text":"That session is in the books","textWithoutName":"That session is in the books","usesName":false,"emoji":null},
{"id":"exp-workout_completed-03","category":"workout_completed","text":"Your training log is updated","textWithoutName":"Your training log is updated","usesName":false,"emoji":null},
{"id":"exp-workout_completed-04","category":"workout_completed","text":"Today's workout is accounted for","textWithoutName":"Today's workout is accounted for","usesName":false,"emoji":null},
{"id":"exp-workout_completed-05","category":"workout_completed","text":"The session is saved","textWithoutName":"The session is saved","usesName":false,"emoji":null},
{"id":"exp-workout_completed-06","category":"workout_completed","text":"Workout entry complete","textWithoutName":"Workout entry complete","usesName":false,"emoji":null},
{"id":"exp-workout_completed-07","category":"workout_completed","text":"Your sets are on record","textWithoutName":"Your sets are on record","usesName":false,"emoji":null},
{"id":"exp-workout_completed-08","category":"workout_completed","text":"One more session in the log","textWithoutName":"One more session in the log","usesName":false,"emoji":null},
{"id":"exp-workout_completed-09","category":"workout_completed","text":"Today's session made the log","textWithoutName":"Today's session made the log","usesName":false,"emoji":null},
{"id":"exp-workout_completed-10","category":"workout_completed","text":"Your workout has a home in the log","textWithoutName":"Your workout has a home in the log","usesName":false,"emoji":null},
{"id":"exp-workout_completed-11","category":"workout_completed","text":"That session is marked complete","textWithoutName":"That session is marked complete","usesName":false,"emoji":null},
{"id":"exp-workout_completed-12","category":"workout_completed","text":"Training entry saved for today","textWithoutName":"Training entry saved for today","usesName":false,"emoji":null},
{"id":"exp-workout_completed-13","category":"workout_completed","text":"Your recorded work is here","textWithoutName":"Your recorded work is here","usesName":false,"emoji":null},
{"id":"exp-workout_completed-14","category":"workout_completed","text":"The workout record is in place","textWithoutName":"The workout record is in place","usesName":false,"emoji":null},
{"id":"exp-workout_completed-15","category":"workout_completed","text":"Today's logged sets are in","textWithoutName":"Today's logged sets are in","usesName":false,"emoji":null},
{"id":"exp-workout_completed-16","category":"workout_completed","text":"Session recorded. Nicely done.","textWithoutName":"Session recorded. Nicely done.","usesName":false,"emoji":null},
{"id":"exp-workout_completed-17","category":"workout_completed","text":"A completed session to look back on","textWithoutName":"A completed session to look back on","usesName":false,"emoji":null},
{"id":"exp-workout_completed-18","category":"workout_completed","text":"Your workout is checked off","textWithoutName":"Your workout is checked off","usesName":false,"emoji":null},
{"id":"exp-workout_completed-19","category":"workout_completed","text":"The log has today's session","textWithoutName":"The log has today's session","usesName":false,"emoji":null},
{"id":"exp-workout_completed-20","category":"workout_completed","text":"The session has its place","textWithoutName":"The session has its place","usesName":false,"emoji":null},
{"id":"exp-workout_completed-21","category":"workout_completed","text":"Your training entry is complete","textWithoutName":"Your training entry is complete","usesName":false,"emoji":null},
{"id":"exp-workout_completed-22","category":"workout_completed","text":"A workout on today's record","textWithoutName":"A workout on today's record","usesName":false,"emoji":null},
{"id":"exp-workout_completed-23","category":"workout_completed","text":"That's a session logged","textWithoutName":"That's a session logged","usesName":false,"emoji":null},
{"id":"exp-workout_completed-24","category":"workout_completed","text":"Today's workout entry is complete","textWithoutName":"Today's workout entry is complete","usesName":false,"emoji":null},
{"id":"exp-workout_completed-25","category":"workout_completed","text":"Session logged. Enjoy your day.","textWithoutName":"Session logged. Enjoy your day.","usesName":false,"emoji":null},
{"id":"exp-new_pr-01","category":"new_pr","text":"A personal record is on the log","textWithoutName":"A personal record is on the log","usesName":false,"emoji":null},
{"id":"exp-new_pr-02","category":"new_pr","text":"A confirmed PR for today","textWithoutName":"A confirmed PR for today","usesName":false,"emoji":null},
{"id":"exp-new_pr-03","category":"new_pr","text":"Today's PR is in the books","textWithoutName":"Today's PR is in the books","usesName":false,"emoji":null},
{"id":"exp-new_pr-04","category":"new_pr","text":"A new mark in your training log","textWithoutName":"A new mark in your training log","usesName":false,"emoji":null},
{"id":"exp-new_pr-05","category":"new_pr","text":"Your record just got an update","textWithoutName":"Your record just got an update","usesName":false,"emoji":null},
{"id":"exp-new_pr-06","category":"new_pr","text":"A milestone made the record","textWithoutName":"A milestone made the record","usesName":false,"emoji":null},
{"id":"exp-new_pr-07","category":"new_pr","text":"The log confirms a new PR","textWithoutName":"The log confirms a new PR","usesName":false,"emoji":null},
{"id":"exp-new_pr-08","category":"new_pr","text":"A new personal mark, recorded","textWithoutName":"A new personal mark, recorded","usesName":false,"emoji":null},
{"id":"exp-new_pr-09","category":"new_pr","text":"That PR is on record","textWithoutName":"That PR is on record","usesName":false,"emoji":null},
{"id":"exp-new_pr-10","category":"new_pr","text":"A record worth noticing","textWithoutName":"A record worth noticing","usesName":false,"emoji":null},
{"id":"exp-new_pr-11","category":"new_pr","text":"Today's log holds a new PR","textWithoutName":"Today's log holds a new PR","usesName":false,"emoji":null},
{"id":"exp-new_pr-12","category":"new_pr","text":"Your personal best is recorded","textWithoutName":"Your personal best is recorded","usesName":false,"emoji":null},
{"id":"exp-new_pr-13","category":"new_pr","text":"A new benchmark on your log","textWithoutName":"A new benchmark on your log","usesName":false,"emoji":null},
{"id":"exp-new_pr-14","category":"new_pr","text":"A PR to look back on","textWithoutName":"A PR to look back on","usesName":false,"emoji":null},
{"id":"exp-new_pr-15","category":"new_pr","text":"A fresh record in your history","textWithoutName":"A fresh record in your history","usesName":false,"emoji":null},
{"id":"exp-new_pr-16","category":"new_pr","text":"A personal milestone on the books","textWithoutName":"A personal milestone on the books","usesName":false,"emoji":null},
{"id":"exp-new_pr-17","category":"new_pr","text":"The record is confirmed","textWithoutName":"The record is confirmed","usesName":false,"emoji":null},
{"id":"exp-new_pr-18","category":"new_pr","text":"A new entry in your PR history","textWithoutName":"A new entry in your PR history","usesName":false,"emoji":null},
{"id":"exp-new_pr-19","category":"new_pr","text":"Today's record is yours","textWithoutName":"Today's record is yours","usesName":false,"emoji":null},
{"id":"exp-new_pr-20","category":"new_pr","text":"Your new PR is official in the log","textWithoutName":"Your new PR is official in the log","usesName":false,"emoji":null},
{"id":"exp-early_morning-01","category":"early_morning","text":"Hello, early hours","textWithoutName":"Hello, early hours","usesName":false,"emoji":null},
{"id":"exp-early_morning-02","category":"early_morning","text":"A quiet start to today","textWithoutName":"A quiet start to today","usesName":false,"emoji":null},
{"id":"exp-early_morning-03","category":"early_morning","text":"Before the morning rush","textWithoutName":"Before the morning rush","usesName":false,"emoji":null},
{"id":"exp-early_morning-04","category":"early_morning","text":"A moment before the day begins","textWithoutName":"A moment before the day begins","usesName":false,"emoji":null},
{"id":"exp-early_morning-05","category":"early_morning","text":"Welcome to the small hours","textWithoutName":"Welcome to the small hours","usesName":false,"emoji":null},
{"id":"exp-early_morning-06","category":"early_morning","text":"The early part of your day","textWithoutName":"The early part of your day","usesName":false,"emoji":null},
{"id":"exp-morning-01","category":"morning","text":"A morning moment of your own","textWithoutName":"A morning moment of your own","usesName":false,"emoji":null},
{"id":"exp-morning-02","category":"morning","text":"A fresh page for this morning","textWithoutName":"A fresh page for this morning","usesName":false,"emoji":null},
{"id":"exp-morning-03","category":"morning","text":"Morning is yours to shape","textWithoutName":"Morning is yours to shape","usesName":false,"emoji":null},
{"id":"exp-morning-04","category":"morning","text":"Hello to today's first half","textWithoutName":"Hello to today's first half","usesName":false,"emoji":null},
{"id":"exp-morning-05","category":"morning","text":"A little morning check-in","textWithoutName":"A little morning check-in","usesName":false,"emoji":null},
{"id":"exp-morning-06","category":"morning","text":"Welcome to your morning","textWithoutName":"Welcome to your morning","usesName":false,"emoji":null},
{"id":"exp-afternoon-01","category":"afternoon","text":"Hello from the middle of the day","textWithoutName":"Hello from the middle of the day","usesName":false,"emoji":null},
{"id":"exp-afternoon-02","category":"afternoon","text":"An afternoon moment for you","textWithoutName":"An afternoon moment for you","usesName":false,"emoji":null},
{"id":"exp-afternoon-03","category":"afternoon","text":"A pause in the afternoon","textWithoutName":"A pause in the afternoon","usesName":false,"emoji":null},
{"id":"exp-afternoon-04","category":"afternoon","text":"The day is rolling along","textWithoutName":"The day is rolling along","usesName":false,"emoji":null},
{"id":"exp-afternoon-05","category":"afternoon","text":"Welcome to your afternoon check-in","textWithoutName":"Welcome to your afternoon check-in","usesName":false,"emoji":null},
{"id":"exp-afternoon-06","category":"afternoon","text":"A midday hello","textWithoutName":"A midday hello","usesName":false,"emoji":null},
{"id":"exp-evening-01","category":"evening","text":"A little evening check-in","textWithoutName":"A little evening check-in","usesName":false,"emoji":null},
{"id":"exp-evening-02","category":"evening","text":"Hello, evening hours","textWithoutName":"Hello, evening hours","usesName":false,"emoji":null},
{"id":"exp-evening-03","category":"evening","text":"Welcome to the later part of today","textWithoutName":"Welcome to the later part of today","usesName":false,"emoji":null},
{"id":"exp-evening-04","category":"evening","text":"An evening moment to yourself","textWithoutName":"An evening moment to yourself","usesName":false,"emoji":null},
{"id":"exp-evening-05","category":"evening","text":"The day's winding down","textWithoutName":"The day's winding down","usesName":false,"emoji":null},
{"id":"exp-evening-06","category":"evening","text":"Here's to a pleasant evening","textWithoutName":"Here's to a pleasant evening","usesName":false,"emoji":null},
{"id":"exp-late_night-01","category":"late_night","text":"A quiet late-night hello","textWithoutName":"A quiet late-night hello","usesName":false,"emoji":null},
{"id":"exp-late_night-02","category":"late_night","text":"A little after-hours check-in","textWithoutName":"A little after-hours check-in","usesName":false,"emoji":null},
{"id":"exp-late_night-03","category":"late_night","text":"Hello in the late hours","textWithoutName":"Hello in the late hours","usesName":false,"emoji":null},
{"id":"exp-late_night-04","category":"late_night","text":"A nighttime visit","textWithoutName":"A nighttime visit","usesName":false,"emoji":null},
{"id":"exp-late_night-05","category":"late_night","text":"Welcome to your night","textWithoutName":"Welcome to your night","usesName":false,"emoji":null},
{"id":"exp-late_night-06","category":"late_night","text":"An after-dark moment","textWithoutName":"An after-dark moment","usesName":false,"emoji":null},
{"id":"exp-weekend-01","category":"weekend","text":"Hello, weekend hours","textWithoutName":"Hello, weekend hours","usesName":false,"emoji":null},
{"id":"exp-weekend-02","category":"weekend","text":"A little weekend check-in","textWithoutName":"A little weekend check-in","usesName":false,"emoji":null},
{"id":"exp-weekend-03","category":"weekend","text":"The weekend is here","textWithoutName":"The weekend is here","usesName":false,"emoji":null},
{"id":"exp-weekend-04","category":"weekend","text":"A weekend moment of your own","textWithoutName":"A weekend moment of your own","usesName":false,"emoji":null},
{"id":"exp-weekend-05","category":"weekend","text":"Set your own weekend pace","textWithoutName":"Set your own weekend pace","usesName":false,"emoji":null},
{"id":"exp-weekend-06","category":"weekend","text":"Here's to a pleasant weekend","textWithoutName":"Here's to a pleasant weekend","usesName":false,"emoji":null},
{"id":"exp-weekend-07","category":"weekend","text":"Welcome to the weekend calendar","textWithoutName":"Welcome to the weekend calendar","usesName":false,"emoji":null},
{"id":"exp-weekend-08","category":"weekend","text":"A weekend hello from FitCo","textWithoutName":"A weekend hello from FitCo","usesName":false,"emoji":null},
{"id":"exp-weekend-09","category":"weekend","text":"A spot for you this weekend","textWithoutName":"A spot for you this weekend","usesName":false,"emoji":null},
{"id":"exp-weekend-10","category":"weekend","text":"Weekend plans are yours","textWithoutName":"Weekend plans are yours","usesName":false,"emoji":null},
{"id":"exp-weekend-11","category":"weekend","text":"A weekend pause or two","textWithoutName":"A weekend pause or two","usesName":false,"emoji":null},
{"id":"exp-weekend-12","category":"weekend","text":"Your weekend, your rhythm","textWithoutName":"Your weekend, your rhythm","usesName":false,"emoji":null},
{"id":"exp-weekend-13","category":"weekend","text":"A hello for Saturday or Sunday","textWithoutName":"A hello for Saturday or Sunday","usesName":false,"emoji":null},
{"id":"exp-weekend-14","category":"weekend","text":"Enjoy your weekend visit","textWithoutName":"Enjoy your weekend visit","usesName":false,"emoji":null},
{"id":"exp-weekend-15","category":"weekend","text":"A weekend page in the log","textWithoutName":"A weekend page in the log","usesName":false,"emoji":null},
{"id":"exp-season_spring-01","category":"season_spring","text":"Here's to springtime","textWithoutName":"Here's to springtime","usesName":false,"emoji":null},
{"id":"exp-season_spring-02","category":"season_spring","text":"A little spring hello","textWithoutName":"A little spring hello","usesName":false,"emoji":null},
{"id":"exp-season_spring-03","category":"season_spring","text":"Spring is on the calendar","textWithoutName":"Spring is on the calendar","usesName":false,"emoji":null},
{"id":"exp-season_spring-04","category":"season_spring","text":"A new season to explore","textWithoutName":"A new season to explore","usesName":false,"emoji":null},
{"id":"exp-season_spring-05","category":"season_spring","text":"Welcome to the spring stretch","textWithoutName":"Welcome to the spring stretch","usesName":false,"emoji":null},
{"id":"exp-season_summer-01","category":"season_summer","text":"A little summer hello","textWithoutName":"A little summer hello","usesName":false,"emoji":null},
{"id":"exp-season_summer-02","category":"season_summer","text":"Summer is on the calendar","textWithoutName":"Summer is on the calendar","usesName":false,"emoji":null},
{"id":"exp-season_summer-03","category":"season_summer","text":"Welcome to the summer stretch","textWithoutName":"Welcome to the summer stretch","usesName":false,"emoji":null},
{"id":"exp-season_summer-04","category":"season_summer","text":"Here's to the summer days","textWithoutName":"Here's to the summer days","usesName":false,"emoji":null},
{"id":"exp-season_summer-05","category":"season_summer","text":"A moment in the summer season","textWithoutName":"A moment in the summer season","usesName":false,"emoji":null},
{"id":"exp-season_fall-01","category":"season_fall","text":"A little autumn hello","textWithoutName":"A little autumn hello","usesName":false,"emoji":null},
{"id":"exp-season_fall-02","category":"season_fall","text":"Autumn is on the calendar","textWithoutName":"Autumn is on the calendar","usesName":false,"emoji":null},
{"id":"exp-season_fall-03","category":"season_fall","text":"Welcome to the fall stretch","textWithoutName":"Welcome to the fall stretch","usesName":false,"emoji":null},
{"id":"exp-season_fall-04","category":"season_fall","text":"Here's to the autumn days","textWithoutName":"Here's to the autumn days","usesName":false,"emoji":null},
{"id":"exp-season_fall-05","category":"season_fall","text":"A moment in the fall season","textWithoutName":"A moment in the fall season","usesName":false,"emoji":null},
{"id":"exp-season_winter-01","category":"season_winter","text":"A little winter hello","textWithoutName":"A little winter hello","usesName":false,"emoji":null},
{"id":"exp-season_winter-02","category":"season_winter","text":"Winter is on the calendar","textWithoutName":"Winter is on the calendar","usesName":false,"emoji":null},
{"id":"exp-season_winter-03","category":"season_winter","text":"Welcome to the winter stretch","textWithoutName":"Welcome to the winter stretch","usesName":false,"emoji":null},
{"id":"exp-season_winter-04","category":"season_winter","text":"Here's to the winter days","textWithoutName":"Here's to the winter days","usesName":false,"emoji":null},
{"id":"exp-season_winter-05","category":"season_winter","text":"A moment in the winter season","textWithoutName":"A moment in the winter season","usesName":false,"emoji":null},
{"id":"exp-holiday_new_year-01","category":"holiday_new_year","text":"A hello for the first of January","textWithoutName":"A hello for the first of January","usesName":false,"emoji":null},
{"id":"exp-holiday_new_year-02","category":"holiday_new_year","text":"Welcome to the year's first day","textWithoutName":"Welcome to the year's first day","usesName":false,"emoji":null},
{"id":"exp-holiday_new_year-03","category":"holiday_new_year","text":"Wishing you a bright new year","textWithoutName":"Wishing you a bright new year","usesName":false,"emoji":null},
{"id":"exp-holiday_new_year-04","category":"holiday_new_year","text":"Here's to a brand-new calendar","textWithoutName":"Here's to a brand-new calendar","usesName":false,"emoji":null},
{"id":"exp-holiday_july_4-01","category":"holiday_july_4","text":"Wishing you a lovely Fourth","textWithoutName":"Wishing you a lovely Fourth","usesName":false,"emoji":null},
{"id":"exp-holiday_july_4-02","category":"holiday_july_4","text":"A July Fourth hello","textWithoutName":"A July Fourth hello","usesName":false,"emoji":null},
{"id":"exp-holiday_july_4-03","category":"holiday_july_4","text":"Enjoy your Independence Day","textWithoutName":"Enjoy your Independence Day","usesName":false,"emoji":null},
{"id":"exp-holiday_july_4-04","category":"holiday_july_4","text":"A Fourth of July check-in","textWithoutName":"A Fourth of July check-in","usesName":false,"emoji":null},
{"id":"exp-holiday_labor_day-01","category":"holiday_labor_day","text":"A hello for Labor Day","textWithoutName":"A hello for Labor Day","usesName":false,"emoji":null},
{"id":"exp-holiday_labor_day-02","category":"holiday_labor_day","text":"Wishing you a pleasant Labor Day","textWithoutName":"Wishing you a pleasant Labor Day","usesName":false,"emoji":null},
{"id":"exp-holiday_labor_day-03","category":"holiday_labor_day","text":"Enjoy the Labor Day holiday","textWithoutName":"Enjoy the Labor Day holiday","usesName":false,"emoji":null},
{"id":"exp-holiday_labor_day-04","category":"holiday_labor_day","text":"Welcome to your Labor Day","textWithoutName":"Welcome to your Labor Day","usesName":false,"emoji":null},
{"id":"exp-holiday_thanksgiving-01","category":"holiday_thanksgiving","text":"A Thanksgiving hello","textWithoutName":"A Thanksgiving hello","usesName":false,"emoji":null},
{"id":"exp-holiday_thanksgiving-02","category":"holiday_thanksgiving","text":"Wishing you a lovely Thanksgiving","textWithoutName":"Wishing you a lovely Thanksgiving","usesName":false,"emoji":null},
{"id":"exp-holiday_thanksgiving-03","category":"holiday_thanksgiving","text":"Enjoy your Thanksgiving day","textWithoutName":"Enjoy your Thanksgiving day","usesName":false,"emoji":null},
{"id":"exp-holiday_thanksgiving-04","category":"holiday_thanksgiving","text":"A moment for Thanksgiving","textWithoutName":"A moment for Thanksgiving","usesName":false,"emoji":null},
{"id":"exp-holiday_christmas-01","category":"holiday_christmas","text":"A Christmas Day hello","textWithoutName":"A Christmas Day hello","usesName":false,"emoji":null},
{"id":"exp-holiday_christmas-02","category":"holiday_christmas","text":"Wishing you a lovely Christmas","textWithoutName":"Wishing you a lovely Christmas","usesName":false,"emoji":null},
{"id":"exp-holiday_christmas-03","category":"holiday_christmas","text":"Enjoy your Christmas Day","textWithoutName":"Enjoy your Christmas Day","usesName":false,"emoji":null},
{"id":"exp-holiday_christmas-04","category":"holiday_christmas","text":"A little Christmas Day check-in","textWithoutName":"A little Christmas Day check-in","usesName":false,"emoji":null},
{"id":"exp-birthday-01","category":"birthday","text":"A hello for your special day","textWithoutName":"A hello for your special day","usesName":false,"emoji":null},
{"id":"exp-birthday-02","category":"birthday","text":"Wishing you a wonderful birthday","textWithoutName":"Wishing you a wonderful birthday","usesName":false,"emoji":null},
{"id":"exp-birthday-03","category":"birthday","text":"Here's to your birthday today","textWithoutName":"Here's to your birthday today","usesName":false,"emoji":null},
{"id":"exp-birthday-04","category":"birthday","text":"A birthday moment for you","textWithoutName":"A birthday moment for you","usesName":false,"emoji":null},
{"id":"exp-birthday-05","category":"birthday","text":"Enjoy your birthday however you like","textWithoutName":"Enjoy your birthday however you like","usesName":false,"emoji":null},
{"id":"exp-birthday-06","category":"birthday","text":"Your day on the calendar","textWithoutName":"Your day on the calendar","usesName":false,"emoji":null},
{"id":"exp-birthday-07","category":"birthday","text":"A special birthday hello","textWithoutName":"A special birthday hello","usesName":false,"emoji":null},
{"id":"exp-birthday-08","category":"birthday","text":"Wishing you a lovely birthday","textWithoutName":"Wishing you a lovely birthday","usesName":false,"emoji":null},
{"id":"exp-birthday-09","category":"birthday","text":"Here's to a joyful birthday","textWithoutName":"Here's to a joyful birthday","usesName":false,"emoji":null},
{"id":"exp-birthday-10","category":"birthday","text":"A birthday worth celebrating","textWithoutName":"A birthday worth celebrating","usesName":false,"emoji":null},
{"id":"exp-birthday-11","category":"birthday","text":"A moment to celebrate you","textWithoutName":"A moment to celebrate you","usesName":false,"emoji":null},
{"id":"exp-birthday-12","category":"birthday","text":"Hello on your birthday","textWithoutName":"Hello on your birthday","usesName":false,"emoji":null},
{"id":"exp-birthday-13","category":"birthday","text":"A little birthday cheer","textWithoutName":"A little birthday cheer","usesName":false,"emoji":null},
{"id":"exp-birthday-14","category":"birthday","text":"Enjoy the day that's yours","textWithoutName":"Enjoy the day that's yours","usesName":false,"emoji":null},
{"id":"exp-birthday-15","category":"birthday","text":"Warm wishes for your birthday","textWithoutName":"Warm wishes for your birthday","usesName":false,"emoji":null}
 ],
 "approved": "Jonathan approved the wording on 2026-12-25, after the single-muscle messages were removed.",
 "defaults": {
  "decidedBy": "Jonathan, 2026-12-25",
  "greetings": "on for everyone",
  "holidayGreetings": "on, and each person can turn them off",
  "birthday": "the setting is there for everyone and starts empty. Month and day only, never the year. Empty means no birthday message"
 }
};if(typeof module==="object")module.exports=data;else root.FitGreetingData=data})(globalThis);
