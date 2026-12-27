"""ユーザー指摘の固定点再起動と実コースのV7ラインを回帰対象にする。"""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from io import BytesIO

from dots import save_profile,load_profile,bind_points
from line_network import known_network
from packages import ROOT,read_package


class UserRegression(unittest.TestCase):
    def test_fixed_points_disk(self):
        f=dict(id='senior',size_mm=[2362,1143])
        p=dict(id='test',name='手動',source='manual',x=321,y=456)
        with TemporaryDirectory() as d:
            directory=Path(d)
            save_profile(directory,f,[p])
            # No project save and no shared in-memory state.
            m=dict(targets=[dict(pointId='test',xy_mm=[0,0])])
            bind_points(m,load_profile(directory,f))
            self.assertEqual(m['targets'][0]['xy_mm'],[321,456])
            save_profile(directory,f,[])
            self.assertEqual(load_profile(directory,f),[])
            with self.assertRaises(FileNotFoundError):
                load_profile(directory,dict(f,id='junior'))

    def test_v7_senior_graph(self):
        import numpy as np
        import pypdfium2 as pdf
        p=next((ROOT/'references/wro-official/2026/senior').glob('*Printing-File.pdf'))
        doc=pdf.PdfDocument(p)
        bitmap=doc[0].render(scale=25.4/72)
        image=np.asarray(bitmap.to_pil().convert('RGB').resize((2362,1143)))
        graph=known_network(dict(profile='senior-2026',size_mm=[2362,1143]))
        self.assertEqual(len(graph['points']),54)
        self.assertEqual(len(graph['lines']),52)
        for edge in graph['lines']:
            x=int((edge['a']['x']+edge['b']['x'])/2)
            y=int((edge['a']['y']+edge['b']['y'])/2)
            self.assertLess(image[1142-y,x].mean(),102)
        doc.close()

    def test_real_senior_line(self):
        # Requires installed Windows runtime; test the complete public candidates API.
        from import_season import field
        from route import candidates,cpp
        from PIL import Image
        import numpy as np
        f,assets,_=read_package(BytesIO(field('senior')))
        r,_,_=read_package(ROOT/'examples/wro-sample.wrobot','robot')
        image=np.asarray(Image.open(BytesIO(assets[f['mat']])).convert('RGB'))
        def sample(x,y):
            if not (0<=x<2362 and 0<=y<1143): return 1
            return float(image[1142-int(y),int(x)].mean()/255)
        q=next(q for q in known_network(f)['points'] if q['id']=='graph-n-9')
        plans=candidates(r,f,[dict(xy_mm=[q['x'],q['y']],pointId='line-'+q['id'],yaw_rad=None,mode='auto',stop=True)],Event(),sample)
        self.assertTrue(any(c['kind']=='line' for c in plans[0]))
        self.assertIn('line(',cpp(plans[0]))
