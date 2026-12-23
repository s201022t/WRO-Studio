import unittest
from cad import load_mesh,visual_glb
import numpy as np


class Dimensions(unittest.TestCase):
    def test_stl_glb(self):
        import trimesh
        raw=trimesh.creation.box(extents=[10,5,3]).export(file_type='stl')
        triangles=load_mesh(raw,'stl',10)
        for mesh in (triangles,load_mesh(visual_glb(triangles),'glb')):
            np.testing.assert_allclose(np.ptp(mesh,axis=(0,1)),[100,50,30],atol=.1)

    def test_step(self):
        from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox
        from OCP.STEPControl import STEPControl_Writer,STEPControl_AsIs
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'test.step'
            writer=STEPControl_Writer()
            writer.Transfer(BRepPrimAPI_MakeBox(100,50,30).Shape(),STEPControl_AsIs)
            writer.Write(str(path))
            mesh=load_mesh(path.read_bytes(),'step')
            np.testing.assert_allclose(np.ptp(mesh,axis=(0,1)),[100,50,30],atol=.1)

    def test_mesh_and_cylinder(self):
        from test_world import demo,World
        import trimesh
        w=demo()
        obj=w.field['objects'][0]
        obj['shape']['kind']='cylinder'
        w=World(w.robot,w.field,w.reflectance)
        self.assertAlmostEqual(w.scene.shapes()[0][3][2],30)
        obj['shape']['kind']='hull'
        mesh=trimesh.creation.box(extents=[60]*3).triangles
        w=World(w.robot,w.field,w.reflectance,{'item0':mesh})
        name,center,orientation,_=w.scene.shapes()[0]
        np.testing.assert_allclose(center,[1000,500,30],atol=.01)
        np.testing.assert_allclose(orientation,np.eye(3),atol=.001)
