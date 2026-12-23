"""SI 単位の立体接触。機体基部は平面3自由度。"""
from math import atan2,cos,sin,hypot
from xml.etree.ElementTree import Element, SubElement as sub, tostring
import mujoco as mj
import numpy as np


def nums(xs):
    return ' '.join(str(float(x)) for x in xs)


def meters(x):
    return np.array(x,dtype=float)*.001


def pose_attrs(p):
    return dict(pos=nums(meters(p[:3])),euler=nums(p[3:]))


def solid(parent,obj,resources,meshes,**args):
    shape=obj['shape']
    dims=meters(shape['size_mm'])
    kind=shape['kind']
    if kind=='cylinder':
        if abs(dims[0]-dims[1])>1.e-6:
            raise ValueError('円筒はXとYに同じ直径を指定してください')
        args.update(type='cylinder',size=nums(dims[[0,2]]/2))
    elif kind=='hull':
        name=args['name']
        if name not in meshes:
            raise ValueError('凸包には形状メッシュが必要です')
        points=np.unique(meshes[name].reshape(-1,3),axis=0)
        if len(points)>50000 or not np.allclose(np.ptp(points,axis=0),dims*1000,atol=.1):
            raise ValueError('凸包寸法または頂点数を確認してください')
        sub(resources,'mesh',name=name,vertex=nums(meters(points).flatten()))
        args.update(type='mesh',mesh=name)
    else: args.update(type='box',size=nums(dims/2))
    return sub(parent,'geom',mass=nums([obj['mass_kg']['value']]),**args)


class Scene:
    def __init__(self,robot,field,meshes=None):
        xml=Element('mujoco')
        sub(xml,'compiler',angle='radian',eulerseq='XYZ')
        sub(xml,'option',timestep='.001',integrator='implicitfast',cone='elliptic')
        sub(sub(xml,'default'),'geom',solref='.002 1',solimp='.98 .999 .001')
        resources=sub(xml,'asset')
        meshes=meshes or {}
        space=sub(xml,'worldbody')
        sub(space,'geom',name='floor',type='plane',size='0 0 .01')
        w,h=meters(field['size_mm'])
        for x,y,a,b in [(-.01,h/2,.01,h/2),(w+.01,h/2,.01,h/2),
                        (w/2,-.01,w/2,.01),(w/2,h+.01,w/2,.01)]:
            sub(space,'geom',type='box',conaffinity='3',pos=nums([x,y,.25]),size=nums([a,b,.25]))
        base=sub(space,'body',name='base')
        for kind,axis in [('slide','1 0 0'),('slide','0 1 0'),('hinge','0 0 1')]:
            sub(base,'joint',type=kind,axis=axis)
        actuators=sub(xml,'actuator')
        parts={p['id']:p for p in robot['parts']}
        self.servos=robot['servos']
        self.robot_geoms=[]
        for i,s in enumerate(self.servos):
            p=parts.pop(s['partId'])
            anchor=meters(s['anchor_mm'])
            b=sub(base,'body',pos=nums(anchor))
            name='arm'+str(i)
            hinge=sub(b,'joint',name=name,type='hinge',axis=nums(s['axis']),damping='.003',armature='.0001')
            if s['mode']=='position':
                hinge.attrib.update(range=nums(s['limits_rad']),limited='true')
                sub(actuators,'position',joint=name,kp='1.2',kv='.025',forcerange='-.15 .15',forcelimited='true')
            else:
                sub(actuators,'velocity',joint=name,kv='.05',forcerange='-.15 .15',forcelimited='true')
            attrs=pose_attrs(p['pose'])
            attrs['pos']=nums(meters(p['pose'][:3])-anchor)
            solid(b,p,resources,meshes,name=name,**attrs)
            self.robot_geoms.append(name)
        for i,p in enumerate(parts.values()):
            name='body'+str(i)
            solid(base,p,resources,meshes,name=name,**pose_attrs(p['pose']))
            self.robot_geoms.append(name)
        rest=robot['mass_kg']['value']-sum(p['mass_kg']['value'] for p in robot['parts'])
        if rest<=0: raise ValueError('車輪に割り当てる残余質量が不足しています')
        for i,p in enumerate(robot['wheels']):
            name='wheel'+str(i)
            sub(base,'geom',name=name,type='cylinder',pos=nums(meters(p['pose'][:3])),
                euler='1.57079632679 0 0',mass=str(rest/2),contype='2',conaffinity='0',
                size=nums(meters([p['diameter_mm']['value'],p['width_mm']['value']])/2))
            self.robot_geoms.append(name)
        self.objects=[]
        for i,o in enumerate(field['objects']):
            b=sub(space,'body',**pose_attrs(o['pose']))
            if o['dynamic']: sub(b,'freejoint')
            name='item'+str(i)
            solid(b,o,resources,meshes,name=name,friction=nums([o['friction']['value'],.002,.0001]),conaffinity='3')
            self.objects.append(name)
        self.model=mj.MjModel.from_xml_string(tostring(xml,encoding='unicode'))
        self.data=mj.MjData(self.model)
        self.ids={self.model.geom(n).id for n in self.robot_geoms}
        self.start=field['startPose']
        self.reset()

    def reset(self):
        mj.mj_resetData(self.model,self.data)
        self.data.qpos[:3]=[*meters(self.start[:2]),self.start[5]]
        self.targets=[0.]*len(self.servos)
        mj.mj_forward(self.model,self.data)

    def command(self,channel,pulse):
        if not 1<=channel<=len(self.servos) or not 1000<=pulse<=2000:
            raise ValueError('サーボ指令が範囲外です')
        servo=self.servos[channel-1]
        if servo['mode']=='continuous':
            self.targets[channel-1]=(pulse-1500)/500*servo['speed_rad_s']['value']
            return
        lo,hi=servo['limits_rad']
        self.targets[channel-1]=lo+(hi-lo)*(pulse-1000)/1000

    def step(self,world):
        d=self.data
        for i,s in enumerate(self.servos):
            if s['mode']=='continuous':
                d.ctrl[i]=self.targets[i]
                continue
            delta=s['speed_rad_s']['value']*.001
            d.ctrl[i]+=max(-delta,min(delta,self.targets[i]-d.ctrl[i]))
        # タイヤ接地点の縦・横滑りを摩擦円で制限する。
        c,sn=cos(world.yaw),sin(world.yaw)
        vx,vy,omega=d.qvel[:3]
        forward=c*vx+sn*vy
        lateral=-sn*vx+c*vy
        mass=world.robot['mass_kg']['value']
        limit=world.robot['motorParameters']['friction']['value']*mass*9.80665/2
        d.qfrc_applied[:3]=0
        for speed,sign in zip(world.velocity,(1,-1)):
            y=sign*world.track*.0005
            slip=speed*.001-(forward-omega*y)
            fx=slip*mass/(2*.006)
            fy=-lateral*mass/(2*.006)
            scale=min(1,limit/max(1.e-12,hypot(fx,fy)))
            d.qfrc_applied[0]+=(c*fx-sn*fy)*scale
            d.qfrc_applied[1]+=(sn*fx+c*fy)*scale
            d.qfrc_applied[2]-=y*fx*scale
        mj.mj_step(self.model,d)
        world.touching=any(int(c.geom1) in self.ids or int(c.geom2) in self.ids for c in d.contact)
        world.x,world.y,world.yaw=float(d.qpos[0]*1000),float(d.qpos[1]*1000),float(d.qpos[2])
        world.rate=float(d.qvel[2])
        for i,name in enumerate(self.objects):
            g=d.geom(name)
            world.boxes[i]=(float(g.xpos[0]*1000),float(g.xpos[1]*1000),
                            atan2(g.xmat[3],g.xmat[0]),*world.boxes[i][3:])

    def shapes(self):
        result=[]
        for name in self.objects+self.robot_geoms:
            g=self.data.geom(name)
            size=self.model.geom(name).size
            if self.model.geom(name).type[0]==mj.mjtGeom.mjGEOM_CYLINDER:
                size=[size[0],size[0],size[1]]
            pos=g.xpos.copy()
            rot=g.xmat.copy().reshape(3,3)
            model_geom=self.model.geom(name)
            if model_geom.type[0]==mj.mjtGeom.mjGEOM_MESH:
                mid=model_geom.dataid[0]
                correction=np.zeros(9)
                mj.mju_quat2Mat(correction,self.model.mesh_quat[mid])
                rot=rot@correction.reshape(3,3).T
                pos-=rot@self.model.mesh_pos[mid]
            result.append((name,pos*1000,rot,np.array(size)*1000))
        return result
