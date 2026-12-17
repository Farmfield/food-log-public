import {readGoals} from './read-goals';
import {nutrition} from '../lib/nutrition-model';
import { BaseSideService } from '../lib/zml-side';

import { createHelperClient } from './helper-api';
import {pairingToken} from '../lib/pairing';
import {dayKey, kcal} from '../lib/daily-energy';
import {foodHistory} from '../lib/food-history';


AppSideService(BaseSideService({
  async onRequest(request, respond) {
    const token=pairingToken(settings.settingsStorage.getItem('bridgeToken'));
    if(!token)return respond(null,{status:'pairing',message:'Pair in Zepp settings'});
    const helper=createHelperClient({request:options=>fetch(options),token,port:52841});
    if(request.method==='food.today'){
      const date=dayKey();
      const [food,goalReport]=await Promise.all([
        helper.foodToday().then(raw=>nutrition(raw,date)).catch(()=>({status:'unavailable',date})),
        readGoals(()=>dataSource.create('FoodLog').read({type:'READ_FOOD_LOG_DATA'}))
      ]);
      return respond(null,{food,goalReport});
    }
    if(request.method==='food.catalog'){
      try{return respond(null,await helper.catalog());}
      catch(_){return respond(null,{status:'unavailable'});}
    }
    if (request.method === 'food.summary') {
      const date=dayKey();
      const report={date,intakeKcal:null,burnKcal:null,goalKcal:null};
      await Promise.all([
        (async()=>{const result=await readGoals(()=>dataSource.create('FoodLog').read({type:'READ_FOOD_LOG_DATA'}));if(result.status==='ready'){report.goalKcal=result.values.kcal;report.macroGoals=result.values;}})(),
        (async()=>{
          try {
            const raw=await helper.foodToday();
            report.intakeKcal=foodHistory(raw,date).totalKcal;
            report.macros=nutrition(raw,date).totals;
          } catch(_) { /* Unavailable is not zero. */ }
        })(),
        (async()=>{
          try {
            const energy=await helper.energyToday();
            report.burnStatus=energy.status;
            if(energy.date===date&&energy.status==='ready')report.burnKcal=kcal(energy.burnKcal);
          }catch(_){report.burnStatus='unavailable';}
        })()
      ]);
      // Don't attach the next day's label to values read before midnight.
      if(dayKey()!==date)return respond(null,{date:dayKey(),intakeKcal:null,burnKcal:null});
      return respond(null,report);
    }
    if (request.method === 'bridge.save' || request.method === 'bridge.check') {
      try { return respond(null, await helper[request.method === 'bridge.save' ? 'save' : 'check'](request.params || {})); }
      catch (_) { return respond(null, {status: 'rejected', message: 'Invalid meal details.'}); }
    }
    return respond(null,{status:'rejected',message:'Unknown request.'});
  }
}));
