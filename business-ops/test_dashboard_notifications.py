import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from monitor import notify
from seo_summary import send_once

class DashboardNotifications(unittest.TestCase):
    def test_monitor_push_does_not_link_to_archivable_setup_chat(self):
        config={'thread':'old-setup-chat','notification_destination':'dashboard'}
        result=SimpleNamespace(returncode=0,stdout=json.dumps({'channels':['mobile']}))
        with patch('monitor.subprocess.run',return_value=result) as run:
            self.assertTrue(notify(config,'health',['Example issue'])['mobile_delivered'])
        self.assertNotIn('--thread',run.call_args.args[0])

    def test_weekly_push_uses_bb_and_accepted_delivery_is_deduplicated(self):
        config={'thread':'old-setup-chat','notification_destination':'dashboard'}
        result=SimpleNamespace(returncode=0,stdout=json.dumps({'channels':['mobile']}))
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);(root/'reports').mkdir()
            with patch('seo_summary.subprocess.run',return_value=result) as run:
                self.assertTrue(send_once(root,config,'report:example','Report','Open dashboard')['mobile_accepted'])
                self.assertTrue(send_once(root,config,'report:example','Report','Open dashboard')['duplicate_suppressed'])
                run.assert_called_once()
                self.assertNotIn('--thread',run.call_args.args[0])

if __name__=='__main__':
    unittest.main()
