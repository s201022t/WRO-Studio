"""外部参照を許可せず、表示用三角形を mm・Z上向きへ変換する。"""
import io
import json
import struct
import tempfile
from pathlib import Path
import numpy as np


def step_mesh(data,inventory=None):
    from OCP.STEPControl import STEPControl_Reader
    from OCP.IFSelect import IFSelect_RetDone
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.BRep import BRep_Tool
    from OCP.TopAbs import TopAbs_FACE
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopoDS import TopoDS
    from OCP.TopLoc import TopLoc_Location
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'input.step'
        path.write_bytes(data)
        reader=STEPControl_Reader()
        if reader.ReadFile(str(path))!=IFSelect_RetDone or not reader.TransferRoots():
            raise ValueError('STEPを読み込めません')
        shape=reader.OneShape()
        if inventory is not None:
            from OCP.Bnd import Bnd_Box
            from OCP.BRepBndLib import BRepBndLib
            from OCP.TopAbs import TopAbs_SOLID
            solids=TopExp_Explorer(shape,TopAbs_SOLID)
            while solids.More():
                bounds=Bnd_Box()
                BRepBndLib.Add_s(solids.Current(),bounds,False)
                if not bounds.IsVoid():
                    lo,hi=np.asarray(bounds.Get()).reshape(2,3)
                    inventory.append(dict(index=len(inventory),center_mm=((hi+lo)/2).round(4).tolist(),
                                          size_mm=(hi-lo).round(4).tolist(),role='unknown'))
                solids.Next()
        BRepMesh_IncrementalMesh(shape,.25,False,.3,False).Perform()
        it=TopExp_Explorer(shape,TopAbs_FACE)
        triangles=[]
        while it.More():
            loc=TopLoc_Location()
            mesh=BRep_Tool.Triangulation_s(TopoDS.Face_s(it.Current()),loc)
            if mesh:
                tr=loc.Transformation()
                for n in range(1,mesh.NbTriangles()+1):
                    triangles.append([mesh.Node(i).Transformed(tr).Coord() for i in mesh.Triangle(n).Get()])
                    if len(triangles)>500000: raise ValueError('CADは50万面までです')
            it.Next()
        return np.asarray(triangles)


def load_mesh(data,ext,scale=1,inventory=None):
    if len(data)>64*1024**2: raise ValueError('CADは64 MiB以下にしてください')
    if ext in ('step','stp'):
        triangles=step_mesh(data,inventory)
    elif ext in ('glb','stl'):
        import trimesh
        if ext=='glb':
            if data[:4]!=b'glTF': raise ValueError('GLB形式ではありません')
            length=struct.unpack_from('<I',data,12)[0]
            doc=json.loads(data[20:20+length])
            if any('uri' in v for k in ['buffers','images'] for v in doc.get(k,[])):
                raise ValueError('外部参照は使用できません')
        scene=trimesh.load_scene(io.BytesIO(data),file_type=ext,process=False,skip_materials=True)
        triangles=np.asarray(scene.to_geometry().triangles).copy()
        if ext=='glb':
            triangles=triangles[:,:,[0,2,1]]*[1000,-1000,1000]
        else:
            triangles*=scale
    else: raise ValueError('STL、GLB、STEPに対応しています')
    if not 0<len(triangles)<=500000 or not np.isfinite(triangles).all():
        raise ValueError('CAD形状が空、非有限または50万面超です')
    low,high=triangles.min(axis=(0,1)),triangles.max(axis=(0,1))
    if min(high-low)<=0 or max(high-low)>5000:
        raise ValueError('単位と立体寸法を確認してください')
    return triangles-(low+high)/2


def visual_glb(triangles):
    import trimesh
    points=triangles.reshape(-1,3)[:,[0,2,1]]*[.001,.001,-.001]
    return trimesh.Trimesh(points,np.arange(len(points)).reshape(-1,3),process=False).export(file_type='glb')


def outline(points):
    # 高密度メッシュの表示は投影外形を使用する
    vertices=[]
    for angle in np.linspace(0,2*np.pi,64,endpoint=False):
        vertices.append(points[np.argmax(points[:,0]*np.cos(angle)+points[:,1]*np.sin(angle))])
    return vertices
