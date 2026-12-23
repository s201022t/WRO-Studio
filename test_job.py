import unittest
import sys
import threading
from winjob import child


class Job(unittest.TestCase):
    def test_deadline(self):
        with self.assertRaises(TimeoutError):
            with child([sys.executable,'-c','while True: pass'], '.', threading.Event(), .2) as p:
                p.wait()

    def test_stop(self):
        stop = threading.Event()
        with self.assertRaises(InterruptedError):
            with child([sys.executable,'-c','while True: pass'], '.', stop, 5) as p:
                stop.set()
                p.wait(timeout=1)

    def test_restart(self):
        with child([sys.executable,'-c','print(42)'], '.', threading.Event(), 5) as p:
            self.assertEqual(p.communicate()[0].strip(), b'42')

    def test_descendant(self):
        import ctypes
        from ctypes.wintypes import HANDLE,DWORD
        kernel=ctypes.WinDLL('kernel32')
        kernel.OpenProcess.restype=HANDLE
        kernel.WaitForSingleObject.argtypes=[HANDLE,DWORD]
        kernel.CloseHandle.argtypes=[HANDLE]
        code="import subprocess,sys,time;p=subprocess.Popen([sys.executable,'-c','import time;time.sleep(60)']);print(p.pid,flush=True);time.sleep(60)"
        stop=threading.Event()
        with self.assertRaises(InterruptedError):
            with child([sys.executable,'-c',code],'.',stop,5) as p:
                handle=kernel.OpenProcess(0x100000,False,int(p.stdout.readline()))
                self.assertTrue(handle)
                self.addCleanup(kernel.CloseHandle,handle)
                stop.set()
                p.wait(timeout=1)
        self.assertEqual(kernel.WaitForSingleObject(handle,1000),0)
