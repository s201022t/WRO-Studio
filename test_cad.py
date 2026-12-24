import unittest
from cad import load_mesh,visual_glb
import numpy as np


class Dimensions(unittest.TestCase):
    def test_alignment(self):
        from cad import compare_bounds
        box=np.array([[-5,-3,-1],[5,3,1]],float)+[2,0,0]
        b=compare_bounds(box,dict(size_mm=[10,4,4]))
        self.assertEqual(b['outside_mm'],[2,1,0])
        self.assertEqual(b['difference_mm'],[0,2,-2])
        self.assertEqual(b['center_mm'],[2,0,0])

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
            parts=[]
            mesh=load_mesh(path.read_bytes(),'step',inventory=parts)
            self.assertEqual(parts[0]['size_mm'],[100,50,30])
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

    def test_overview(self):
        from viewport import overview_mesh
        tri=np.array([[[0.,0.,0.],[3.,0.,0.],[0.,3.,0.]],
                      [[.1,.1,0.],[.2,.1,0.],[.1,.2,0.]]])
        old=tri.copy()
        coarse=overview_mesh(tri)
        self.assertEqual(len(coarse),1)
        np.testing.assert_array_equal(tri,old)

    def test_object_formats(self):
        from zipfile import ZipFile
        from io import BytesIO
        import trimesh
        raw=trimesh.creation.box(extents=[11,22,33]).export(file_type='obj').encode()
        np.testing.assert_allclose(np.ptp(load_mesh(raw,'obj'),axis=(0,1)),[11,22,33])
        with self.assertRaises(ValueError): load_mesh(b'mtllib external.mtl\n'+raw,'obj')
        data=BytesIO()
        with ZipFile(data,'w') as z:
            z.writestr('model.ldr','1 16 0 0 0 1 0 0 0 1 0 0 0 1 block.dat')
            z.writestr('block.dat','3 16 0 0 0 10 0 0 0 10 0\n3 16 0 0 0 10 0 0 0 0 10')
        np.testing.assert_allclose(np.ptp(load_mesh(data.getvalue(),'io'),axis=(0,1)),[4,4,4])
