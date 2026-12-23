from control_probe import execute
from hashlib import sha256
import numpy as np

digests=[]
for i in range(10):
    w=execute('tank(100,5);')
    digests.append(sha256(np.asarray(w.samples).tobytes()).hexdigest())
assert len(set(digests))==1
print('10/10',digests[0])
