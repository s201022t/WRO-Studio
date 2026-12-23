"""Windows Job Object で起動前に子孫を含む停止範囲を確定する。"""
import ctypes as c
from ctypes.wintypes import HANDLE, DWORD, BOOL
import subprocess
import os
import threading
from contextlib import contextmanager

kernel = c.WinDLL('kernel32', use_last_error=True)


def api(name, result, *args):
    fn = getattr(kernel, name)
    fn.argtypes, fn.restype = args, result
    return fn


create = api('CreateJobObjectW', HANDLE, HANDLE, c.c_wchar_p)
configure = api('SetInformationJobObject', BOOL, HANDLE, DWORD, HANDLE, DWORD)
assign = api('AssignProcessToJobObject', BOOL, HANDLE, HANDLE)
terminate = api('TerminateJobObject', BOOL, HANDLE, DWORD)
close = api('CloseHandle', BOOL, HANDLE)
resume = c.WinDLL('ntdll').NtResumeProcess
resume.argtypes = [HANDLE]


@contextmanager
def child(args, cwd, stop, seconds):
    if stop.is_set():
        raise InterruptedError('停止しました')
    job = create(None, None)
    if not job:
        raise c.WinError(c.get_last_error())
    proc = watcher = None
    finished = threading.Event()
    timed_out = threading.Event()

    def guard():
        from time import monotonic
        deadline = monotonic() + seconds
        while not finished.wait(.02):
            if stop.is_set() or monotonic() >= deadline:
                if not stop.is_set():
                    timed_out.set()
                terminate(job, 1)
                return

    try:
        # JOBOBJECT_EXTENDED_LIMIT_INFORMATION (Win64), KILL_ON_JOB_CLOSE
        if c.sizeof(HANDLE) != 8:
            raise RuntimeError('64ビット版 Python が必要です')
        limits = (DWORD * 36)()
        limits[4] = 0x2000
        if not configure(job, 9, limits, c.sizeof(limits)):
            raise c.WinError(c.get_last_error())
        allowed = {'SYSTEMROOT','WINDIR','PATH','PATHEXT','COMSPEC','PROGRAMFILES',
                   'PROGRAMFILES(X86)','PROGRAMW6432','TEMP','TMP','LOCALAPPDATA','APPDATA',
                   'USERPROFILE','PROGRAMDATA','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS',
                   'SYSTEMDRIVE','PYTHONUTF8','PLATFORMIO_CORE_DIR','PLATFORMIO_PLATFORMS_DIR',
                   'PLATFORMIO_PACKAGES_DIR','PLATFORMIO_SETTING_ENABLE_TELEMETRY',
                   'PLATFORMIO_SETTING_CHECK_PLATFORMIO_INTERVAL','PLATFORMIO_SETTING_CHECK_PLATFORMS_INTERVAL',
                   'PLATFORMIO_SETTING_CHECK_LIBRARIES_INTERVAL'}
        env = {k:v for k,v in os.environ.items() if k.upper() in allowed}
        proc = subprocess.Popen(args, cwd=cwd, env=env, creationflags=4 | subprocess.CREATE_NO_WINDOW,
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        if not assign(job, proc._handle):
            raise c.WinError(c.get_last_error())
        watcher = threading.Thread(target=guard)
        watcher.start()
        if resume(proc._handle):
            raise RuntimeError('プロセスを開始できません')
        try:
            yield proc
        finally:
            if timed_out.is_set():
                raise TimeoutError('制限時間を超えました')
            if stop.is_set():
                raise InterruptedError('停止しました')
    finally:
        finished.set()
        if watcher:
            watcher.join()
        close(job)
        if proc:
            if proc.poll() is None:
                proc.kill()
            proc.wait()
            proc.stdout.close()
            proc.stdin.close()
