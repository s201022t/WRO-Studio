"""SI 単位の立体接触。機体基部は平面3自由度、支持点指定時は6自由度。"""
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


class Shapes:
    """描画用の座標スナップショット。必要な部品だけをインデックスで展開する。"""
    def __init__(self,names,centers,rotations,sizes):
        self.names,self.centers,self.rotations,self.sizes=names,centers,rotations,sizes

    def __len__(self):
        return len(self.names)

    def __getitem__(self,i):
        return self.names[i],self.centers[i],self.rotations[i],self.sizes[i]

    def __iter__(self):
        return zip(self.names,self.centers,self.rotations,self.sizes)


class Scene:
    def __init__(self,robot,field,meshes=None):
        xml=Element('mujoco')
        sub(xml,'compiler',angle='radian',eulerseq='XYZ')
        opt=sub(xml,'option',timestep='.001',integrator='implicitfast',cone='elliptic')
        self.sleeping=bool(field.get('profile')) and hasattr(mj.mjtEnableBit,'mjENBL_SLEEP')
        if self.sleeping: sub(opt,'flag',sleep='enable')
        # 多数の接触点を持つ積み重ねで硬すぎる拘束による跳ね上がりを防ぐ。
        if field.get('profile')=='junior-2026':
            sub(sub(xml,'default'),'geom',solref='.006 1',solimp='.9 .95 .001')
        else:
            sub(sub(xml,'default'),'geom',solref='.002 1',solimp='.98 .999 .001')
        resources=sub(xml,'asset')
        meshes=meshes or {}
        space=sub(xml,'worldbody')
        self.support=robot.get('supportOffset_mm',0)*.001
        sub(space,'geom',name='floor',type='plane',size='0 0 .01',contype='9' if self.support else '1')
        w,h=meters(field['size_mm'])
        for x,y,a,b in [(-.01,h/2,.01,h/2),(w+.01,h/2,.01,h/2),
                        (w/2,-.01,w/2,.01),(w/2,h+.01,w/2,.01)]:
            sub(space,'geom',type='box',conaffinity='3',pos=nums([x,y,.25]),size=nums([a,b,.25]))
        base=sub(space,'body',name='base')
        if self.sleeping: base.set('sleep','never')
        for kind,axis in [('slide','1 0 0'),('slide','0 1 0'),('hinge','0 0 1')]:
            sub(base,'joint',type=kind,axis=axis)
        if self.support:
            for kind,axis in [('slide','0 0 1'),('hinge','1 0 0'),('hinge','0 1 0')]:
                sub(base,'joint',type=kind,axis=axis)
            points=[(x,0) for x in (-self.support,self.support)]
            points.extend(tuple(meters(w['pose'][:2])) for w in sorted(robot['wheels'],key=lambda w:w['side']))
            for i,(x,y) in enumerate(points):
                sub(base,'geom',type='sphere',name='support'+str(i),pos=nums([x,y,.004]),
                    size='.004',mass='0',condim='1',priority='2',solref='.008 1',solimp='.9 .95 .001',contype='0',conaffinity='8')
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
                hinge.attrib.update(frictionloss='.012',solreffriction='.002 1',solimpfriction='.999 .9999 .001')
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
        self.visual_parts=[]
        self.colors={}
        self.spheres=set()
        for i,o in enumerate(field['objects']):
            name='item'+str(i)
            b=sub(space,'body',name=name,**pose_attrs(o['pose']))
            joint=o.get('joint')
            if joint:
                limits=joint['limits'] if joint['kind']=='hinge' else meters(joint['limits'])
                sub(b,'joint',type=joint['kind'],axis=nums(joint['axis']),pos=nums(meters(joint['anchor_mm'])),
                    limited='true',range=nums(limits),damping=str(joint.get('damping',0)))
            elif o['dynamic']: sub(b,'freejoint')
            name='item'+str(i)
            if 'colliders' in o:
                from math import prod
                parts=o['colliders']
                volumes=[prod(g['size']) for g in parts]
                for j,g in enumerate(parts):
                    size=meters(g['size'])/2
                    if g['sphere']: size=size[:1]
                    sub(b,'geom',name=name+'_'+str(j),type='sphere' if g['sphere'] else 'box',
                        pos=nums(meters(g['offset'])),euler=nums(g['angles']),size=nums(size),
                        mass=nums([o['mass_kg']['value']*volumes[j]/sum(volumes)]),
                        friction=nums([o['friction']['value'],.002,.0001]),conaffinity='3')
                for j,g in enumerate(o.get('blocks',parts)):
                    label=name+'v'+str(j)
                    self.colors[label]=g['color']
                    if g['sphere']: self.spheres.add(label)
                    self.visual_parts.append(label)
                    sub(b,'geom',name=label,type='box',pos=nums(meters(g['offset'])),
                        euler=nums(g['angles']),size=nums(meters(g['size'])/2),mass='0',
                        contype='0',conaffinity='0')
            else:
                self.visual_parts.append(name)
                solid(b,o,resources,meshes,name=name,friction=nums([o['friction']['value'],.002,.0001]),conaffinity='3')
            if 'restitution' in o:
                # 接触の減衰比への近似変換。衝突速度や時間刻みでも実効反発は変化する。
                from math import log,pi
                ln=log(max(1e-6,o['restitution']))
                ratio=max(.05,-ln/hypot(pi,ln)) if o['restitution'] else 1.
                for geom in b.findall('geom'):
                    geom.set('solref',nums([.002,ratio]))
                    geom.set('priority','1')
            if o.get('visual') and 'colliders' in o:
                self.visual_parts=[n for n in self.visual_parts if not n.startswith(name+'v')]
                self.visual_parts.append(name)
                sub(b,'geom',name=name,type='box',size=nums(meters(o['shape']['size_mm'])/2),mass='0',contype='0',conaffinity='0')
            self.objects.append(name)
        self.model=mj.MjModel.from_xml_string(tostring(xml,encoding='unicode'))
        self.data=mj.MjData(self.model)
        for name,obj in zip(self.objects,field['objects']):
            if 'centerOfMass_mm' in obj:
                self.model.body_ipos[self.model.body(name).id]=meters(obj['centerOfMass_mm'])
        if any('centerOfMass_mm' in o for o in field['objects']):
            mj.mj_setConst(self.model,self.data)
        if self.support:
            self.drive_points=[self.model.geom('support'+str(i)).id for i in (2,3)]
            com=robot.get('centerOfMass_mm')
            if com and None not in com:
                mj.mj_forward(self.model,self.data)
                base=self.model.body('base').id
                offset=meters(com)-self.data.subtree_com[base]
                self.model.body_ipos[base]+=offset*self.model.body_subtreemass[base]/self.model.body_mass[base]
                mj.mj_setConst(self.model,self.data)
        self.ids={self.model.geom(n).id for n in self.robot_geoms}
        self.body_ids=[self.model.body(n).id for n in self.objects]
        self.labels={b:o['id'] for b,o in zip(self.body_ids,field['objects'])}
        self.robot_mask=np.zeros(self.model.ngeom,dtype=bool)
        self.robot_mask[list(self.ids)]=True
        self.drawnames=self.visual_parts+self.robot_geoms
        self.drawids=np.array([self.model.geom(n).id for n in self.drawnames])
        self.sizes=self.model.geom_size[self.drawids]*1000
        self.corrections=[]
        for i,idx in enumerate(self.drawids):
            kind=self.model.geom_type[idx]
            if kind==mj.mjtGeom.mjGEOM_CYLINDER:
                r,z,_=self.sizes[i]
                self.sizes[i]=[r,r,z]
            elif kind==mj.mjtGeom.mjGEOM_MESH:
                mid=self.model.geom_dataid[idx]
                correction=np.zeros(9)
                mj.mju_quat2Mat(correction,self.model.mesh_quat[mid])
                self.corrections.append((i,correction.reshape(3,3).T,self.model.mesh_pos[mid]*1000))
        self.drawnames=tuple(self.drawnames)
        self.start=field['startPose']
        self.reset()

    def target_contacts(self,x,y,yaw):
        # 最終配置の物体を動かさず、目標位置に機体を置けるかを別状態で確認。
        d=mj.MjData(self.model)
        d.qpos[:]=self.data.qpos
        d.qpos[:3]=[x*.001,y*.001,yaw]
        mj.mj_forward(self.model,d)
        overlaps=set()
        for contact in d.contact:
            if contact.dist>=-1.e-5: continue
            a,b=contact.geom
            if b in self.ids: a,b=b,a
            if a in self.ids and b not in self.ids:
                key=self.labels.get(self.model.geom_bodyid[b])
                if key is not None: overlaps.add(key)
        return sorted(overlaps)

    def scoring_state(self):
        # 休止中の物体も採点する。ライブのデータや速度、接触履歴には書き込まない。
        if not self.sleeping: return self.data
        snapshot=mj.MjData(self.model)
        snapshot.qpos[:]=self.data.qpos
        snapshot.qvel[:]=self.data.qvel
        mj.mj_forward(self.model,snapshot)
        return snapshot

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
        d.qfrc_applied[:6 if self.support else 3]=0
        for i,(speed,sign) in enumerate(zip(world.velocity,(1,-1))):
            if self.support and d.geom_xpos[self.drive_points[i],2]>.0041: continue
            y=sign*world.track*.0005
            slip=speed*.001-(forward-omega*y)
            fx=slip*mass/(2*.006)
            fy=-lateral*mass/(2*.006)
            scale=min(1,limit/max(1.e-12,hypot(fx,fy)))
            d.qfrc_applied[0]+=(c*fx-sn*fy)*scale
            d.qfrc_applied[1]+=(sn*fx+c*fy)*scale
            d.qfrc_applied[2]-=y*fx*scale
            if world.drive_mass:
                world.velocity[i]-=slip*1000*min(1.,scale*world.dt*mass/(.012*world.drive_mass))
        mj.mj_step(self.model,d)
        world.touching=bool(d.ncon and self.robot_mask[d.contact.geom].any())
        if world.touching:
            pairs=d.contact.geom
            for g in pairs[self.robot_mask[pairs].any(axis=1)].flat:
                if not self.robot_mask[g]:
                    world.touched.add(self.labels.get(self.model.geom_bodyid[g],None))
        world.x,world.y,world.yaw=float(d.qpos[0]*1000),float(d.qpos[1]*1000),float(d.qpos[2])
        world.rate=float(d.qvel[2])
        if len(self.body_ids)<10 or world.seq%16==15:
            self.sync_boxes(world)

    def sync_boxes(self,world):
        if not self.body_ids: return
        p=self.data.xpos[self.body_ids,:2]*1000
        a=self.data.xmat[self.body_ids]
        yaw=np.arctan2(a[:,3],a[:,0])
        world.boxes=[(x,y,t,*b[3:]) for (x,y),t,b in zip(p.tolist(),yaw.tolist(),world.boxes)]

    def shapes(self):
        pos=self.data.geom_xpos[self.drawids]*1000
        rot=self.data.geom_xmat[self.drawids].reshape(-1,3,3)
        for i,correction,offset in self.corrections:
            rot[i]=rot[i]@correction
            pos[i]-=rot[i]@offset
        return Shapes(self.drawnames,pos,rot,self.sizes)
