import unittest
from io import BytesIO
from types import SimpleNamespace
from test_world import demo

class Diagnostics(unittest.TestCase):
    def test_unmapped_fault(self):
        w=demo()
        w.diagnostics=[]
        p=SimpleNamespace(stdin=BytesIO(),stdout=BytesIO(b'0 0 0 0 0 1 0 22\n'))
        with self.assertRaisesRegex(RuntimeError,'22.*未定義'):
            w.tick(p)
        self.assertEqual(w.seq,0)
        self.assertTrue(w.diagnostics[-1][1].endswith(' 22'))
