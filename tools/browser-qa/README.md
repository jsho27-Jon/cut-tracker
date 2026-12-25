# FitCo release acceleration pilot

Scope: test-only child branch of held progression PR #7. No runtime or release changes, no production permissions, no feature flag changes. The pilot is not permission to merge PR #7 or replace Doogs.

## Reproduce

Use Python 3.12+, Node, Git and an installed standard Playwright Chromium. From the repo root:

```sh
python3 -m venv /tmp/fitco-qa-venv
/tmp/fitco-qa-venv/bin/pip install -r tools/browser-qa/requirements.txt
/tmp/fitco-qa-venv/bin/python -m playwright install chromium
node --test tests/*.test.cjs
python3 tools/test_verify_release.py
python3 tools/verify_release.py local
/tmp/fitco-qa-venv/bin/python tools/browser-qa/run.py --sha fe4171c98d76093a03e6f8d98a3c8b2fcb5aef1f --output /tmp/fitco-qa-unique
```

Use a new output directory each run. For the isolated mutation proof, use the same command with `--prove-regression` and a different output directory. It must exit nonzero on the invalid-range assertion, not simply fail to start. The mutation modifies only the archived temporary app, never Git. To test a candidate use its full 40-character SHA. Exact source served from git archive; original runtime files are not patched. Cached state fixture uses fresh browser contexts and synthetic records only (no real OAuth); loopback server, outbound route abort, DNS blocking, restrictive CSP, service workers blocked, no network writes. Known CSP-denied Google login and font requests are recorded; unexpected console errors and uncaught errors fail. Screenshots and hashes live in the output directory; test logs summarize each case. CI uses a fresh standard runner, not Codespaces/Cloudflare previews.

To prove the whole gate, use `--prove-all` with a new output directory. It makes 19 separate broken copies and exits zero only when the check written for each bug is the one that fails. If a seeded bug's original text no longer appears in the app, it stops and asks you to update `MUTATIONS`.

### Coverage

- 390 CSS pixels in shell and iframe, document overflow checks, dark/light across four paths.
- Each explicit progression method, selected option, invalid set range, invalid schedule interval, empty muscle selection, goal and range, review-only state, back/cancel, explicit save, reload persistence.
- Initial feature disabled (legacy helper), live off while guide is open, adjacent compact card menu, RP recovery control, timer start/cancel, guard against changing method with a workout draft, unchanged historical workout records/targets/program/food/notes.
- Saved schedule: add sets, interval, block value and muscles, checked in the form, in saved settings and after a reload. Scheduled uses +2 every 2, +1 per block, Chest. Assisted uses +4 every 3, +2 per block, Chest and Back, so a swapped or defaulted value cannot pass. Standard and Automatic must leave the schedule untouched.
- Review screen: every row and the "Nothing is saved" note, word for word, before and after Back.
- Set preview for 3 blocks of 5 weeks, and 4 planned sets in the workout itself once the program reaches week 3.
- The save is queued for upload. Nothing is sent.
- History & PRs before the change, then after saving and a reload: 19 sessions, 76 main sets, 19 drop sets, both records, estimated 1RM, the exercise table, the latest five log rows and the goal range in the title.
- All expected values are written by hand in `run.py`. Never copy them from the app's output.
- Existing unit and cache manifest checks. A synthetic storage fixture is not a real login. Account/program switching, every possible regression, assistive technology, real phone usability, PWA service worker behavior and real OAuth remain independent/manual checks; Doogs and Jonathan must approve any reduction in independent scope.

- Added on 3.2.2, in fresh phones at 390 CSS pixels: every method in both themes, with readable words (4.5 to 1); Strength left untouched arrives as 6 to 12; the extra-sets switch of both adaptive methods, on and off, from the guide to the saved plan; Recovery before answered, kept after a reload, and changing only its own lift (Still sore: 2 sets become 1, fully recovered: 2 become 3); each lift moving on by itself in double progression; the set preview scrolling inside its own box with 1, 10 and 99 added sets.
- `--only words` runs the matching cases while you work on a test. A release needs the whole run.

### CI and release gate

PR opened/synchronized/reopened/ready -> GitHub read-only Actions checks out the event merge candidate; verifies exact event head, base and merge parents; runs existing unit and cache tests, browser against exact head plus merge candidate if tree differs. Old per-PR jobs cancel. Result is tied to that run and SHA, never transferable to another revision. No secret or write token, no deployment. Screenshots are locally generated; optional synthetic-only short-retention artifact upload remains OFF until verified hard $0 Actions storage budget. Public repo artifacts may be visible to other GitHub users.

This is a draft pilot, not enforced branch protection. Native public repo protection is available at no additional plan cost; after owner approval configure strict required check "FitCo isolated browser gate", preserve any pre-existing rules and require up-to-date base/no bypass. Do not use PR-title/label exemptions. On final release re-read current head AND current base, specific completed run/check status, exact Doogs QA evidence, combined regressions, rollback reference, and obtain Jonathan's explicit approval. Any new commit or base mismatch invalidates readiness. Keep PR #7 held for OAuth/Claude independently of this pilot.

### Coordination

GitHub is technical record; Mission Control holds task/revision/run URL and status; Agent Handoff retains independent evidence. Trigger automated tests immediately on PR events. Dot's currently exposed GitHub event is PR, not Actions completion; do not promise immediate completion wake. Existing approved checks and authenticated Doogs signals reconcile intake, failed/missed messages. A read-only PR event plus targeted completion check during active development is a possible future improvement, subject to verified supported capability and approval; do not grant a PR workflow write access simply to notify an agent. Use only meaningful handoff/exception emails. Have Doogs compare this exact benchmark with his previously completed browser evidence and report gaps. An internal subagent is additional independent evidence, not replacement. Await approval before codifying changes to QA requirements/branch protection, merging, deployment, new triggers or schedules.
