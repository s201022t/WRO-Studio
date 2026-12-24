from contacts import extent,box,layout
from scene import Scene
from collections import deque
from random import Random
from math import cos, sin, degrees, expm1, pi, isfinite


def integrate(x,y,yaw,left,right,track):
    half = (right-left)/(2*track)
    distance = (left+right)*.5*(sin(half)/half if half else 1)
    return x+distance*cos(yaw+half), y+distance*sin(yaw+half), yaw+2*half


def value(item):
    v = item['value']
    if v is None or not isfinite(v) or v <= 0:
        raise ValueError('機体の正のパラメータが必要です')
    return v


def sensor_radius(sensor):
    h=value(sensor['height_mm'])
    return .5*value(sensor['spot_mm'])*h/sensor.get('spotReferenceHeight_mm',h)


class World:
    dt = .001

    def __init__(self, robot, field, reflectance,meshes=None):
        self.robot, self.field, self.reflectance = robot, field, reflectance
        layout(robot,field)
        self.extent = extent(robot)
        self.gains = (1,1)
        self.track = value(robot['track_mm'])
        wheels = sorted(robot['wheels'], key=lambda w:w['side'])
        self.scale = [pi*value(w['diameter_mm'])/(value(w['counts_per_rev'])*w.get('gearRatio',1)*w.get('encoderSign',1)) for w in wheels]
        self.sensors = sorted(robot['lineSensors'],key=lambda s:s['channel'])
        m = robot['motorParameters']
        def param(key,default):
            result = m.get(key,{'value':default})['value']
            if result is None or not isfinite(result) or result<0:
                raise ValueError('機体パラメータを確認してください '+key)
            return result
        self.drive_mass = param('equivalent_drive_mass_kg',0)
        self.voltage = param('battery_voltage_V',1)
        nominal = param('nominal_voltage_V',1)
        if not nominal or ('battery_voltage_V' in m)!=('nominal_voltage_V' in m):
            raise ValueError('公称電圧と電源電圧の両方が必要です')
        self.voltage_ratio = self.voltage/nominal
        self.bias = robot['imu']['bias_rad_s']['value']
        if self.bias is None: raise ValueError('IMUバイアスが不明です')
        self.noise = param('gyro_sigma_rad_s',0)
        self.adc_noise = param('adc_sigma',0)
        self.delay = round(param('sensor_delay_s',0)/self.dt)
        self.period = max(1,round(param('sensor_period_s',self.dt)/self.dt))
        if self.delay>1000 or self.period>1000: raise ValueError('センサー周期か遅延が1秒を超えています')
        self.seed = field['shuffle']['seed']
        self.alpha = -expm1(-self.dt/value(m['time_constant_s']))
        self.speed = value(m['max_speed_mm_s'])
        self.dead = m['deadzone_duty']['value']
        if self.dead is None or not 0 <= self.dead < 1:
            raise ValueError('不感帯を確認してください')
        self.meshes = meshes
        self.scene = Scene(robot,field,meshes)
        self.reset()

    def calibrate(self,cal=None,source=None):
        self.track = value(self.robot['track_mm'])
        self.gains = (1,1)
        if cal is None:
            return
        if (cal['robotId']!=self.robot['id'] or cal['robotRevision']!=self.robot['revision']
                or cal['surfaceId']!=self.field['surfaceId'] or cal['sourceSha256']!=source):
            raise ValueError('補正の機体・版・路面・ソースが一致しません')
        from records import digest
        values=dict(robotSha256=digest(self.robot),fieldSha256=digest(self.field),
                    fieldId=self.field['id'],fieldRevision=str(self.field['revision']))
        for k,v in values.items():
            if k in cal['conditions'] and cal['conditions'][k]!=v:
                raise ValueError('補正の構成条件が一致しません '+k)
        if cal['adoption']=='rejected' or not cal['fitRunIds'] or not cal['holdoutRunIds']:
            raise ValueError('補正の検証条件を確認してください')
        if not cal['conditions'] or cal['corrected']['rmse_mm']>=cal['baseline']['rmse_mm']:
            raise ValueError('測定条件または独立検証の改善を確認できません')
        params = cal['parameters']
        keys = ('effective_track_mm','left_gain','right_gain')
        if set(params)!=set(keys) or any(params[k]['status']=='unknown' for k in keys):
            raise ValueError('未対応または不明な補正項目です')
        track,left,right = [value(params[k]) for k in keys]
        self.track,self.gains = track,(left,right)

    def reset(self):
        self.rng = Random(self.seed)
        self.frames = deque(maxlen=self.delay+1)
        self.measured_yaw = 0
        self.scene.reset()
        self.boxes = [box(o) for o in self.field['objects']]
        pose = self.field['startPose']
        self.x,self.y,self.yaw = pose[0],pose[1],pose[5]
        self.rate = self.seq = 0
        self.velocity = [0.,0.]
        self.travel = [0.,0.]
        self.history = [(0,0)]
        self.samples = [(0,self.x,self.y,self.yaw,0,0)]
        self.collisions = 0
        self.touched=set()
        self.last_touch=-100
        self.touching = False

    def adc(self):
        c,s = cos(self.yaw),sin(self.yaw)
        result = []
        for sensor in self.sensors:
            x,y = sensor['pose'][:2]
            px,py = self.x+c*x-s*y,self.y+s*x+c*y
            radius = sensor_radius(sensor)
            brightness = sum(self.reflectance(px+dx,py+dy) for dx,dy in
                [(0,0),(radius,0),(-radius,0),(0,radius),(0,-radius)])/5
            if not 0 <= brightness <= 1:
                raise ValueError('反射率が範囲外です')
            low,high = 0,value(sensor['adc_max'])
            noise = self.rng.gauss(0,self.adc_noise) if self.adc_noise else 0
            result.append(round(min(high,max(low,low+(high-low)*brightness+noise))))
        return result

    def step(self,left,right):
        for i,pwm in enumerate((left,right)):
            if not isfinite(pwm) or abs(pwm)>1:
                raise ValueError('PWMが範囲外です')
            goal = self.gains[i]*self.speed*self.voltage_ratio*max(0,abs(pwm)-self.dead)/(1-self.dead)
            self.velocity[i] += self.alpha*((goal if pwm>=0 else -goal)-self.velocity[i])
        self.scene.step(self)
        l,r = self.velocity
        for i in range(2): self.travel[i] += self.velocity[i]*self.dt
        if self.touching:
            self.collisions += int(self.seq-self.last_touch>50)
            self.last_touch=self.seq
        self.seq += 1
        self.samples.append((self.seq*self.dt,self.x,self.y,self.yaw,l,r))
        self.history.append(tuple(round(d/k) for d,k in zip(self.travel,self.scale)))
        if len(self.history)>21:
            self.history.pop(0)

    def score(self):
        if self.field.get('profile') in ('senior-2026','junior-2026'):
            from competition import evaluate_field
            return evaluate_field(self.field,self.scene)
        rules=self.field['scoreRules']
        if not rules: return None
        objects={o['id']:b for o,b in zip(self.field['objects'],self.boxes)}
        total=0
        for rule in rules:
            x1,y1,x2,y2=rule['zone_mm']
            x,y=objects[rule['objectId']][:2]
            from contacts import inside,contact
            body=objects[rule['objectId']]
            mode=rule.get('placement','center')
            if mode=='inside':
                match=inside((x-x1,y-y1,*body[2:]),(x2-x1,y2-y1))
            elif mode=='overlap':
                match=contact(body,((x1+x2)/2,(y1+y2)/2,0,(x2-x1)/2,(y2-y1)/2)) is not None
            else: match=x1<=x<=x2 and y1<=y<=y2
            if match: total+=rule['points']
        return total

    def measure(self):
        counts = self.history[-1]
        distance = sum(n*k for n,k in zip(counts,self.scale))/2
        speed = [(n-old)*k/(self.dt*max(1,len(self.history)-1))
                 for n,old,k in zip(counts,self.history[0],self.scale)]
        if self.seq%self.period==0 or not self.frames:
            rate=self.rate*self.robot['imu'].get('rateSign',1)+self.bias+(self.rng.gauss(0,self.noise) if self.noise else 0)
            self.last_sample=(distance,rate,*speed,*counts,*self.adc())
        self.frames.append(self.last_sample)
        distance,rate,*rest=self.frames[0]
        if self.seq: self.measured_yaw+=rate*self.dt
        return [self.seq,distance,-degrees(self.measured_yaw),-degrees(rate),*rest]

    def tick(self,p):
        frame=self.measure()
        if len(self.sensors)==2:
            frame=frame[:-2]+[0,*frame[-2:],0]  # ZIP版は中央2chのみ参照
        p.stdin.write((' '.join(map(str,frame))+'\n').encode())
        p.stdin.flush()
        reply = p.stdout.readline(256).split()
        if hasattr(self,'diagnostics'):
            self.diagnostics.append((frame,b' '.join(reply).decode('utf8','replace')))
        if len(reply)!=8 or int(reply[0])!=self.seq:
            raise RuntimeError('制御応答の周期が一致しません')
        if int(reply[7]):
            number=int(reply[7])
            labels='正常 中断 エンコーダ IMU 期限超過 時間超過 無効な動作 古い計測値 失速 ライン逸脱 ライン異常 交差未検出 停止条件 逆方向 開始時に移動 速度超過 コア応答なし ログ容量超過 緊急停止 校正 設定 センサー'.split()
            reason=labels[number] if 0<number<len(labels) else '未定義。制御版と詳細ログを確認'
            raise RuntimeError(f'動作 {int(reply[5])} で制御異常 {number}（{reason}）')
        if int(reply[4]):
            self.scene.command(int(reply[3]),int(reply[4]))
        self.step(float(reply[1]),float(reply[2]))
        return bool(int(reply[6]))

