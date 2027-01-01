"""Reads what a change touches and says how risky it is and what still needs a person.
   python3 tools/qa_plan.py BASE_COMMIT HEAD_COMMIT
   Anything it does not recognise counts as high risk."""
import re,subprocess,sys

# Jonathan turns this on after Doogs confirms the automatic tests catch real bugs. Until then, Doogs signs off every change.
FAST_LANE_APPROVED=False

EVERY_RELEASE={'sw.js','version.js','qa-tests.js'}          # these change with every version number
SAVES=re.compile(r'\b(save|flush|enqueue|storeGroup|persistLocal|loadAll|syncNow|gfetch|batchUpdate|batchClear|fetch|undo|localStorage|removeItem)\b|\b(ls|localStorage)\.set')
RULES=[  # first match wins: pattern, level, area, what a person checks
 (r'^(auth|guard)\.js$|^fitco-auth-worker/','high','Sign-in','Sign in and out with a real Google test account on one iPhone and one Android. Then try a second account: it must not see the first one\'s data.'),
 (r'^(sync-merge|tracker-store)\.js$','high','Saving','Two phones, one test Sheet: log a workout and a meal on each, one of them offline. After syncing, both phones show everything once.'),
 (r'^(config|fitness-config)\.js$','high','Shared settings','Open the app as a normal, non-admin tester. Check that targets, limits and sign-in look right.'),
 (r'^(past-workouts|older)\.js$','high','Past workouts and stored history','On two phones, fix a weight in last week\'s workout and add one for yesterday. Both phones and the Sheet must match, and nothing else may change.'),
 (r'^(targets|setup)\.js$','high','Setup and calorie targets','Set up a new test person from an invite. Compare the suggested calories with a Mifflin-St Jeor calculator, and check that 1,100 calories and age 17 are refused.'),
 (r'^(nudges|drift|tracker-alerts)\.js$','high','Reminders','On a phone with notifications on, make two nudges for the same minute. Both must arrive, each with its own words. Then check that a fixed reminder still comes.'),
 (r'^layout\.(js|css)$','normal','Tidier layout','Turn the switch on for one tester. Find Exercises, Sync, Help and Sign out from More, then press Back from each. Turn it off and check that the old layout is back.'),
 (r'^coach-insight\.js$','normal','Ask the Coach','Ask what happens at 200 more calories a day and work it out by hand: 200 times 7, divided by 3,500 is 0.4 lb a week.'),
 (r'^(coach|coach-answers|coach-facts)\.js$','normal','Ask the Coach','Ask which lifts are stalled and for the average calories of the last 7 days. Check both by hand against History and Food.'),
 (r'^ask-coach\.js$','normal','Ask the Coach','Ask for the average of the last 7 days and work it out by hand from the weigh-ins.'),
 (r'^\.github/|^tools/|^tests/browser/(harness|builtin|upgrade)\.py$','high','The tests themselves','Plant two bugs of your own in a private copy. The tests must fail on both.'),
 (r'^tests/|\.(md|txt)$|^\.gitignore$','low','Tests and notes',''),
 (r'^privacy\.html$','normal','Privacy page','Jonathan reads the new wording.'),
 (r'^(index\.html|manifest\.webmanifest)$','normal','Install and start','Install the app from scratch on a phone and open it once with no signal.'),
 (r'^fitness\.html$|^(progression|workout|planner|cards)[\w-]*\.js$','normal','Workouts','On a phone, open the next workout, log a set, finish it and check History.'),
 (r'^tracker\.html$|^(tracker|food)[\w-]*\.(js|css)$|^zxing\.min\.js$','normal','Food','On a phone, log one food by search and one by barcode, then edit and delete one.'),
 (r'^(signals|analytics|report)[\w-]*\.(js|css)$','normal','Signals and Reports','Open Signals and Reports and compare two numbers with History.'),
 (r'\.(css|png|jpg|jpeg|svg|webp|mp4|woff2|ico)$|^scenes\.js$','normal','Look','Open the changed screens on a phone in light and dark mode.'),
 (r'^[\w.-]+\.js$','normal','App shell','Open every tab and the menu on a phone.'),
]
ORDER={'low':0,'normal':1,'high':2}

def plan(changes):
    """changes: {file name: text of the changed lines}. Returns (level, [(area, level, reason, check)])."""
    found={}
    for name,text in sorted(changes.items()):
        if name in EVERY_RELEASE:continue
        rule=next((r for r in RULES if re.search(r[0],name)),None)
        level,area,check=rule[1:] if rule else ('high','Not on the list',f'Nobody has said how risky `{name}` is. Test what it affects, then add it to tools/qa_plan.py.')
        reason=name
        if level=='normal' and re.search(r'\.(js|html)$',name) and SAVES.search(text):
            level,reason='high',name+' (touches saving or syncing)';check=check+' Then do the two-phone check: log on both, one offline, and confirm nothing is lost.'
        old=found.get(area)
        if not old or ORDER[level]>ORDER[old[0]]:found[area]=[level,[reason]+(old[1] if old else []),check]
        else:old[1].append(reason)
    top=max((v[0] for v in found.values()),key=ORDER.get,default='low')
    return top,[(a,*v) for a,v in sorted(found.items(),key=lambda x:-ORDER[x[1][0]])]

def report(changes):
    level,areas=plan(changes);out=[f'## QA plan: {level.upper()} risk','']
    if level=='low':out+=['Only tests or notes changed. Nothing to check by hand.','']
    else:
        out+=['**For Doogs to check by hand.** The automatic tests cover the rest.','','| Area | Risk | Check | Why |','|---|---|---|---|']
        out+=[f"| {a} | {l} | {c} | {', '.join(r[:4])+(f' and {len(r)-4} more' if len(r)>4 else '')} |" for a,l,r,c in areas if c]+['']
    if any(n.startswith('fitco-auth-worker/') for n in changes):out+=['**Merging this also puts a new sign-in server live** (`fitco-auth` on Cloudflare), not just the app.','']
    if not FAST_LANE_APPROVED:out+=['Doogs signs off every change until Jonathan approves the faster process.']
    elif level=='low':out+=['Doogs\' sign-off is not needed for this one.']
    out+=['Jonathan approves every merge.'];return '\n'.join(out)

def changed(base,head):
    git=lambda *a:subprocess.check_output(['git',*a],text=True,errors='replace')
    names=[n for n in git('diff','--name-only','--no-renames','-z',f'{base}...{head}').split('\0') if n]
    lines=lambda n:'\n'.join(l[1:] for l in git('diff','--no-renames','-U0',f'{base}...{head}','--',n).splitlines() if re.match(r'[+-](?![+-]{2} )',l))
    return {n:lines(n) if re.search(r'\.(js|html)$',n) and not n.endswith('.min.js') else '' for n in names}

if __name__=='__main__':
    if len(sys.argv)!=3:sys.exit(__doc__)
    print(report(changed(*sys.argv[1:])))
