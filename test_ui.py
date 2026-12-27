import unittest
from studio import Studio,tk
from probe import ROOT
from host import snapshot
from threading import Thread
from time import monotonic


class Window(unittest.TestCase):
    def test_sidebar_focus(self):
        root=tk.Tk()
        self.addCleanup(root.destroy)
        root.tk.call('tk','scaling',2)
        s=Studio(root,False)
        root.geometry('1100x510')
        s.mode.set('フィールド')
        s.switch()
        root.update()
        controls=s.panels['フィールド'].winfo_children()
        controls[0].event_generate('<MouseWheel>',delta=-120,x=4,y=4)
        root.update()
        self.assertGreater(s.options.yview()[0],0)
        for button in (controls[-1],controls[1]):
            button.focus_force()
            root.update()
            self.assertEqual(root.focus_get(),button)
            y=button.winfo_rooty()-s.options.winfo_rooty()
            self.assertGreaterEqual(y,0)
            self.assertLessEqual(y+button.winfo_height(),s.options.winfo_height())

    def test_speed_choice(self):
        import course_ui_probe as probe
        from route import cpp
        root=tk.Tk()
        self.addCleanup(root.destroy)
        from unittest.mock import patch
        s=Studio(root,False)
        bindings=patch.multiple(probe,root=root,s=s,create=True)
        bindings.start()
        self.addCleanup(bindings.stop)
        s.mode.set('経路')
        s.switch()
        root.update()
        s.m['targets']=[dict(mode='auto',xy_mm=[650,350],yaw_rad=0,stop=False),
                        dict(mode='auto',xy_mm=[850,350],yaw_rad=0,stop=True)]
        probe.click('経路検索')
        probe.wait()
        self.assertIn('最大10%',s.choice.get())
        self.assertIn('最大10%',s.estimate.get())
        import os
        if os.getenv('WRO_QUALITY_OUTPUT'):
            from PIL import ImageGrab
            from pathlib import Path
            root.lift()
            root.update()
            x,y=root.winfo_rootx(),root.winfo_rooty()
            ImageGrab.grab(bbox=(x,y,x+root.winfo_width(),y+root.winfo_height())).save(
                Path(os.environ['WRO_QUALITY_OUTPUT'])/'speed-choice.png')
        self.assertIn('shift(',cpp(s.commands))
        self.assertIn('pass();',cpp(s.commands))
        s.choice.current(1)
        s.choice.event_generate('<<ComboboxSelected>>')
        root.update()
        self.assertIn('最大5%',s.choice.get())
        self.assertNotIn('最大10%',s.estimate.get())
        self.assertIn(', 5); pass();',cpp(s.commands))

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
        s.running=True
        for tilt,pan in [(0,(0,0)),(.7,(0,80)),(.4,(0,-180))]:
            s.view.set(bool(tilt))
            s.tilt=tilt
            s.pan=pan
            s.draw()
            background=s.canvas.find_all()[0]
            count=len(s.canvas.find_all())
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
            self.assertEqual(s.canvas.find_all()[0],background)
            self.assertEqual(len(s.canvas.find_all()),count)
            self.assertLess(s.renderer.patch[2],800)
            partial=np.asarray(ImageTk.getimage(s.texture))
            batch=s.pose[5]
            prior=batch.centers.copy()
            s.draw()
            np.testing.assert_array_equal(batch.centers,prior)
            s.pose=(*s.pose[:5],list(batch))
            s.renderer.previous=None
            s.draw()
            np.testing.assert_array_equal(partial,np.asarray(ImageTk.getimage(s.texture)))

    def test_band_margin(self):
        import numpy as np
        from viewport import matrix
        root=tk.Tk()
        root.withdraw()
        self.addCleanup(root.destroy)
        renderer=Studio(root,restore=False).renderer
        if not renderer: self.skipTest('OpenGL非対応')
        size=(800,650)
        field=(1000,300)
        camera,scale=matrix(*field,*size,1,(0,0),0,0)
        def render(offset):
            part=('item_probe',np.array([500,-40-offset/scale,10]),np.eye(3),np.ones(3)*10)
            renderer.render(size,field,camera,[part])
            return renderer.band
        initial=render(0)
        for offset in (1,2,1,5,0):
            self.assertEqual(render(offset),initial)
            self.assertLess(renderer.patch[2],size[0])
        self.assertGreater(render(24)[1],initial[1])
        partial=renderer.fbo.read(components=4)
        renderer.previous=None
        render(24)
        self.assertEqual(partial,renderer.fbo.read(components=4))
        renderer.pixel_threshold=.1
        prior=renderer.previous
        for offset in (24.04,24.08):
            render(offset)
            self.assertIs(renderer.previous,prior)
        render(24.12)
        self.assertIsNot(renderer.previous,prior)
        renderer.pixel_threshold=0
        prior=renderer.previous
        render(24.13)
        self.assertIsNot(renderer.previous,prior)
        from scene import Shapes
        names,centers,rotations,_=renderer.previous
        shifted=centers.copy()
        shifted[:,0]+=.04/scale
        batch=Shapes(names[2][0],shifted,rotations,np.full((1,3),10.))
        renderer.refresh_tick=0
        renderer.pixel_threshold=.1
        for _ in range(7):
            self.assertIsNone(renderer.render(size,field,camera,batch))
        self.assertIsNotNone(renderer.render(size,field,camera,batch))
        renderer.pixel_threshold=0
        self.assertIsNone(renderer.render(size,field,camera,batch))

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

    def test_camera_and_robot(self):
        root=tk.Tk()
        self.addCleanup(root.destroy)
        root.withdraw()
        s=Studio(root,False)
        if not s.renderer: self.skipTest('OpenGL非対応')
        s.canvas.winfo_width=lambda:900
        s.canvas.winfo_height=lambda:600
        start=s.state()[:5]
        s.mode.set('機体')
        s.switch()
        self.assertTrue(s.preview_active)
        self.assertEqual(set(s.renderer.bounds[0]),set(s.world.scene.robot_geoms))
        s.rotate_view()
        s.mode.set('経路')
        s.switch()
        s.view.set(False)
        for _ in range(4):
            s.rotate_view()
            x,y=s.project_point(400,250)
            from types import SimpleNamespace
            xx,yy=s.coordinate(SimpleNamespace(x=x,y=y))
            self.assertAlmostEqual(xx,400)
            self.assertAlmostEqual(yy,250)
        self.assertEqual(start,s.state()[:5])

    def test_visual_object(self):
        import trimesh
        root=tk.Tk()
        self.addCleanup(root.destroy)
        root.withdraw()
        s=Studio(root,False)
        mesh=trimesh.creation.box(extents=[22,34,10]).triangles
        s.install_model(mesh,700,700,.15,.4)
        self.assertEqual(s.world.field['objects'][-1]['shape']['size_mm'],[22,34,10])
        self.assertIn('item1',s.visuals)
        with self.assertRaises(ValueError): s.install_model(mesh,700,700,.15,.4)
        self.assertEqual(len(s.world.field['objects']),2)
