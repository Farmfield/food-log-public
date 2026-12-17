import {dayKey,nativeCalorieGoal} from '../lib/daily-energy.js';
export async function readCalorieGoal(read) {
  const date=dayKey();let timer;
  try {
    const raw=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),15000);})]);
    return dayKey()===date?nativeCalorieGoal(raw):null;
  }catch(_){return null;}finally{clearTimeout(timer);}
}
