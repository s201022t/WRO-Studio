import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from types import SimpleNamespace
from studio import Studio,tk,dots
from packages import save_project,read_package

class Fixed(unittest.TestCase):
    def test_profile(self):
        root=tk.Tk()
        self.addCleanup(root.destroy)
        root.withdraw()
        s=Studio(root,False)
        s.canvas.winfo_width=lambda:900
        s.canvas.winfo_height=lambda:650
        s.mode.set('経路')
        s.switch()
        s.edit.set(True)
        p=dict(id='p',x=320,y=250,name='経由',source='manual')
        dots.apply_points(s,[p])
        def click(x,y):
            u,v=s.project_point(x,y)
            return SimpleNamespace(x=round(u)+1,y=round(v))
        s.add(click(320,250))
        self.assertEqual(s.m['targets'][-1]['pointId'],'p')
        dots.apply_points(s,[dict(p,x=335)])
        self.assertEqual(s.m['targets'][-1]['xy_mm'],[335,250])
        with TemporaryDirectory() as d:
            file=Path(d)/'固定.wproject'
            save_project(file,s.m,s.assets)
            m,_,_=read_package(file,'project')
            self.assertEqual(m['fixedPoints'][0]['x'],335)
            self.assertEqual(m['targets'][-1]['pointId'],'p')
        s.add(click(335,250))
        s.move_target(click(410,250))
        self.assertNotIn('pointId',s.m['targets'][-1])
        self.assertAlmostEqual(s.m['targets'][-1]['xy_mm'][0],410,delta=4)
        for bad in ([p,p],[dict(p,x=-1)],[dict(p,y=float('nan'))]):
            with self.assertRaises(ValueError): dots.apply_points(s,bad)
