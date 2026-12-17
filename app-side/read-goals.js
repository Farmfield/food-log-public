import {zeppGoals} from '../lib/nutrition-model.js';
import {dayKey} from '../lib/daily-energy.js';
export async function readGoals(read){
 const date=dayKey();let timer;
 try{
  const raw=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),15000);})]);
  if(dayKey()!==date)throw Error('Day changed');return zeppGoals(raw,date);
 }catch(_){return {status:'unavailable',date};}finally{clearTimeout(timer);}
}
