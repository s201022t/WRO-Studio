import {extractLineGraph} from './linegraph/sim/lineGraphPlanner.js';
import {createLineMatSamplerFromRgba} from './linegraph/sim/lineSensorSampler.js';
self.onmessage=({data:{data,w,h,wm,hm}})=>{try{self.postMessage({graph:extractLineGraph(createLineMatSamplerFromRgba(data,w,h,wm,hm))});}catch(e){self.postMessage({error:String(e.message||e)});}};
