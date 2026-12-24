import unittest
from tempfile import TemporaryDirectory
from io import BytesIO
from pathlib import Path
import json
from test_world import demo
from records import run_file
from data_tool import pack,holdout
from packages import ROOT,read_package,encode_package


class Sharing(unittest.TestCase):
    def test_pack(self):
        m,a,_=read_package(ROOT/'examples/demo.wfield')
        with TemporaryDirectory() as tmp:
            d=Path(tmp)
            (d/'mat.png').write_bytes(a['mat.png'])
            src=d/'manifest.json'
            out=d/'共有.wfield'
            m['assets'][0].pop('sha256')
            src.write_text(json.dumps(m))
            pack(src,out)
            self.assertEqual(read_package(out)[1],a)
            with self.assertRaises(FileExistsError): pack(src,out)
            m['assets'][0]['path']='../mat.png'
            src.write_text(json.dumps(m))
            with self.assertRaises(ValueError): pack(src,out)

    def test_independent(self):
        w=demo()
        cal=read_package(ROOT/'examples/demo.wcal')[0]
        digest=cal['sourceSha256']
        def simulate(active,reference=False):
            w.reset()
            w.calibrate(cal if active else None,digest)
            for _ in range(550): w.step(.2,.2)
            values=(cal['id'],cal['revision']) if active and not reference else (None,None)
            return read_package(BytesIO(run_file(w,digest,w.seed,'finished',*values)))
        ref=simulate(True,True)
        before=simulate(False)
        after=simulate(True)
        restored=simulate(False)
        self.assertEqual(before[1]['trace.csv'],restored[1]['trace.csv'])
        with self.assertRaises(ValueError): holdout(cal,ref,before,after)
        cal['holdoutRunIds']=[ref[0]['id']]
        result=holdout(cal,ref,before,after)
        self.assertTrue(result['rmseReduced'])
        self.assertEqual(result['corrected']['rmse_mm'],0)
        cal['revision']+=1
        with self.assertRaises(ValueError): holdout(cal,ref,before,after)

    def test_calibration_history(self):
        from records import remember_calibration
        data=(ROOT/'examples/demo.wcal').read_bytes()
        cal,a,_=read_package(BytesIO(data))
        with TemporaryDirectory() as tmp:
            folder=Path(tmp)
            previous=remember_calibration(folder,data)
            self.assertEqual(previous,remember_calibration(folder,data))
            cal['name']='異なる内容'
            with self.assertRaises(ValueError): remember_calibration(folder,encode_package(cal,a))
            cal['revision']+=1
            self.assertNotEqual(previous,remember_calibration(folder,encode_package(cal,a)))
            self.assertEqual(previous.read_bytes(),data)
        cal['conditions']['fieldSha256']='0'*64
        with self.assertRaises(ValueError): demo().calibrate(cal,cal['sourceSha256'])
