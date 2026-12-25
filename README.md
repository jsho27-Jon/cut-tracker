# The Fit Company

One installable web app for food, weight and workouts. Plain HTML, CSS and JavaScript. No build step.

| Part | Where |
|---|---|
| Outer app: navigation, Today, settings, account | `index.html`, `shell.js`, `settings.js` |
| Food, weight, photos | `tracker.html`, `food.js`, `tracker-*.js` |
| Workouts | `fitness.html`, `planner.js`, `past-workouts.js`, `workout-*.js`, `progression-*.js` |
| Reminders | `tracker.html` for the fixed ones, `tracker-alerts.js` for Coaches Nudge and Smart Drift. Their rules are in `nudges.js` and `drift.js` |
| Ask the Coach | `ask-coach.js` |
| Safe saving across devices | `sync-merge.js`, `tracker-store.js`, `older.js` |
| Sign-in | `auth.js`, `guard.js`, `fitco-auth-worker/` |
| Switches | `features.js`, `flags.js` |
| Look | `ui.css` first. `shell.css` for the outer app, `engine-glass.css`, `food.css` and `workout-dates.css` for the two pages inside it |
| Offline files and updates | `sw.js` |
| Accounts, reminders, photo reading | separate repo, `fitco-push` |

## Data

Each person's data lives in their own Google Sheet. Tabs starting with `CT_` hold food and weight. `TFC` tabs hold workouts. The phone saves first, then uploads. Progress photos go to the person's Google Drive.

## Run and test

```
python3 -m http.server 8000                      # then open http://localhost:8000
node --test tests/*.test.cjs tests/*.test.mjs
python3 tests/browser/run.py --app .             # full app in Chrome with a fake Google. Needs: pip install playwright
python3 tests/browser/builtin.py --app .         # the 130 built-in checks
python3 tests/browser/prove.py --app .           # plants 12 bugs, one at a time. Each must fail its own test
python3 tools/qa_plan.py origin/main HEAD        # how risky is this change, and what needs a person?
```

To run the full-app tests faster, split them: `FITCO_TEST_PORT=8771 python3 tests/browser/run.py --app . --shard 1/2`, and the other half with another port and `2/2`.

Never test against a real person's Sheet.

## Release

1. Make changes on a branch. Every pull request runs all the tests at the same time and ends in one result, **QA gate**. Open it to see what still needs a person.
2. Set the version and What's new notes: `python3 tools/bump.py 3.2.0.20270104 "First note" "Second note"`. The last part is the release date in Central time.
3. After any other file change, run `python3 tools/offline.py`. It refreshes the file fingerprints in `sw.js`. Phones refuse a release whose files do not match. A new file goes into the list in `sw.js` first. A picture only some people pick goes into `later`, so nobody else downloads it.
4. Merge after QA and Jonathan's approval. GitHub Pages publishes `main`. The post-merge workflow checks the live files.
5. Open the app, wait for "Update ready", and apply it.

## Rules that keep QA fast

- **Every bug gets a test first.** Write a test that fails, then fix the bug. Nobody checks for it by hand again.
- **One change, one pull request.** Small ones finish sooner and are easy to undo.
- **New features start switched off** behind a flag, so merging and turning on are separate decisions.
- **`drift.js` and the rules in `fitco-push/worker.js` are the same function.** Change both, and copy `tests/drift-cases.json` to the other repo.
- **A test that fails at random is a bug.** Fix it the same day. Never rerun until green.

## Roll back

1. `git revert` the release commit on a branch. Do not reset `main`.
2. Run `python3 tools/offline.py`, then the tests.
3. Merge. Phones see "Update ready" and move to the reverted version. Data is not touched.
