"""Windowsの開発ツールをインストール先に依存せず探索。"""
import os
from pathlib import Path
from shutil import which
import subprocess
import sys

ROOT=Path(__file__).resolve().parent


def compiler():
    tool=which('vcvars64.bat')
    if tool: return Path(tool)
    candidates=[]
    for key in ('ProgramFiles(x86)','ProgramFiles'):
        if not os.getenv(key): continue
        parent=Path(os.environ[key])/'Microsoft Visual Studio'
        vswhere=parent/'Installer/vswhere.exe'
        if vswhere.exists():
            try: result=subprocess.run([str(vswhere),'-latest','-products','*','-requires',
                'Microsoft.VisualStudio.Component.VC.Tools.x86.x64','-property','installationPath','-utf8'],
                stdout=subprocess.PIPE,timeout=5,creationflags=subprocess.CREATE_NO_WINDOW)
            except (OSError,subprocess.TimeoutExpired): location=''
            else: location=result.stdout.decode('utf-8-sig','replace').strip() if result.returncode==0 else ''
            vc=Path(location)/'VC/Auxiliary/Build/vcvars64.bat'
            if location and vc.is_absolute() and vc.is_file(): return vc
        for vc in parent.glob('*/*/VC/Auxiliary/Build/vcvars64.bat'):
            if vc.is_file(): candidates.append(vc)
    def version(vc):
        name=vc.parents[4].name
        # 混在する年号とメジャー番号を同じ順序にする
        return {'2017':15,'2019':16,'2022':17,'2026':18}.get(name,int(name) if name.isdecimal() else 0)
    return max(candidates,key=version,default=None)


def node():
    candidates=[which('node.exe'),ROOT/'tools/node/node.exe',
                Path.home()/'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe']
    return next((str(p) for p in candidates if p and Path(p).is_file()),None)


def motion():
    for folder in (os.getenv('WRO_MOTION_INCLUDE'),ROOT/'local-data/motion/include',
                   ROOT.parent/'WRO2027/Robot/include',ROOT/'WRO2027/Robot/include'):
        if folder and (Path(folder)/'motion.h').exists(): return Path(folder).resolve()
    return next((ROOT/'references/test-robot/source').glob('WRO2027-main*.zip'),ROOT/'local-data/motion/include')


def editor():
    cmd=which('code.cmd')
    paths=[Path(cmd).parent.parent/'Code.exe'] if cmd else []
    for key in ('LOCALAPPDATA','ProgramFiles','ProgramFiles(x86)'):
        if os.getenv(key):
            base=Path(os.environ[key])
            if key=='LOCALAPPDATA': base/='Programs'
            paths.append(base/'Microsoft VS Code/Code.exe')
    return next((p for p in paths if p.is_file()),None)


def report():
    return '\n'.join(f'{name}　{v or "未検出"}' for name,v in [
        ('Python',sys.version.split()[0]),('Node.js',node()),('MSVC',compiler()),
        ('MOTION',motion() if motion().is_file() or (motion()/'program.h').exists() else None)])


if __name__=='__main__': print(report())
