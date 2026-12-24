import json
from datetime import datetime,timezone
from uuid import uuid4
from packages import encode_package,sha256,save_new,read_package
from io import BytesIO


def remember_calibration(folder,data):
    m,assets,_=read_package(BytesIO(data),'calibration')
    folder.mkdir(exist_ok=True,parents=True)
    key=sha256(m['id'].encode()).hexdigest()
    path=folder/f"{key}-r{m['revision']}.wcal"
    if path.exists():
        if read_package(path,'calibration')[:2]!=(m,assets):
            raise ValueError('補正履歴に内容の異なる同一版があります。版を更新してください')
    else:
        save_new(path,data)
    return path


def digest(v):
    return sha256(json.dumps(v,sort_keys=True,allow_nan=False).encode()).hexdigest()


def run_file(world,source_hash,seed,status,calibration_id=None,revision=None,goal=None):
    robot,field = world.robot,world.field
    if not world.seq:
        raise ValueError('走行データがありません')
    rows = ['t_s,x_mm,y_mm,yaw_rad,left_mm_s,right_mm_s,quality']
    for row in world.samples:
        rows.append(','.join(map(str,row))+',synthetic')
    csv = ('\n'.join(rows)+'\n').encode()
    m = dict(schemaVersion=1,id=str(uuid4()),revision=1,kind='run',name='仮想走行',
             dataStatus='synthetic',origin='simulated',status=status,
             robotId=robot['id'],robotRevision=robot['revision'],
             fieldId=field['id'],fieldRevision=field['revision'],
             sourceSha256=source_hash,seed=seed,duration_s=world.seq*world.dt,
             collisions=world.collisions,endPose=[world.x,world.y,0,0,0,world.yaw],
             trajectory='trace.csv',assets=[dict(path='trace.csv',sha256=sha256(csv).hexdigest())])
    if calibration_id: m['calibrationId']=calibration_id
    conditions=dict(createdUtc=datetime.now(timezone.utc).isoformat(),step_s=world.dt,
        robotSha256=digest(robot),fieldSha256=digest(field),surfaceId=field['surfaceId'],
        mass_kg=robot['mass_kg'],battery=robot['motorParameters'].get('battery_voltage_V'),
        wheels=robot['wheels'],servos=robot['servos'],track_mm=world.track,gains=world.gains,
        calibrationRevision=revision,videoId=None,robotAssets=robot['assets'])
    import mujoco
    conditions.update(physicsVersion=mujoco.__version__,sleepEnabled=world.scene.sleeping)
    if goal and 'delivery' in goal:
        from evaluation import delivery_report
        conditions['delivery']=delivery_report(world,goal)
    if status=='finished' and field.get('profile') in ('senior-2026','junior-2026'):
        from competition import score_sheet
        conditions['provisionalScore']=score_sheet(field,world.scene)
    data=json.dumps(conditions,ensure_ascii=False,allow_nan=False).encode()
    m['assets'].append(dict(path='conditions.json',sha256=sha256(data).hexdigest()))
    return encode_package(m,{'trace.csv':csv,'conditions.json':data})
