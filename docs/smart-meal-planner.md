# FITCO-SMART-MEAL-PLANNER-01 — candidate and coach workflow

## Start here

Private candidate against **3.2.39.270101**, live main `fb5e78018741b883808eba604d711323eecbdb07`, tree `a557b01e125ca8b4187b822157477d3c78d3f8c1`. No release/version bump, push, merge, deployment, real Sheet writes, retailer integration or spending. Integrate only after the current reliability and navigation/polish train; rebase against then-current main, regenerate the offline manifest, run the release/browser gates and get Jonathan's approval. New feature `smartMealPlanner` starts OFF in accordance with repository policy, requires Nutrition, and is covered by emergency pause. Enable only for the approved test account initially.

## Functional workflow

Food → Meal Planner opens a native FitCo sheet with four views:

1. **Plan:** rolling seven-day view, flexible 1–14 consecutive day batches, portion adjustments, move/swap, skip/restore/remove, family-dinner notes, current tracker target and separately labelled Food log totals. Batch default matches recipe yield (up to 14 at once; tuna starts at one day). Recipe suggestions prefer nutrition fitting the current remaining target when known and favor recipes not used recently, then ratings. No automatic diet/target change.
2. **Recipes:** batch quantities, household/weight/count units, optional package sizes, portion yield, meal type, rating, preparation notes, tuna flag, and user/coach-verified per-portion calories and macros; actual cooked portion weight in ounces is optional using the existing quick-macros portion convention. Unknown nutrition is permitted for groceries but blocks logging. Scheduled meals use a snapshot, so editing/removing a library recipe cannot silently alter booked meals. Consecutive tuna dates in the planner are rejected (including across week boundaries); normal Food logs outside the planner are not classified by this rule.
3. **Groceries:** consolidation of identical normalized ingredient names and compatible dimensions (weight, volume, count), scalable portions, packs rounded up, package conflicts flagged, confirmed already-on-hand amounts by the selected shopping window, surplus and copyable list. Never silently convert volume to weight. Already-have is not a full pantry inventory; next week’s amounts are not assumed. The same named ingredient in incompatible units is deliberately kept separate. Planner-logged portions remain in the shopping window because ingredients were needed; skipped portions do not. Actual consumption outside the planner is not inferred.
4. **Coach handoff:** explicit publish/readback of current draft to the verified tracker Sheet, fetch a proposed draft, preview before applying, JSON copy/paste fallback, revision + unique stamp check, and completed-card archive after 60 days. No new columns in existing CT tables, no new OAuth scope, no Walmart integration. No automatic remote edits on local changes. A current or future draft is never an eaten row. Only the explicit **Confirm eaten** action on/after its date creates a normal `CT_FoodEntries` entry via `CT.addentry` in a verified TrackerStore transaction with stable request and row IDs. The planner does not alter the old Food copy/recurrence feature or existing target/Burn calculations.

## Shared plan — one-time setup on a synthetic Sheet first

After release approval, Halpert/Muse should create exactly two **new, otherwise empty tabs** in Jonathan's existing tracker Google Sheet:
- `CT_MealPlannerCurrent`: phone writes via explicit Publish current plan, assistants read. Do not have assistants edit it. The app checks current content against its last proven publication, writes RAW only after the check, reads it back exactly, and refuses a conflicting current stamp. No compare-and-swap is offered by this design; use one publishing phone. If an uncertain write commits, retry the same unchanged plan to read it back rather than authoring another revision. A concurrent writer or lost local publication history must be reconciled manually.
- `CT_MealPlannerDraft`: Muse/ChatGPT write the proposed draft, phone reads via Fetch coach draft. The app never writes this tab. Keep one agent as writer per revision.

Only column A rows 1–50 is used. Store the JSON as one cell if small, or contiguous chunks of at most 10,000 characters per cell, no delimiter, no header, no blank interior cells. Clear stale trailing rows on replacement. Use RAW values, not formula input. The two tabs are deliberately separate from normal tracker sync/schema; setup is a release-time action, not done during this private build. Existing sharing permissions govern access: no new people should be granted access automatically. Publishing explicitly discloses that anyone already granted tracker Sheet access can read the planner content.

### Regular workflow

- Weekly notes are keyed to the exact selected **Week starting** date. A previously unused week starts blank. Returning to a saved week restores its notes; unsaved edits remain separate while the open planner is on screen. Save notes or Share with coach before closing to keep changes. This is local per owner and Sheet, not cross-device sync.
- Existing v1 notes remain attached to their stored `windowStart`. Only the selected week's `notes` and `windowStart` are exported/published in the unchanged v1 handoff; previously saved weeks' notes remain private on the phone. Direct coach review rejects a draft for a different week. A prior app version can read the current note and existing meals, but may discard the optional historical-note cache if it writes the planner; avoid downgrading after saving multiple weeks or copy important notes first.

- Jonathan opens FitCo and taps **Publish current plan** whenever he wants the coach to revise it. This publishes the plan, recipes, notes, grocery stock and planner card status—not actual nutrition log records, account email, token, Sheet ID or weight data.
- Jonathan tells either coach what he wants to eat and what family meals are planned. Coach reads the current JSON from `CT_MealPlannerCurrent!A1:A50`, verifies current tracker targets if needed via existing read-only context, edits a draft copy, and writes the proposed JSON to `CT_MealPlannerDraft!A1:A50`.
- Jonathan taps **Fetch coach draft**, reviews recipes and dates, and applies. The app rejects the draft unless its exact source revision and stamp still match. If stale, publish the latest current plan and ask the coach to regenerate. Apply never writes FoodEntries or changes targets.
- Shopping list updates from this one plan. Mark quantities on hand; copy remaining items. Confirm meals as eaten when due; no agent marks meals consumed.
- Local edits after applying a coach draft increment revision/stamp; publish again before requesting the next coach revision. Copy/paste is available if the two shared tabs are absent or offline. Do not change nutrition based on grocery quantities alone.

## JSON contract

Use the compact exact content exported from the phone as the starting point. Keep `format:"fitco-meal-plan-v1"`, `baseRevision`, `baseStamp`, `plan.version:1`, `plan.revision`, and `plan.stamp` unchanged in the proposed draft. The app increments revision and creates a new stamp only on apply/local edits. In `plan`:
- `recipes`: array of `{id,name,meal,yield,rating,notes,tuna,ingredients,nutrition}`. IDs are opaque 1–64 safe alphanumeric/underscore/hyphen characters, ideally UUIDs. `meal` is preworkout, breakfast, lunch, snack, supper or bedtime. `yield` integer 1–30. `rating` integer 1–5. `ingredients` each `{name,amount,unit,pack}` with batch total, unit from lb, oz, g, kg, cup, tbsp, tsp, fl oz, each; pack is null or package size in same unit. `nutrition`: null if unknown or per portion `{kcal,protein,carbs,fat,weightOz}` (weightOz null if unknown). No invented nutrition.
- `entries`: `{id,day,meal,portions,status,recipe}`. ISO local date, 0.25–10 portions, status planned/logged/skipped. `recipe` is an entire validated recipe snapshot, not a reference. IDs must be unique. Only new/changed **planned** entries may be drafted; do not change or omit logged/skipped entries. No back-to-back tuna dates within active planner entries. Select a batch based on actual package/yield rather than a five-day cap.
- `stock`: array `{name,unit,amount,week}` for explicitly confirmed on-hand quantities in a shopping window; don't guess inventory.
- `notes`: free text (max 3,000), `windowStart`: ISO date or null. Prefer family-dinner notes rather than invented meals. Preserve confirmed user choices.
- Limits: 100 recipes, 300 entry cards, 30 ingredients per recipe, 450,000 compact serialized characters. User can archive completed planner cards older than 60 days (not food history).

## Data boundaries and residual risks

Local planner state is a separate owner/Sheet-scoped property in TrackerStore; it isn't in DB.tables, stats or existing export schema. Confirmed normal FoodEntries use current sync machinery, not a new queue. Feature OFF/paused hides planner and preserves local state, but sign-out/account clearing or uninstall may remove local drafts. Publish/export before clearing storage. Planner state does not automatically sync to other phones; the remote current tab is a coach handoff, not a multi-device merge engine. This is intentional to avoid resurrecting the previous future-food regression. A second phone can read the normal synced FoodEntries, but do not confirm a shared draft on two phones. One publisher and a single coach writer are supported. A separate exact two-device/reload/release check is still required. The actual Android device has not been tested by this cloud candidate.

Target cards are for comparison only; no automatic portion reduction to hit numbers, no automatic logging or plan acceptance. Suggestions are deterministic local ranking, not embedded AI. The app's user-facing recipe database is initially empty; real recipes and the approved plan must be entered/imported by the owner/coach with verified quantities; the test fixtures are synthetic examples only.

## Verification commands

```sh
node --test tests/meal-planner.test.cjs
node --test tests/*.test.cjs tests/*.test.mjs
python3 tools/offline.py
python3 tools/verify_release.py local
bash tests/browser/loopback-only.sh python3 tests/browser/meal_planner.py --app .
```

The browser test is wired into the existing PR checks. Full hosted gate and real phone QA remain release prerequisites. Use the evidence in the delivery package for exact observed local results; don't confuse a private candidate with a live deployment.
