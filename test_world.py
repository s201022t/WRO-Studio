import unittest
from packages import ROOT,read_package
from world import World,integrate,pi


def demo(sample=lambda x,y:1):
    _,_,defs = read_package(ROOT/'examples/demo.wproject')
    return World(defs['demo.wrobot'],defs['demo.wfield'],sample)


class Physics(unittest.TestCase):
    def test_ideal(self):
        self.assertEqual(integrate(0,0,0,500,500,170),(500,0,0))
        for sign in (1,-1):
            d = sign*pi*170/4
            self.assertAlmostEqual(integrate(0,0,0,-d,d,170)[2],sign*pi/2)

    def test_lines(self):
        w = demo(lambda x,y:float(y<250))
        self.assertEqual(w.adc(),[0,0,4095,4095])
        w.yaw = pi
        self.assertEqual(w.adc(),[4095,4095,0,0])

    def test_motion(self):
        w = demo()
        for i in range(500):
            w.step(-.3,.3)
        self.assertGreater(w.yaw,0)
        self.assertLess(w.history[-1][0],0)
        self.assertGreater(w.history[-1][1],0)
        w.reset()
        self.assertEqual((w.seq,w.yaw,w.history),(0,0,[(0,0)]))

    def test_correction(self):
        w = demo()
        cal = read_package(ROOT/'examples/demo.wcal')[0]
        with self.assertRaises(ValueError):
            w.calibrate(cal,'wrong')
        w.calibrate(cal,cal['sourceSha256'])
        w.step(.25,.25)
        self.assertGreater(w.rate,0)
        w.calibrate()
        w.reset()
        w.step(.25,.25)
        self.assertEqual(w.rate,0)

    def test_push_and_wall(self):
        w = demo()
        w.scene.data.qpos[:2] = .85,.5
        for _ in range(4500):
            w.step(1,1)
        self.assertGreater(w.boxes[0][0],2330)
        contacts = w.scene.data.contact
        self.assertTrue(any(c.geom1==2 or c.geom2==2 for c in contacts))
        self.assertGreater(min(c.dist for c in contacts),-.002)
        self.assertTrue(w.touching)
        w.reset()
        self.assertEqual(w.boxes[0][:2],(1000,500))

    def test_layout(self):
        from contacts import layout
        w = demo()
        f = layout(w.robot,w.field,12)
        for _ in range(10):
            self.assertEqual(f,layout(w.robot,w.field,12))
        self.assertNotEqual(f,layout(w.robot,w.field,13))

    def test_record(self):
        from records import run_file
        from io import BytesIO
        w = demo()
        for _ in range(100):
            w.step(.2,.2)
        data = run_file(w,'1'*64,42,'stopped')
        m,a,_ = read_package(BytesIO(data),'run')
        self.assertEqual(m['duration_s'],.1)
        self.assertEqual(len(a['trace.csv'].splitlines()),102)

    def test_servos_and_gravity(self):
        w = demo()
        w.scene.data.qpos[9] = .20
        for i in range(4):
            w.scene.command(i+1,2000)
        for _ in range(200):
            w.step(0,0)
        for q in w.scene.data.qpos[3:7]:
            self.assertTrue(.25<q<=.41)
        for _ in range(1000):
            w.step(0,0)
        for q in w.scene.data.qpos[3:7]:
            self.assertAlmostEqual(q,1.57,delta=.002)
        self.assertAlmostEqual(w.scene.data.qpos[9],.03,delta=.002)
        w.reset()
        self.assertFalse(any(w.scene.data.ctrl))


    def test_delayed_sensor(self):
        w=demo()
        w.delay=2
        w.noise=.01
        def sample():
            w.reset()
            result=[w.measure()]
            for i in range(12):
                w.step(-.3,.3)
                result.append(w.measure())
            return result
        frames=sample()
        self.assertEqual(frames,sample())
        self.assertEqual(frames[0][3],frames[2][3])
        self.assertNotEqual(frames[0][3],frames[3][3])

    def test_lift_release(self):
        w=demo()
        obj=w.field['objects'][0]
        obj['shape']['size_mm']=[15,12,14]
        obj['mass_kg']['value']=.005
        w.robot['parts'][1]['pose'][0]+=70
        w.robot['servos'][0]['anchor_mm'][0]+=70
        w=World(w.robot,w.field,w.reflectance)
        data=w.scene.data
        data.qpos[7:10]=[.405,.1975,.075]
        for _ in range(120): w.step(0,0)
        self.assertAlmostEqual(data.qpos[9],.0745,delta=.001)
        w.scene.command(1,1000)
        heights=[]
        for _ in range(1200):
            w.step(0,0)
            heights.append(data.qpos[9])
        self.assertGreater(max(heights),.085)
        self.assertAlmostEqual(heights[-1],.0075,delta=.001)

    def test_score(self):
        w=demo()
        self.assertIsNone(w.score())
        w.field['scoreRules']=[dict(id='r',objectId='block',zone_mm=[900,400,1100,600],points=12)]
        self.assertEqual(w.score(),12)

    def test_sensor_config(self):
        base=demo()
        robot=base.robot
        robot['wheels'][0].update(gearRatio=2,encoderSign=-1)
        robot['imu']['rateSign']=-1
        robot['lineSensors'][0]['spotReferenceHeight_mm']=2.5
        w=World(robot,base.field,lambda x,y:float(x>326))
        self.assertEqual(w.adc(),[819,0,0,0])
        for _ in range(200): w.step(.3,.3)
        frame=w.measure()
        self.assertLessEqual(abs(frame[6]+2*frame[7]),1)
        self.assertGreater(frame[1],0)
        w.rate=1
        self.assertGreater(w.measure()[3],0)

    def test_chassis(self):
        base=demo()
        base.robot['supportOffset_mm']=70
        base.robot['motorParameters']['equivalent_drive_mass_kg']=dict(base.robot['mass_kg'],value=.5)
        w=World(base.robot,base.field,base.reflectance)
        for _ in range(1000): w.step(.25,.25)
        d=w.scene.data
        self.assertGreater(w.x,270)
        self.assertLess(abs(w.yaw),.02)
        d.qvel[3]=1
        for _ in range(50): w.step(0,0)
        self.assertGreater(d.qpos[3],.025)
        for _ in range(600): w.step(0,0)
        self.assertLess(abs(d.qpos[3]),.003)
        self.assertLess(max(abs(d.qpos[4:6])),.02)

    def test_zones(self):
        from contacts import layout
        w=demo()
        w.field['shuffle']['zones_mm']={'block':[800,400,870,470]}
        x,y=layout(w.robot,w.field,1)['objects'][0]['pose'][:2]
        self.assertTrue(830<=x<=840 and 430<=y<=440)
        rule=dict(id='r',objectId='block',zone_mm=[1010,490,1100,600],points=3,placement='inside')
        w.field['scoreRules']=[rule]
        self.assertEqual(w.score(),0)
        rule['placement']='overlap'
        self.assertEqual(w.score(),3)

class Mechanism(unittest.TestCase):
    def test_joint(self):
        from packages import encode_package,read_package
        from io import BytesIO
        from world import World
        w=demo()
        f=w.field
        f['assets']=[]
        f.pop('mat',None)
        obj=f['objects'][0]
        obj.update(restitution=.35,centerOfMass_mm=[1,0,0],joint=dict(kind='slide',axis=[1,0,0],anchor_mm=[0,0,0],limits=[-12,12]))
        raw=encode_package(f,{})
        field=read_package(BytesIO(raw))[0]
        s=World(w.robot,field,lambda x,y:1)
        j=s.scene.model.body('item0').jntadr[0]
        self.assertAlmostEqual(s.scene.model.jnt_range[j,1],.012)
        self.assertAlmostEqual(s.scene.model.body('item0').ipos[0],.001)
        s.scene.data.qvel[-1]=.3
        for _ in range(200): s.step(0,0)
        self.assertLessEqual(abs(s.scene.data.qpos[-1]),.013)
        s.reset()
        self.assertEqual(s.scene.data.qpos[-1],0)
        obj['joint']['axis']=[0,0,0]
        with self.assertRaises(ValueError): read_package(BytesIO(encode_package(f,{})))
