import tempfile
import unittest
from pathlib import Path
from tools import quality_gate as q


class GateTests(unittest.TestCase):
    def test_selection(self):
        gates=q.load()
        self.assertEqual({g['id'] for g in q.selected(gates,['portable'])},{'harness','schemas','packages','v7'})
        self.assertEqual(q.selected(gates,['all']),gates)
        for g in gates:
            self.assertGreater(g['timeout'],0)
            self.assertTrue(g['acceptance'])
            if g['command'][0]=='{python}' and g['command'][1]!='-m':
                self.assertTrue((q.ROOT/g['command'][1]).is_file(),g['id'])

    def test_outcomes(self):
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)
            def run(code,**kw):
                g=dict(id='test',command=['{python}','-c',code],acceptance=['TEST'],timeout=2)
                g.update(kw)
                return q.execute(g,out)
            self.assertEqual(run('print(42)')['status'],'PASS')
            self.assertEqual(run('raise SystemExit(7)')['status'],'FAIL')
            self.assertEqual(run('print(42)',files=['not-existing-fixture'])['status'],'BLOCKED')
            self.assertEqual(run('print(42)',trusted_motion=True)['status'],'BLOCKED')
            self.assertEqual(run("print('OK (skipped=1)')",unittest=True)['status'],'BLOCKED')
            self.assertEqual(run('print(42)',visual_review=True)['status'],'BLOCKED')
            self.assertEqual(run('import time; time.sleep(3)',timeout=.1)['returncode'],124)
            self.assertEqual(run("print('2D fps p5/50/95 [50. 60. 70.]');print('3D fps p5/50/95 [20. 31. 40.]')",fps={'2D':60,'3D':30})['status'],'PASS')
            self.assertEqual(run('print(42)',fps={'2D':60})['status'],'FAIL')
