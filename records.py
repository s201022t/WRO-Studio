from uuid import uuid4
from packages import encode_package,sha256


def run_file(world,source_hash,seed,status,calibration_id=None):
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
    return encode_package(m,{'trace.csv':csv})
