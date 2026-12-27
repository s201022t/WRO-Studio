import ast
import unittest
from pathlib import Path
from design_tokens import SPACING, space, TEXT, SURFACE, PRIMARY, ON_PRIMARY, MUTED, NAV, NAV_TEXT

ROOT=Path(__file__).resolve().parents[1]


def luminance(color):
    rgb=[int(color[i:i+2],16)/255 for i in (1,3,5)]
    linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in rgb]
    return sum(v*w for v,w in zip(linear,(.2126,.7152,.0722)))


class DesignTests(unittest.TestCase):
    def test_scale_and_contrast(self):
        self.assertEqual(SPACING,(0,4,8,12,16,24,32,48,64))
        self.assertEqual(space(8,12),(8,12))
        with self.assertRaises(ValueError): space(5)
        for fg,bg in [(TEXT,SURFACE),(MUTED,SURFACE),(ON_PRIMARY,PRIMARY),(NAV_TEXT,NAV)]:
            light,dark=sorted([luminance(fg),luminance(bg)],reverse=True)
            self.assertGreaterEqual((light+.05)/(dark+.05),4.5)

    def test_ui_spacing(self):
        for name in ('studio.py','dots.py'):
            tree=ast.parse((ROOT/name).read_text(encoding='utf-8'))
            for node in ast.walk(tree):
                if not isinstance(node,ast.keyword) or node.arg not in ('padx','pady','padding'): continue
                v=node.value
                self.assertTrue(isinstance(v,ast.Call) and isinstance(v.func,ast.Attribute) and v.func.attr=='space',f'{name}:{node.lineno}')
                self.assertTrue(all(isinstance(a,ast.Constant) and a.value in SPACING for a in v.args))
