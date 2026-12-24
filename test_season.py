from pathlib import Path
from threading import Event
from math import pi
from copy import deepcopy
import unittest
from packages import ROOT,read_package
from contacts import layout,box,contact,inside
from world import World
from route import search,generate,candidates
from test_world import demo
from line_network import topology
from competition import STORAGE,COLORS
from io import BytesIO
from PIL import Image

DATA=ROOT/'local-data'


class Paths(unittest.TestCase):
    def test_arcs(self):
        w=demo()
        for x,y,a,kind in [(450,450,pi/2,'curve'),(650,350,0,'shift')]:
            target=dict(xy_mm=[x,y],mode='auto',stop=True,yaw_rad=a)
            cmd=search(w.robot,w.field,[target],Event(),strategy='bend')[0]
            self.assertEqual(cmd['kind'],kind)
            self.assertAlmostEqual(cmd['samples'][-1][1],y)
            self.assertLess(cmd['second'],0)

    def test_graph(self):
        w=demo()
        sample=lambda x,y:.5 if abs(y-250)<=20 else 1
        graph=topology(w.field,sample,Event())
        target=dict(xy_mm=[450,250],mode='auto',stop=True,yaw_rad=0)
        result=search(w.robot,w.field,[target],Event(),sample,'graph',graph)
        self.assertEqual(result[0]['kind'],'line')

    def test_two(self):
        w=demo()
        r=w.robot
        r['lineSensors']=r['lineSensors'][1:3]
        for i,s in enumerate(r['lineSensors']): s['channel']=i
        self.assertEqual(World(r,w.field,lambda x,y:1).adc(),[4095,4095])


@unittest.skipUnless((DATA/'senior.wproject').exists(),'season.cmd 未実施')
class Season(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r=read_package(DATA/'season.wrobot')[0]
        cls.f,cls.assets,_=read_package(DATA/'senior.wfield')

    def test_materials(self):
        self.assertEqual(len(self.f['objects']),88)
        self.assertEqual(len(self.r['servos']),3)
        self.assertIn('frame.stl',self.assets)
        mat=Image.open(BytesIO(self.assets[self.f['mat']])).convert('L')
        self.assertEqual(mat.size,(2362,1143))
        self.assertLess(mat.getpixel((500,600)),45)
        self.assertGreater(mat.getpixel((460,600)),200)

    def test_mat_adc(self):
        mat=Image.open(BytesIO(self.assets[self.f['mat']])).convert('L')
        w=World(self.r,self.f,lambda x,y:mat.getpixel((int(x),1142-int(y)))/255)
        x,y=w.sensors[0]['pose'][:2]
        w.y=542-y
        w.x=500-x
        self.assertLess(w.adc()[0],1024)
        w.x=460-x
        self.assertGreater(w.adc()[0],3072)

    def test_single_obstacle(self):
        junior=read_package(DATA/'junior.wfield')[0]
        for role in ('tile','cement','masonry','rectangular','bowl','junior'):
            with self.subTest(role=role):
                f=deepcopy(junior if role=='junior' else self.f)
                obj=next(o for o in f['objects'] if o['role']==role)
                f['objects']=[obj]
                f['startPose']=[400,400,0,0,0,0]
                obj['pose'][:2]=[600,400]
                w=World(self.r,f,lambda x,y:1)
                w.step(0,0)
                self.assertFalse(w.touching)
                for _ in range(1200):
                    w.step(.6,.6)
                    if w.touched: break
                if role=='cement':
                    # 高さ9.6mmの部品は車体中央下を通過。左車輪で接触する。
                    self.assertGreater(w.x,650)
                    self.assertFalse(w.touched)
                    obj['pose'][1]+=self.r['wheels'][0]['pose'][1]
                    w=World(self.r,f,lambda x,y:1)
                    for _ in range(1200): w.step(.6,.6)
                self.assertIn(obj['id'],w.touched)

    def test_random(self):
        for seed in range(12):
            field=layout(self.r,self.f,seed)
            self.assertEqual(field,layout(self.r,self.f,seed))
            values=field['objects']
            for color,zone in zip(COLORS,STORAGE):
                parts=[box(o) for o in values if o['role']=='cement' and o['color']==color]
                self.assertEqual(len(parts),10)
                x,y,u,v=zone
                for i,b in enumerate(parts):
                    self.assertTrue(inside((b[0]-x,b[1]-y,*b[2:]),(u-x,v-y)))
                    self.assertFalse(any(contact(b,k) for k in parts[:i]))
            self.assertEqual(sorted(o['color'] for o in values if o['role']=='cell'),sorted(COLORS*3))

    def test_physics(self):
        w=World(self.r,self.f,lambda x,y:1)
        self.assertGreater(w.scene.model.ngeom,300)
        for _ in range(150): w.step(0,0)
        self.assertEqual(w.score(),28)
        self.assertFalse(w.touching)
        self.assertLess(-min(c.dist for c in w.scene.scoring_state().contact),.002)
        w.reset()
        self.assertEqual(w.seq,0)

    def test_junior(self):
        j=read_package(DATA/'junior.wfield')[0]
        w=World(self.r,j,lambda x,y:1)
        self.assertEqual(len(w.boxes),27)
        for _ in range(300): w.step(0,0)
        self.assertEqual(w.score(),30)
        for i,xy in {0:(2170,290),1:(1000,996),2:(1100,100),3:(2170,820),
                     4:(1632,404),8:(1632,739),13:(1538,1072),17:(2000,200)}.items():
            j['objects'][i]['pose'][:2]=xy
        w=World(self.r,j,lambda x,y:1)
        for _ in range(300): w.step(0,0)
        from competition import score_sheet
        scores=score_sheet(j,w.scene)
        self.assertEqual(scores['total'],117,scores)
        for i,x in enumerate((1010,1142,1406),14):
            j['objects'][i]['pose'][:2]=[x,1072]
        for i in range(17,27): j['objects'][i]['pose'][:2]=[300+i*50,350]
        for i,base in [(5,6),(9,7)]:
            j['objects'][i]['pose'][:3]=[*j['objects'][base]['pose'][:2],94]
        w=World(self.r,j,lambda x,y:1)
        for _ in range(500): w.step(0,0)
        scores=score_sheet(j,w.scene)
        self.assertEqual(scores['total'],230,scores)
        for _ in range(1500): w.step(0,0)
        self.assertEqual(w.score(),230)
        j['objects'][10]['pose'][0]-=160
        j['objects'][13]['pose'][0]=1518
        w=World(self.r,j,lambda x,y:1)
        for _ in range(500): w.step(0,0)
        scores=score_sheet(j,w.scene)
        self.assertEqual(scores['barriers'],10)
        self.assertEqual(scores['artefacts'],50)

    def test_scoring(self):
        from competition import DEST
        f=deepcopy(self.f)
        objects=f['objects']
        slots=[o for o in objects if o['role']=='cell']
        tiles=[o for o in objects if o['role']=='tile']
        used=[]
        for slot in slots:
            tile=next(t for t in tiles if t['color']==slot['color'])
            tiles.remove(tile)
            tile['pose'][:3]=[*slot['pose'][:2],16.5]
            used.append(tile)
        for color,(x,y,u,v) in zip(COLORS,DEST):
            for i,obj in enumerate(o for o in objects if o['role']=='cement' and o['color']==color):
                obj['pose']=[x+10+i%(10 if u-x>200 else 5)*15,y+28+i//(10 if u-x>200 else 5)*55,4.9,0,0,0]
        for o in objects:
            if o['role'] in ('rectangular','masonry','bowl'):
                o['pose'][:2]={'rectangular':[600,85],'masonry':[186,180],'bowl':[1680,425]}[o['role']]
        f['startPose']=[525,405,0,0,0,0]
        w=World(self.r,f,lambda x,y:1)
        for _ in range(300): w.step(0,0)
        self.assertEqual(w.score(),233)
        from competition import score_sheet
        self.assertEqual(score_sheet(f,w.scene),dict(masonry=15,bowl=15,rectangular=15,
                                                     mosaic=120,cement=40,barriers=28,total=233))
        used[0]['color']='other'
        self.assertEqual(w.score(),228)

    def test_barrier_contact(self):
        w=World(self.r,self.f,lambda x,y:1)
        # バリアの球を別の床位置に落として減点を確認する
        d=w.scene.data
        body=w.scene.body_ids[28]
        index=w.scene.model.jnt_qposadr[w.scene.model.body_jntadr[body]]
        d.qpos[index:index+3]=[.6,.4,.04]
        for _ in range(250): w.step(0,0)
        self.assertEqual(w.score(),21)
        w.reset()
        for _ in range(250): w.step(0,0)
        self.assertEqual(w.score(),28)

    def test_barrier_impact(self):
        f=deepcopy(self.f)
        f['startPose']=[650,950,0,0,0,0]
        w=World(self.r,f,lambda x,y:1)
        w.step(0,0)
        self.assertFalse(w.touching)
        for _ in range(1350): w.step(.6,.6)
        self.assertIn('s26_25',w.touched)
        self.assertLess(w.score(),28)

    def test_sleep_snapshot(self):
        import numpy as np
        from competition import score_sheet
        w=World(self.r,self.f,lambda x,y:1)
        for _ in range(1000): w.step(0,0)
        d=w.scene.data
        q,v,t=d.qpos.copy(),d.qvel.copy(),d.time
        if w.scene.sleeping:
            self.assertLess(d.nv_awake,w.scene.model.nv)
        self.assertEqual(score_sheet(w.field,w.scene)['barriers'],28)
        np.testing.assert_array_equal(d.qpos,q)
        np.testing.assert_array_equal(d.qvel,v)
        self.assertEqual(d.time,t)
        for _ in range(300): w.step(.25,.25)
        self.assertGreater(w.x,self.f['startPose'][0]+5)

    def test_delivery_candidates(self):
        m,a,c=read_package(DATA/'delivery.wproject')
        original=deepcopy(m['targets'])
        result=candidates(c[m['robot']['path']],c[m['field']['path']],m['targets'],Event())
        self.assertEqual(original,m['targets'])
        self.assertEqual([cmd['value'] for cmd in result[0]],[467,-60])
        self.assertTrue(all(cmds[0].get('compensated') and any(c['kind']=='tank' and c['value']<0 for c in cmds) for cmds in result[1:]))
        self.assertTrue(any(cmds[0]['value']==520 for cmds in result))
        self.assertFalse(any(cs[0].get('approach') in ('短縮・再進入','斜め後退・再進入') for cs in result))
        from regression_routes import regression_trials
        angled=list(regression_trials(c[m['robot']['path']],c[m['field']['path']],m['targets']))
        self.assertEqual(len(angled),5)
        self.assertEqual(angled[0][-2]['value'],17.77)
        self.assertTrue(any(cs[0].get('approach','').startswith('進入ずれ') for cs in result))
        self.assertEqual([c.get('percent',5) for c in angled[0]], [5]*7+[10]*4)
        self.assertTrue(all('percent' not in c for c in angled[-1]))
        self.assertTrue(all(cs[1]['second']==1500 for cs in angled))

    def test_delivery_interference(self):
        from evaluation import delivery_report
        import numpy as np
        f=deepcopy(self.f)
        o=f['objects'][33]
        o['pose'][:2]=[593.32,57.35]
        o['pose'][5]=.13835
        w=World(self.r,f,lambda x,y:1)
        q=w.scene.data.qpos.copy()
        t=dict(xy_mm=[628,145],yaw_rad=pi,delivery=dict(id=o['id'],xy=[600,85],radius=60))
        report=delivery_report(w,t)
        self.assertEqual(report['targetOverlaps'],['s26_34'])
        np.testing.assert_array_equal(q,w.scene.data.qpos)
        self.assertEqual(w.scene.target_contacts(700,153,pi),[])

class JuniorShuffle(unittest.TestCase):
    def test_cleanup_edges(self):
        from competition import cobblestone
        for p in [(2300,600),(2020,830),(1900,350),(2000,500)]:
            self.assertTrue(cobblestone(*p),p)
        for p in [(1915,550),(2170,310),(2170,810),(1900,830)]:
            self.assertFalse(cobblestone(*p),p)

    @unittest.skipUnless((DATA/'junior.wfield').is_file(),'Junior資料なし')
    def test_draw(self):
        field=read_package(DATA/'junior.wfield')[0]
        robot=read_package(DATA/'season.wrobot')[0]
        missing=set()
        for seed in range(20):
            f=layout(robot,field,seed)
            self.assertEqual(layout(robot,f,seed),f)
            colors={o['color'] for o in f['objects'] if o['id'].startswith('j26_shuffle_')}
            self.assertEqual(len(colors),4)
            expected={'#ffd630','#d20e00','#1a7935','#0150c6','#1e2228'}
            self.assertTrue(colors<=expected)
            missing.update(expected-colors)
            dirt=[box(o) for o in f['objects'] if o['id'].startswith('j26_peg_')]
            self.assertEqual(len(dirt),10)
            for i,a in enumerate(dirt):
                self.assertFalse(any(contact(a,b) for b in dirt[:i]))
        self.assertEqual(len(missing),5)
