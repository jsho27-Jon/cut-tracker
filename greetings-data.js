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
  "messages": 155,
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
 ],
 "approved": "Jonathan approved the wording on 2026-12-25, after the single-muscle messages were removed.",
 "defaults": {
  "decidedBy": "Jonathan, 2026-12-25",
  "greetings": "on for everyone",
  "holidayGreetings": "on, and each person can turn them off",
  "birthday": "the setting is there for everyone and starts empty. Month and day only, never the year. Empty means no birthday message"
 }
};if(typeof module==="object")module.exports=data;else root.FitGreetingData=data})(globalThis);
