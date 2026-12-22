"""Unit tests for verification gate: reject stale, failed, missing or wrong target deployment."""
import unittest
import json
import tempfile
from pathlib import Path
from unittest.mock import patch
import verify_release
from verify_release import verify_deployment, sha, digest, require_asset_bytes, git_main_ref

EXPECTED='a'*40
OTHER='b'*40
SITE='https://jsho27-jon.github.io/cut-tracker/'

class DeploymentTests(unittest.TestCase):
    def api(self,*,head=EXPECTED,deploy_sha=EXPECTED,state='success',site=SITE,include=True,env='github-pages'):
        def read(path):
            if path == '/git/ref/heads/main':
                return {'object':{'sha':head}}
            if path.startswith('/deployments?'):
                return [{'id':123,'sha':deploy_sha,'ref':'main','environment':env}] if include else []
            if path.startswith('/deployments/123/statuses'):
                return [{'state':state,'environment_url':site}]
            raise AssertionError(path)
        return read
    def verify(self,*,git_head=None,**k):
        actual=git_head if git_head is not None else k.get("head",EXPECTED)
        return verify_deployment(self.api(**k),lambda:actual,EXPECTED,SITE,0,sleep=lambda _:None)
    def test_exact_success(self):
        self.assertEqual(self.verify(),123)
    def test_stale_sha(self):
        with self.assertRaisesRegex(RuntimeError,'Timed out'):
            self.verify(deploy_sha=OTHER)
    def test_newer_main(self):
        with self.assertRaisesRegex(RuntimeError,'Main moved'):
            self.verify(head=OTHER)
    def test_stale_rest_corrected_by_git(self):
        self.assertEqual(self.verify(head=OTHER,git_head=EXPECTED),123)
    def test_matching_rest_cannot_hide_newer_git(self):
        with self.assertRaisesRegex(RuntimeError,'Main moved'):
            self.verify(head=EXPECTED,git_head=OTHER)
    def test_rest_disagreement_cannot_hide_wrong_git(self):
        with self.assertRaisesRegex(RuntimeError,'Main moved'):
            self.verify(head=OTHER,git_head='c'*40)
    def test_unavailable_git_blocks(self):
        def unavailable():
            raise TimeoutError("Git unavailable")
        with self.assertRaisesRegex(TimeoutError,'Git unavailable'):
            verify_deployment(self.api(),unavailable,EXPECTED,SITE,0,sleep=lambda _:None)
    def test_ref_parses_exact_authorized_transport(self):
        with patch.dict('os.environ',{'GH_TOKEN':'test-token','GITHUB_TOKEN':'test-token'}), patch.object(verify_release.subprocess,'check_output',return_value=EXPECTED+'\trefs/heads/main\n') as cmd:
            self.assertEqual(git_main_ref('jsho27-Jon/cut-tracker'),EXPECTED)
            self.assertEqual(cmd.call_args.args[0],['git','ls-remote','--exit-code','--refs','https://github.com/jsho27-Jon/cut-tracker.git','refs/heads/main'])
            self.assertEqual(cmd.call_args.kwargs['env']['GIT_TERMINAL_PROMPT'],'0')
            self.assertNotIn('GH_TOKEN',cmd.call_args.kwargs['env']); self.assertNotIn('GITHUB_TOKEN',cmd.call_args.kwargs['env'])
    def test_ref_rejects_missing_or_ambiguous_or_wrong_branch(self):
        for output in ('',EXPECTED+' refs/heads/dev',EXPECTED+' refs/heads/main\n'+OTHER+' refs/heads/main'):
            with self.subTest(output=output), patch.object(verify_release.subprocess,'check_output',return_value=output):
                with self.assertRaisesRegex(RuntimeError,'Ambiguous/missing'):
                    git_main_ref('jsho27-Jon/cut-tracker')
    def test_ref_rejects_unapproved_repository_before_network(self):
        with patch.object(verify_release.subprocess,'check_output') as cmd:
            with self.assertRaisesRegex(RuntimeError,'Unexpected Git reference repository'):
                git_main_ref('other/cut-tracker')
            cmd.assert_not_called()
    def test_missing_deployment(self):
        with self.assertRaisesRegex(RuntimeError,'Timed out'):
            self.verify(include=False)
    def test_non_pages(self):
        with self.assertRaisesRegex(RuntimeError,'Timed out'):
            self.verify(env='other')
    def test_failed(self):
        with self.assertRaisesRegex(RuntimeError,'terminal status'):
            self.verify(state='failure')
    def test_pending(self):
        with self.assertRaisesRegex(RuntimeError,'Timed out'):
            self.verify(state='in_progress')
    def test_wrong_site(self):
        with self.assertRaisesRegex(RuntimeError,'expected Pages site'):
            self.verify(site='https://unrelated.example/')
    def test_revision_valid(self):
        self.assertEqual(sha(EXPECTED),EXPECTED)
        with self.assertRaisesRegex(RuntimeError,'40-digit'):
            sha('deadbeef')
    def test_byte_exact(self):
        require_asset_bytes(b'asset',digest(b'asset'))
        with self.assertRaisesRegex(RuntimeError,'unexpected bytes'):
            require_asset_bytes(b'asset\n',digest(b'asset'))
    def test_git_main_advance_during_live_asset_checks_blocks_success(self):
        def get(url, token=None):
            if url.startswith("https://api.github.com/repos/jsho27-Jon/cut-tracker"):
                suffix=url.split("/cut-tracker",1)[1]
                return json.dumps(self.api()(suffix)).encode()
            if url.startswith(SITE):
                return b'index'
            raise AssertionError(url)
        with tempfile.TemporaryDirectory() as d, patch.dict('os.environ',{'GITHUB_REPOSITORY':'jsho27-Jon/cut-tracker'}), patch.object(verify_release,'ROOT',Path(d)), patch.object(verify_release,'get',side_effect=get), patch.object(verify_release,'git_main_ref',side_effect=[EXPECTED,OTHER]):
            Path(d,'version.js').write_text('test')
            with self.assertRaisesRegex(RuntimeError,'Main moved'):
                verify_release.live_checks(EXPECTED,{'index.html':digest(b'index')},OTHER,0)
    def test_checkout_sha_mismatch(self):
        with patch.dict('os.environ', {'GITHUB_SHA':EXPECTED}), patch('sys.argv',['verify_release.py','local']), patch.object(verify_release,'run',return_value=OTHER), patch.object(verify_release,'local_checks') as checks:
            with self.assertRaisesRegex(RuntimeError,'Checkout mismatch'):
                verify_release.main()
            checks.assert_not_called()

if __name__=='__main__':
    unittest.main()
