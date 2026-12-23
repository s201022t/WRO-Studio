import unittest
from studio import Studio,tk
from probe import ROOT
from host import snapshot
from threading import Thread
from time import monotonic


class Window(unittest.TestCase):
    def test_views(self):
        root = tk.Tk()
        root.withdraw()
        self.addCleanup(root.destroy)
        s = Studio(root,restore=False)
        s.canvas.winfo_width = lambda: 960
        s.canvas.winfo_height = lambda: 600
        before = s.state()[:5]
        for tilted in [False, True]:
            s.view.set(tilted)
            s.draw()
            self.assertEqual(s.state()[:5],before)
            self.assertGreater(s.texture.width(),800)
        s.world.step(.2,.2)
        s.reset()
        self.assertEqual(s.state()[:5],before)

    def test_restore(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from packages import save_project
        root=tk.Tk()
        root.withdraw()
        self.addCleanup(root.destroy)
        s=Studio(root,restore=False)
        with TemporaryDirectory() as tmp:
            path=Path(tmp)/'portable.wproject'
            s.commit_field(s.world.field,123)
            save_project(path,s.m,s.assets)
            import subprocess,sys
            code="from packages import read_package;import sys;print(read_package(sys.argv[1])[0]['seed'])"
            self.assertEqual(subprocess.check_output([sys.executable,'-c',code,str(path)],timeout=10).strip(),b'123')
