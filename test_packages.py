import unittest
import tempfile
from packages import ROOT, read_package, save_project, KINDS, ZipFile, BytesIO


class Packages(unittest.TestCase):
    def setUp(self):
        self.m, self.a, self.c = read_package(ROOT/'examples/demo.wproject')

    def test_samples(self):
        for ext, kind in KINDS.items():
            self.assertEqual(read_package(ROOT/f'examples/demo.{ext}')[0]['kind'], kind)

    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as d:
            path = ROOT / d / '試験.wproject'
            self.m['revision'] += 1
            save_project(path,self.m,self.a)
            self.assertEqual(read_package(path), (self.m,self.a,self.c))
            with self.assertRaises(FileExistsError):
                save_project(path,self.m,self.a)

    def test_bad_paths(self):
        for name in ('../x','C:/x','/x','a\\b'):
            b = BytesIO()
            with ZipFile(b,'w') as z:
                z.writestr('a/b' if name.endswith('b') else name,b'')
            with self.assertRaises(ValueError):
                read_package(BytesIO(b.getvalue().replace(b'a/b', name.encode())) if name.endswith('b') else b)

    def test_invalid(self):
        with tempfile.TemporaryDirectory() as d:
            path = ROOT / d / 'invalid.wproject'
            self.m['robot']['revision'] += 1
            with self.assertRaisesRegex(ValueError,'参照'):
                save_project(path,self.m,self.a)
            self.a['demo.wrobot'] += b'x'
            with self.assertRaisesRegex(ValueError,'破損'):
                save_project(path,self.m,self.a)
            self.assertFalse(path.exists())


    def test_metrics(self):
        from metrics import compare,trace
        a=read_package(ROOT/'examples/demo.wrun')
        b=read_package(ROOT/'examples/demo.wrun')
        self.assertEqual(compare(a,b)['rmse_mm'],0)
        b[0]['seed']+=1
        with self.assertRaises(ValueError): compare(a,b)
        with self.assertRaises(ValueError):
            trace(a[1]['trace.csv']+b'0,1,2,3,,,observed\n')

    def test_hostile(self):
        from zipfile import ZipInfo,ZIP_DEFLATED
        from jsonschema import ValidationError
        import json
        for case in ('version','missing','huge','link','duplicate'):
            b=BytesIO()
            with ZipFile(b,'w',ZIP_DEFLATED) as z:
                z.writestr('manifest.json',json.dumps(dict(self.m,schemaVersion=99) if case=='version' else self.m))
                if case=='huge': z.writestr('large',bytes(1_000_000))
                if case=='link':
                    link=ZipInfo('link')
                    link.external_attr=0o120777<<16
                    z.writestr(link,'somefile')
                if case=='duplicate': z.writestr('MANIFEST.JSON','{}')
            with self.subTest(case=case),self.assertRaises((ValueError,KeyError,ValidationError)):
                read_package(b)

    def test_generic_field(self):
        from packages import encode_package
        f,a,_=read_package(ROOT/'examples/demo.wfield')
        f.update(id='custom',scoreRules=[dict(id='full',objectId='block',zone_mm=[100,200,500,600],points=8,placement='inside')])
        f['shuffle']['zones_mm']={'block':[110,210,480,560]}
        self.assertEqual(read_package(BytesIO(encode_package(f,a)))[0],f)
        f['shuffle']['zones_mm']['block'][2]=3000
        with self.assertRaises(ValueError): encode_package(f,a)
