import unittest
from test_world import demo
from route import search
from threading import Event


class Routes(unittest.TestCase):
    def setUp(self):
        self.world=demo()

    def route(self,x,y,mode='auto'):
        return search(self.world.robot,self.world.field,
                      [dict(xy_mm=[x,y],yaw_rad=0,mode=mode,stop=True)],Event())

    def test_batch_equivalence(self):
        from route import candidates, _solve
        from unittest.mock import patch
        goal=dict(xy_mm=[450,250],yaw_rad=0,mode='auto',stop=True)
        args=self.world.robot,self.world.field,[goal],Event()
        with patch('route._solve',wraps=_solve) as solve:
            plans=candidates(*args)
            self.assertEqual(solve.call_count,1)
        def slow(payload,stop):
            if 'variants' in payload: raise TimeoutError
            return _solve(payload,stop)
        with patch('route._solve',side_effect=slow):
            with self.assertRaisesRegex(ValueError,'時間上限'): candidates(*args)
        self.assertIn(self.route(450,250),plans)
        args[-1].set()
        with self.assertRaises(InterruptedError): candidates(*args)

    def test_reverse(self):
        result=self.route(150,250,'reverse')
        self.assertEqual(result[0]['value'],-100)

    def test_obstacle(self):
        with self.assertRaises(ValueError): self.route(1000,500)
        with self.assertRaises(ValueError): self.route(300,300,'line')

    def test_signed_angle(self):
        commands=self.route(250,650,'straight')
        self.assertEqual([c['value'] for c in commands],[-90,400,90])

    def test_valid_line(self):
        goal=dict(xy_mm=[350,250],yaw_rad=0,mode='line',stop=True)
        cmds=search(self.world.robot,self.world.field,[goal],Event(),lambda x,y:1 if abs(y-250)>20 else .5)
        self.assertEqual(cmds[0]['kind'],'line')
        with self.assertRaises(ValueError):
            search(self.world.robot,self.world.field,[goal],Event(),lambda x,y:1)

    def test_limit_and_cancel(self):
        targets=[dict(xy_mm=[350 if i%2==0 else 250,250],yaw_rad=0,mode='auto',stop=True) for i in range(33)]
        with self.assertRaisesRegex(ValueError,'32'):
            search(self.world.robot,self.world.field,targets,Event())
        stop=Event()
        stop.set()
        with self.assertRaises(InterruptedError):
            search(self.world.robot,self.world.field,targets,stop)

    def test_detour(self):
        targets=[dict(xy_mm=pt,yaw_rad=0,mode='auto',stop=True) for pt in [[450,500],[1450,500],[1700,500]]]
        cmds=search(self.world.robot,self.world.field,targets,Event())
        self.assertTrue(any(abs(c['y']-500)>100 and c['x']>450 for c in cmds))
        self.assertAlmostEqual(cmds[-1]['x'],1700)

    def test_rotation_only(self):
        # 前後左右に収まるが斜めの外接角が壁に当たる。
        self.world.field['startPose'][:2]=[111,250]
        targets=[dict(xy_mm=[111,250],yaw_rad=1.57079632679,mode='auto',stop=True)]
        with self.assertRaises(ValueError):
            search(self.world.robot,self.world.field,targets,Event())

    def test_long(self):
        cmds=self.route(1250,250.2,'straight')
        self.assertEqual([c['kind'] for c in cmds],['tank','tank'])
        self.assertEqual([c['value'] for c in cmds],[500,500])

    def test_fork(self):
        from packages import ROOT,read_package
        from route import generate
        m,a,c=read_package(ROOT/'examples/fork.wproject')
        plan=search(c[m['robot']['path']],c[m['field']['path']],m['targets'],Event())
        self.assertEqual([k['kind'] for k in plan],['tank','arm','tank','arm','tank'])
        self.assertEqual(generate(plan).read_bytes().replace(b'\r\n',b'\n'),a[m['source']['path']].replace(b'\r\n',b'\n'))

    def test_carry(self):
        from packages import ROOT,read_package
        from route import carry_trials
        from copy import deepcopy
        m,_,c=read_package(ROOT/'examples/fork.wproject')
        goals=m['targets']
        original=deepcopy(goals)
        plans=list(carry_trials(c[m['robot']['path']],c[m['field']['path']],goals,Event(),None))
        self.assertGreaterEqual(len(plans),2)
        self.assertEqual(goals,original)
        for plan in plans:
            self.assertEqual([cmd['second'] for cmd in plan if cmd['kind']=='arm'],[1430,1500])
            self.assertAlmostEqual(plan[-1]['x'],365)
            self.assertAlmostEqual(plan[-1]['y'],250)

    def test_through(self):
        from route import cpp
        goals=[dict(xy_mm=[x,250],yaw_rad=0,mode='straight',stop=x==450) for x in (350,450)]
        cs=search(self.world.robot,self.world.field,goals,Event())
        self.assertIn('pass();',cpp(cs))
        goals[-1]['stop']=False
        with self.assertRaises(ValueError): search(self.world.robot,self.world.field,goals,Event())

    def test_object_plans(self):
        from route import contact_trials
        goals=[dict(xy_mm=[1100,500],mode='straight',pushId='block',stop=True,yaw_rad=0),
               dict(xy_mm=[850,500],mode='reverse',stop=True,yaw_rad=0,delivery=dict(id='block',xy=[1225,500],radius=40))]
        trials=list(contact_trials(self.world.robot,self.world.field,goals,Event(),None))
        self.assertGreater(len(trials),1)
        self.assertTrue(all(cs[0]['compensated'] for cs in trials))

    def test_release_speed(self):
        from route import generate
        release=dict(kind='tank',value=180.3,percent=10)
        self.assertIn('tank(180.30000000, 10); stop();',generate([release]).read_text())
        for invalid in (dict(release,percent=15),dict(release,kind='line')):
            with self.assertRaises(ValueError): generate([invalid])

    def test_normal_bends_and_speed(self):
        from math import pi
        from route import candidates,cpp
        w=self.world
        w.robot['dataStatus']='provisional'
        for kind,xy,yaw,end in [('curve',[450,450],pi/2,[450,650]),
                                ('shift',[650,350],0,[850,350])]:
            goals=[dict(mode='auto',xy_mm=xy,yaw_rad=yaw,stop=False),
                   dict(mode='auto',xy_mm=end,yaw_rad=yaw,stop=True)]
            plans=candidates(w.robot,w.field,goals,Event())
            fast,slow=[p for p in plans if p[0]['kind']==kind]
            self.assertIn(', 10); pass();',cpp(fast))
            self.assertIn(', 5); pass();',cpp(slow))
            self.assertLess(sum(c['seconds'] for c in fast),sum(c['seconds'] for c in slow))
            self.assertEqual(cpp(fast).count('stop();'),1)
            goals[0]['stop']=True
            plans=candidates(w.robot,w.field,goals,Event())
            self.assertTrue(any(p[0]['kind']==kind for p in plans))
            self.assertTrue(all('pass();' not in cpp(p) for p in plans))

    def test_invalid_joins(self):
        from route import cpp
        for a,b in [('line','tank'),('curve','spin'),('shift','arm'),('spin','curve')]:
            with self.assertRaises(ValueError):
                cpp([dict(kind=a,value=200,second=45,through=True),dict(kind=b,value=90)])
        for values in ((-100,-100),(100,-100)):
            with self.assertRaises(ValueError):
                cpp([dict(kind='tank',value=values[0],through=True),dict(kind='tank',value=values[1])])

    def test_line_pass_and_limits(self):
        from route import candidates,cpp
        w=self.world
        goals=[dict(xy_mm=[x,250],mode='line',yaw_rad=0,stop=x==450) for x in (350,450)]
        plans=candidates(w.robot,w.field,goals,Event(),lambda x,y:.5 if abs(y-250)<=20 else 1)
        self.assertEqual(len(plans),1)
        self.assertIn('line(100.00000000, 5); pass();',cpp(plans[0]))
        with self.assertRaises(ValueError):
            candidates(w.robot,w.field,goals,Event(),lambda x,y:1)

    def test_filter(self):
        from route import restrict
        a=[dict(kind='tank',through=True),dict(kind='tank')]
        b=[dict(kind='spin')]
        self.assertEqual(restrict([a,b],['tank','spin']),[b])
        self.assertEqual(restrict([a,b],['tank','pass']),[a])
        with self.assertRaisesRegex(ValueError,'必要な動作'): restrict([a,b],['arm'])
