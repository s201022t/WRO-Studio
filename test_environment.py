from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
import subprocess
import environment


class Compiler(TestCase):
    def test_detection(self):
        with TemporaryDirectory() as tmp, patch('environment.which',return_value=None):
            base=Path(tmp)
            roots={'ProgramFiles(x86)':str(base/'old'),'ProgramFiles':str(base/'new')}
            def install(folder):
                vc=folder/'VC/Auxiliary/Build/vcvars64.bat'
                vc.parent.mkdir(parents=True)
                vc.touch()
                return vc
            with patch.dict('os.environ',roots), patch('environment.subprocess.run') as run:
                self.assertIsNone(environment.compiler())
                old=base/'old/Microsoft Visual Studio'
                install(old/'2019/Community')
                new=install(base/'new/Microsoft Visual Studio/18/BuildTools')
                where=old/'Installer/vswhere.exe'
                where.parent.mkdir()
                where.touch()
                run.side_effect=subprocess.TimeoutExpired('vswhere',5)
                self.assertEqual(environment.compiler(),new)
                run.side_effect=None
                path=base/'別の場所/開発用'
                expected=install(path)
                run.return_value=subprocess.CompletedProcess([],0,(str(path)+'\n').encode('utf-8-sig'))
                self.assertEqual(environment.compiler(),expected)
                run.return_value=subprocess.CompletedProcess([],1,b'')
                self.assertEqual(environment.compiler(),new)
