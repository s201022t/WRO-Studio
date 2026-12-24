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

    def test_crop(self):
        root=tk.Tk()
        root.withdraw()
        self.addCleanup(root.destroy)
        s=Studio(root,restore=False)
        if not s.renderer: self.skipTest('OpenGL非対応')
        s.canvas.winfo_width=lambda:800
        s.canvas.winfo_height=lambda:650
        for tilt,pan in [(0,(0,0)),(.7,(0,80)),(.4,(0,-180))]:
            s.view.set(bool(tilt))
            s.tilt=tilt
            s.pan=pan
            s.draw()
            top,rows=s.renderer.band
            full=s.renderer.fbo.read(components=4,alignment=1)
            import numpy as np
            rgba=np.frombuffer(full,dtype=np.uint8).reshape(650,800,4)
            self.assertTrue(np.all(rgba[:top]==rgba[0,0]))
            self.assertTrue(np.all(rgba[top+rows:]==rgba[-1,0]))
            self.assertEqual(s.texture.height(),rows)
            from PIL import ImageTk
            for _ in range(150): s.world.step(.12,.15)
            s.pose=s.state()
            s.draw()
            self.assertLess(s.renderer.patch[2],800)
            partial=np.asarray(ImageTk.getimage(s.texture))
            s.renderer.previous=None
            s.draw()
            np.testing.assert_array_equal(partial,np.asarray(ImageTk.getimage(s.texture)))

    @unittest.skipUnless(__import__('sys').platform=='win32','Windows専用')
    def test_timer_cleanup(self):
        from unittest.mock import patch
        from studio import playback_timer
        with patch('ctypes.windll.winmm') as mm:
            mm.timeBeginPeriod.return_value=0
            with self.assertRaises(RuntimeError), playback_timer():
                raise RuntimeError('停止')
            mm.timeEndPeriod.assert_called_once_with(1)
            mm.timeBeginPeriod.return_value=1
            with playback_timer(): pass
            self.assertEqual(mm.timeEndPeriod.call_count,1)
