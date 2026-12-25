"""OpenGLの深度バッファで部品を描画。物理状態のコピーだけを受け取る。"""
from math import sin,cos
import numpy as np
import moderngl as gl

VERTEX="""#version 330
uniform mat4 camera, model;
in vec3 vertex;
in vec3 normal;
out vec2 uv;
flat out float light;
void main(){
    vec4 p=model*vec4(vertex,1.);
    gl_Position=camera*p;
    uv=vec2(vertex.x+.5,.5-vertex.y);
    vec3 N=normalize(transpose(inverse(mat3(model)))*normal);
    light=.48+.44*abs(dot(N,normalize(vec3(-.35,-.55,1))))+.08*abs(N.z);
    float highlight=abs(dot(N,normalize(vec3(-.3,-.2,1))));
    float square=highlight*highlight;
    float fourth=square*square;
    float eighth=fourth*fourth;
    light+=.12*eighth*eighth*square;
}
"""
FRAGMENT="""#version 330
uniform sampler2D mat;
uniform vec3 tint;
in vec2 uv;
flat in float light;
out vec4 frag;
void main(){
    if(tint.r < -1.) { frag=vec4(.71,.76,.79,1.); return; }
    frag=vec4(tint.r<0.?texture(mat,uv).rgb:tint*light,1.);
}
"""


def matrix(w,h,width,height,zoom,pan,angle,tilt):
    a,b=cos(angle),sin(angle)
    c,s=cos(tilt),sin(tilt)
    size=(abs(a)*w+abs(b)*h,(abs(b)*w+abs(a)*h)*c+220*s)
    scale=max(.001,min((width-44)/size[0],(height-44)/size[1]))*zoom
    transform=np.array([[a,-b,0],[b*c,a*c,s],[-b*s,-a*s,c]])
    m=np.eye(4)
    m[:3,:3]=np.diag([2*scale/width,2*scale/height,-1/(w+h+1000)])@transform
    m[:3,3]=np.array([2*pan[0]/width,(-2*pan[1]-110*s*scale)/height,0])-m[:3,:3]@[w/2,h/2,0]
    return m,scale


def overview_mesh(tri,cell=1.5):
    # 投影幅1px未満の頂点群をまとめる。元の配列と物理モデルは変更しない。
    points=np.asarray(tri).reshape(-1,3)
    grid=np.floor(points/cell).astype(np.int32)
    grid-=grid.min(axis=0)
    key=np.ravel_multi_index(grid.T,tuple(grid.max(axis=0)+1))
    _,indices=np.unique(key,return_inverse=True)
    indices=indices.ravel()
    counts=np.bincount(indices)
    centers=np.column_stack([np.bincount(indices,weights=v)/counts for v in points.T])
    faces=indices.reshape(-1,3)
    a,b,c=faces.T
    return centers[faces[(a!=b)&(b!=c)&(a!=c)]]


class Renderer:
    def __init__(self):
        self.ctx=gl.create_standalone_context()
        self.program=self.ctx.program(vertex_shader=VERTEX,fragment_shader=FRAGMENT)
        self.fbo=None
        self.aa=None
        self.texture=None
        self.meshes={}
        self.buffers=[]

    def mesh(self,name,tri):
        tri=np.asarray(tri,dtype='f4')
        n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-10)
        data=np.hstack([tri.reshape(-1,3),n.repeat(3,axis=0)])
        buffer=self.ctx.buffer(data.tobytes())
        self.buffers.append(buffer)
        self.meshes[name]=self.ctx.vertex_array(self.program,[(buffer,'3f 3f','vertex','normal')])

    def load(self,mat,visuals,scene):
        import trimesh
        for resource in [*self.meshes.values(),*self.buffers]: resource.release()
        self.meshes.clear()
        self.buffers.clear()
        if self.texture: self.texture.release()
        w,h,data=mat
        self.texture=self.ctx.texture((w,h),3,data,alignment=1)
        self.texture.build_mipmaps()
        self.texture.anisotropy=min(8.,self.ctx.max_anisotropy)
        self.texture.repeat_x=self.texture.repeat_y=False
        self.mesh('box',trimesh.creation.box().triangles)
        self.mesh('wheel',trimesh.creation.cylinder(radius=.5,height=1,sections=24).triangles)
        self.mesh('ball',trimesh.creation.icosphere(subdivisions=2,radius=.5).triangles)
        self.overview={}
        for name,tri in visuals.items():
            self.mesh(name,tri)
            if len(tri)>40000:
                reduced=overview_mesh(tri)
                if 0<len(reduced)<len(tri)*.8:
                    self.overview[name]='overview_'+name
                    self.mesh(self.overview[name],reduced)
        self.colors=scene.colors
        self.robot_names=set(scene.robot_geoms)
        self.spheres=scene.spheres
        self.style={}
        self.radii={name:float(np.linalg.norm(np.max(np.abs(t),axis=(0,1)))) for name,t in visuals.items()}
        self.bounds=None
        self.previous=None

    def render(self,pixels,field,m,shapes,preview=False):
        if not self.fbo or self.fbo.size!=pixels:
            if self.fbo:
                for item in (*self.fbo.color_attachments,self.fbo.depth_attachment): item.release()
                self.fbo.release()
            self.fbo=self.ctx.simple_framebuffer(pixels,components=4)
            if self.aa:
                for item in (*self.aa.color_attachments,self.aa.depth_attachment): item.release()
                self.aa.release()
                self.aa=None
        self.read_seconds=0
        if preview and self.aa is None and self.ctx.max_samples>=4:
            self.aa=self.ctx.simple_framebuffer(pixels,components=4,samples=4)
        # マットと各物体の投影範囲を全て含め、空白の上下帯はTkへ転送しない。
        width,height=pixels
        batched=hasattr(shapes,'centers')
        names=shapes.names if batched else tuple(q[0] for q in shapes)
        if self.bounds is None or names!=self.bounds[0]:
            self.is_robot=np.array([n in self.robot_names for n in names])
            self.bounds=names,np.array([self.radii.get(name,np.linalg.norm(half))
                                        for name,_,_,half in shapes])
        row=m[1,:3]
        w,h=field
        center=row@[w/2,h/2,13]+m[1,3]
        extent=np.abs(row)@[w/2+10,h/2+10,16]
        low,high=center-extent,center+extent
        if shapes:
            centers=shapes.centers.copy() if batched else np.asarray([q[1] for q in shapes])
            yy=centers@row+m[1,3]
            margin=self.bounds[1]*np.linalg.norm(row)
            low=min(low,(yy-margin).min())
            high=max(high,(yy+margin).max())
        first=max(0,int((1-high)*height/2)-2)
        last=min(height,int((1-low)*height/2)+3)
        if first>=last: first,last=0,height
        # 1画素の変動で全幅を転送しない。視点固定中は余白込みの帯を
        # 保持し、はみ出す側だけ拡張する。カメラ・サイズ変更時は再計算。
        view=(pixels,m.tobytes(),(names,preview))
        if self.previous is not None and self.previous[0][:3]==view:
            top,rows=self.band
            first=top if top<=first else max(0,first-16)
            last=top+rows if last<=top+rows else min(height,last+16)
        else:
            first,last=max(0,first-16),min(height,last+16)
        if preview: first,last=0,height
        self.band=(first,last-first)
        # 前回と今回の外接球の投影を両方含む部分を再描画する。
        # 奥に隠れていた物体も同じ深度テストで描き直す。
        key=(*view,self.band)
        rect=(0,first,width,last-first)
        visible=None
        if shapes and not preview:
            rotations=shapes.rotations.copy() if batched else np.asarray([q[2] for q in shapes])
            radius=self.bounds[1]*np.linalg.norm(m[0,:3])*width*.5+2
            x=(1+m[0,3]+centers@m[0,:3])*width*.5
            y=(1-yy)*height*.5
            boxes=np.column_stack((x-radius,y-radius,x+radius,y+radius))
            if self.previous is not None and self.previous[0]==key:
                _,pos,rot,old=self.previous
                # 並進と回転で最も動く点の移動量を画素換算する。
                # 車体・関節は毎回比較し、床上の微振動だけをまとめる。
                pixels_per_mm=np.linalg.norm(m[0,:3])*width*.5
                delta=np.linalg.norm(centers-pos,axis=1)*pixels_per_mm
                delta+=np.linalg.norm(rotations-rot,axis=(1,2))*radius
                moving=(delta>getattr(self,'pixel_threshold',0))|(self.is_robot & (delta>0))
                # 休止に入った物体を順に確定し、最終フレームへの一括転送を避ける。
                if batched and getattr(self,'pixel_threshold',0):
                    self.refresh_tick=getattr(self,'refresh_tick',0)+1
                    if self.refresh_tick%8==0:
                        pending=np.flatnonzero((delta>0)&~moving)
                        if len(pending):
                            i=pending[np.searchsorted(pending,getattr(self,'refresh_from',0))%len(pending)]
                            moving[i]=True
                            self.refresh_from=i+1
                if not moving.any(): return None
                bounds=np.vstack((boxes[moving],old[moving]))
                x0,y0=np.maximum([0,first],np.floor(bounds[:,:2].min(axis=0))).astype(int)
                x1,y1=np.minimum([width,last],np.ceil(bounds[:,2:].max(axis=0))).astype(int)
                if x1<=x0 or y1<=y0: return None
                rect=tuple(map(int,(x0,y0,x1-x0,y1-y0)))
                visible=(boxes[:,0]<x1)&(boxes[:,2]>x0)&(boxes[:,1]<y1)&(boxes[:,3]>y0)
                # 描かなかった物体の変位は次回へ繰り越す。
                outside=~visible
                centers[outside]=pos[outside]
                rotations[outside]=rot[outside]
                boxes[outside]=old[outside]
            self.previous=key,centers,rotations,boxes
        self.patch=rect
        if preview: self.previous=None
        target=self.aa if preview and self.aa else self.fbo
        target.use()
        self.ctx.scissor=rect if visible is not None else None
        target.clear(.906,.929,.945,1,viewport=self.ctx.scissor if visible is not None else None)
        # 正射影では床の縮小率の比が傾きから決まる。
        if visible is None:
            cosine=abs(m[2,2])/max(1.e-10,np.linalg.norm(m[2,:3]))
            self.texture.anisotropy=min(self.ctx.max_anisotropy,8.,max(1.,float(np.ceil(1/max(.1,cosine)))))
        self.texture.use()
        self.ctx.enable(gl.DEPTH_TEST)
        gpu=m.copy()
        gpu[1]*=-1
        self.program['camera'].write(gpu.T.astype('f4').tobytes())
        model=np.eye(4,dtype='f4')
        levels=self.overview if np.linalg.norm(m[0,:3])*pixels[0]*.75<1 else {}
        def draw(name,pos,rot,dims,tint):
            model[:3,:3]=rot*dims
            model[:3,3]=pos
            self.program['model'].write(model.T.tobytes())
            self.program['tint'].value=tint
            self.meshes[levels.get(name,name)].render()
        def mesh_key(name):
            if name in self.meshes: return name
            if name.startswith('wheel'): return 'wheel'
            return 'ball' if name in self.spheres else 'box'
        eye=np.eye(3)
        if preview:
            # 光線方向に床へ投影。表示用の行列だけを変更する。
            floor=np.eye(4)
            floor[:3,2]=(.35,.55,0)
            floor[2,3]=-.1
            self.program['camera'].write((gpu@floor).T.astype('f4').tobytes())
            for name,pos,rot,half in shapes:
                key=mesh_key(name)
                draw(key,pos,rot,1 if key==name else half*2,(-2.,0.,0.))
            self.program['camera'].write(gpu.T.astype('f4').tobytes())
        else: draw('box',[w/2,h/2,-1],eye,[w,h,2],(-1.,0.,0.))
        for pos,dims in [] if preview else [([-5,h/2,14],[10,h,28]),([w+5,h/2,14],[10,h,28]),
                         ([w/2,-5,14],[w,10,28]),([w/2,h+5,14],[w,10,28])]:
            draw('box',pos,eye,dims,(.27,.35,.39))
        parts=shapes if visible is None else (shapes[i] for i in np.flatnonzero(visible))
        for name,pos,rot,half in parts:
            if name in self.style:
                key,tint=self.style[name]
                draw(key,pos,rot,1 if key==name else half*2,tint)
                continue
            key=mesh_key(name)
            color=self.colors.get(name,'#efad44' if name.startswith('item') else '#2c3541' if key=='wheel' else '#27afaa' if name.startswith('arm') else '#12748a')
            if name=='official_frame': color='#263446'
            tint=tuple(v/255 for v in bytes.fromhex(color[1:]))
            self.style[name]=key,tint
            draw(key,pos,rot,1 if key==name else half*2,tint)
        self.ctx.scissor=None
        if target is not self.fbo: self.ctx.copy_framebuffer(self.fbo,target)
        from time import perf_counter
        started=perf_counter()
        data=self.fbo.read(viewport=rect,components=4,alignment=1)
        self.read_seconds=perf_counter()-started
        return data
