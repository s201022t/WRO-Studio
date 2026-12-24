from threading import Event
from unittest import TestCase
from test_world import demo
from first_run import launch_sample

class Example(TestCase):
    def test_no_compiler(self):
        world=demo()
        with launch_sample(Event()) as p:
            while not world.tick(p): pass
            self.assertEqual(p.wait(1),0)
        self.assertGreater(world.x,390)
        self.assertLess(world.x,420)
        self.assertEqual(world.seq,3502)
        self.assertFalse(world.touched)

    def test_window(self):
        from studio import Studio,tk,ttk
        from time import monotonic
        import first_run
        root=tk.Tk()
        self.addCleanup(root.destroy)
        s=Studio(root,False)
        root.update()
        self.assertEqual(s.program.get(),first_run.LABEL)
        buttons={b.cget('text'):b for frame in root.winfo_children() for b in frame.winfo_children() if isinstance(b,ttk.Button)}
        def click(name):
            buttons[name].invoke()
            root.update()
        def finish():
            start=monotonic()
            while s.running:
                root.update()
                root.after(2)
                self.assertLess(monotonic()-start,15)
        buttons['実行'].invoke()
        root.after(250,lambda:buttons['停止'].invoke())
        finish()
        self.assertIn('停止',s.status.get())
        click('リセット')
        self.assertEqual(s.world.seq,0)
        click('実行')
        finish()
        self.assertIn('完了',s.status.get())
        self.assertEqual(s.world.seq,3502)
