import unittest, tempfile, json, os
from unittest.mock import patch
from pathlib import Path
import inp_backup as backup
import inp_monitor as monitor

class Checks(unittest.TestCase):
    def test_health(self):
        with patch('inp_monitor.build_opener') as client:
            resp=client.return_value.open.return_value.__enter__.return_value
            resp.status=200
            resp.read.return_value=b'ok'
            self.assertGreaterEqual(monitor.probe('https://example.test'),0)
            resp.read.return_value=b'<html>'
            with self.assertRaises(ValueError):monitor.probe('https://example.test')
            resp.status=503
            with self.assertRaises(ValueError):monitor.probe('https://example.test')
    def test_alarm(self):
        with tempfile.TemporaryDirectory() as tmp, patch('inp_monitor.probe',side_effect=[TimeoutError(),4000,42]):
            for expected,code in [('CHECK',0),('ALARM',2),('RECOVERED',0)]:
                self.assertEqual(monitor.run('https://example.test',Path(tmp)),code)
                self.assertEqual(json.loads((Path(tmp)/'status.json').read_text())['event'],expected)
    def test_origin(self):
        for origin in ('http://example.test','https://example.test/?id=1','https://example.test/path'):
            with self.assertRaises(ValueError):monitor.probe(origin)
    def test_no_credentials(self):
        with patch.dict(os.environ,{},clear=True),tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):backup.backup(Path(tmp))
    def test_corrupt(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)/'app.dump'
            p.write_bytes(b'original')
            p.with_suffix('.sha256').write_text(backup.digest(p))
            p.write_bytes(b'changed')
            with self.assertRaises(ValueError):backup.verify(p)
if __name__=='__main__':unittest.main()
