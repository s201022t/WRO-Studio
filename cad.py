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
    elif ext=='io':
        triangles=studio_triangles(data)
    elif ext in ('glb','stl','obj'):
        if ext=='obj':
            if any(row.split()[0].lower() not in (b'v',b'vn',b'vt',b'f',b'g',b'o',b's',b'usemtl') for row in data.splitlines() if row.strip() and not row.lstrip().startswith(b'#')):
                raise ValueError('外部参照や特殊命令を含まないOBJを指定してください')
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
    else: raise ValueError('STL、GLB、OBJ、自己完結した.io、STEPに対応しています')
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


def studio_triangles(data):
    """自己完結したStudio .io内のLDraw三角形・四角形・部品変換を展開する。"""
    from zipfile import ZipFile
    with ZipFile(io.BytesIO(data)) as archive:
        if len(archive.infolist())>4096 or sum(x.file_size for x in archive.infolist())>64*1024**2:
            raise ValueError('Studioの展開サイズが上限を超えます')
        files={}
        for info in archive.infolist():
            key=info.filename.lower().replace('\\','/').rsplit('/',1)[-1]
            if not key.endswith(('.ldr','.dat','.mpd')): continue
            if key in files or info.flag_bits&1: raise ValueError('重複または暗号化された部品です。OBJで書き出してください')
            files[key]=archive.read(info).decode('utf-8-sig').splitlines()
    result=[]
    budget=600000
    def visit(key,transform,origin,ancestors):
        nonlocal budget
        if key not in files: raise ValueError('未同梱の部品 '+key[:60]+'。OBJで書き出してください')
        if key in ancestors or len(ancestors)>32: raise ValueError('部品参照が循環または深すぎます')
        for line in files[key]:
            budget-=1
            if budget<0: raise ValueError('部品の展開数が多すぎます')
            row=line.split()
            if not row or row[0] in ('0','2','5'): continue
            if row[0]=='1':
                ref=' '.join(row[14:]).lower().replace('\\','/').rsplit('/',1)[-1]
                if not ref.endswith(('.ldr','.dat','.mpd')): ref+='.dat'
                local=np.asarray(row[5:14],float).reshape(3,3)
                visit(ref,transform@local,origin+transform@np.asarray(row[2:5],float),ancestors|{key})
            elif row[0] in ('3','4'):
                points=np.asarray(row[2:],float).reshape(int(row[0]),3)@transform.T+origin
                result.append(points[:3])
                if len(points)==4: result.append(points[[0,2,3]])
            else: raise ValueError('未知のLDraw行です')
    visit('model.ldr',np.eye(3),np.zeros(3),set())
    if not result: raise ValueError('部品形状を含むStudioファイルが必要です')
    return np.array(result)[:,:,[0,2,1]]*[.4,.4,-.4]


def compare_bounds(triangles,shape):
    """部品原点を共有したまま、表示と衝突の軸方向の外寸を比較。"""
    vertices=np.asarray(triangles).reshape(-1,3)
    lo,hi=vertices.min(axis=0),vertices.max(axis=0)
    size=np.asarray(shape['size_mm'],dtype=float)
    center=(lo+hi)*.5
    delta=hi-lo-size
    return dict(visual_mm=(hi-lo).tolist(),collision_mm=size.tolist(),
                difference_mm=delta.tolist(),center_mm=center.tolist(),
                outside_mm=np.maximum(0,np.maximum(-lo,hi)-size/2).tolist())
