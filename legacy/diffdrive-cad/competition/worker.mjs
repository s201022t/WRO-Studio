import {plan} from './engine.mjs';
self.onmessage=({data})=>{try{const result=plan(data.project,{onStep:progress=>self.postMessage({id:data.id,progress})});self.postMessage({id:data.id,result});}catch(e){self.postMessage({id:data.id,error:String(e.message||e)});}};
