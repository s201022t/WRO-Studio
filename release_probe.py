"""直前に自分でビルドした配布ZIPを同一PCで試験する。"""
from pathlib import Path
from hashlib import sha256
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from build_release import files,root,pinned,compile_example
import subprocess,sys,os

path=Path(sys.argv[1])
if path.name!='WRO-Studio-'+sha256(path.read_bytes()).hexdigest()[:16]+'.zip':
    raise ValueError('ファイル名と内容が一致しません')
with TemporaryDirectory(prefix='配布 試験 ',dir=root/'dist') as dest:
    with ZipFile(path) as z:
        binary=compile_example(dest)
        if z.read('sample.exe')!=binary or z.read('first_run.py')!=pinned(binary):
            raise ValueError('同梱サンプルが再ビルドと一致しません')
        if sorted(z.namelist())!=sorted(files+['sample.exe']) or any(z.read(k)!=(root/k).read_bytes() for k in files if k!='first_run.py'):
            raise ValueError('現在のソースと異なります')
        z.extractall(dest)
    env=dict(os.environ,PYTHONUTF8='1',PYTHONNOUSERSITE='1')
    if '--fresh' in sys.argv:
        env.pop('PYTHONPATH',None)
        env['WRO_PYTHON']=sys.executable
        env['PIP_INDEX_URL']='https://pypi.org/simple'
        subprocess.run(['cmd.exe','/d','/c','setup.cmd'],cwd=dest,env=env,stdin=subprocess.DEVNULL,check=True,timeout=300)
        env['PYTHONPATH']=str(Path(dest)/'.deps')
    else:
        env['PYTHONPATH']=str(root/'.deps')
    for k in ['integrated_probe.py','control_probe.py']:
        (Path(dest)/k).write_bytes((root/k).read_bytes())
    env.setdefault('WRO_MOTION_INCLUDE',str(root.parent/'WRO2027/Robot/include'))
    subprocess.run([sys.executable,'integrated_probe.py','--portable'],cwd=dest,env=env,check=True,timeout=80)
