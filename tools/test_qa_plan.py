import unittest
from qa_plan import plan,report
class QaPlan(unittest.TestCase):
    def test_notes_and_tests_are_low(self):self.assertEqual(plan({'README.md':'','tests/sync-merge.test.cjs':'save()'})[0],'low')
    def test_version_files_alone_are_low(self):self.assertEqual(plan({'sw.js':'fetch(','version.js':'','qa-tests.js':''})[0],'low')
    def test_a_colour_change_is_normal(self):self.assertEqual(plan({'shell.css':'color:red'})[0],'normal')
    def test_a_wording_change_in_workouts_is_normal(self):self.assertEqual(plan({'fitness.html':'<h2>Finish workout</h2>'})[0],'normal')
    def test_touching_saving_in_the_same_file_is_high(self):
        for line in ("ls.set('cpb-state',state)","enqueue({t:'write'})","localStorage.removeItem('x')","await flush()"):self.assertEqual(plan({'fitness.html':line})[0],'high',line)
    def test_sign_in_saving_settings_and_the_gate_are_high(self):
        for name in ('auth.js','guard.js','fitco-auth-worker/worker.js','sync-merge.js','config.js','.github/workflows/pull-request.yml','tools/qa_plan.py','tests/browser/harness.py'):self.assertEqual(plan({name:''})[0],'high',name)
    def test_an_unknown_file_is_high(self):self.assertEqual(plan({'surprise.wasm':''})[0],'high')
    def test_one_risky_file_makes_the_whole_change_high(self):self.assertEqual(plan({'README.md':'','shell.css':'','auth.js':''})[0],'high')
    def test_the_report_warns_when_the_sign_in_server_goes_live(self):
        self.assertIn('new sign-in server live',report({'fitco-auth-worker/worker.js':''}));self.assertNotIn('new sign-in server live',report({'shell.css':''}))
    def test_jonathan_approves_every_merge(self):self.assertIn('Jonathan approves every merge',report({'README.md':''}))
if __name__=='__main__':unittest.main()
