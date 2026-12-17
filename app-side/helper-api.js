import { FOOD_PRESETS } from '../lib/food-presets.js';
import { summarize } from '../lib/basket.js';

export function createHelperClient({request, token, port}) {
  async function call(path, payload) {
    let timer;
    try {
      const response = await Promise.race([
        request({url: 'http://127.0.0.1:' + port + path, method: payload ? 'POST' : 'GET',
          headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token},
          ...(payload ? {body: JSON.stringify(payload)} : {})}),
        new Promise((_, reject) => {timer = setTimeout(() => reject(new Error('timeout')), 40000);})
      ]);
      if (response.status === 401) return {status: 'rejected', message: 'Phone helper pairing mismatch.'};
      const result = typeof response.body === 'string' ? JSON.parse(response.body) : response.body;
      if (!result || typeof result !== 'object') throw new Error('helper reply');
      return result;
    } finally { clearTimeout(timer); }
  }
  function payload(params, checking=false) {
    // New watch builds persist the name and values at Save. A later phone edit or
    // deletion must not change an operation fingerprint, including Check save.
    if(params.foodName!==undefined){
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id||'')||
         !Number.isInteger(params.kcal)||params.kcal<1||params.kcal>10000||params.mealType!==7||
         typeof params.foodName!=='string'||!params.foodName.trim()||params.foodName.length>80||
         !params.nutrients||typeof params.nutrients!=='object'||Array.isArray(params.nutrients))throw Error('meal snapshot');
      const nutrients={},keys=['carbohydrates','protein','fatTotal','fiber','sugar'];
      for(const key of Object.keys(params.nutrients)){
        const value=params.nutrients[key];
        if(!keys.includes(key)||!Number.isFinite(value)||value<0||value>2000)throw Error('meal nutrients');
        nutrients[key]=value;
      }
      return {id:params.id,kcal:params.kcal,mealType:7,foodName:params.foodName,...nutrients};
    }
    if (params.selection !== undefined) {
      const basket = summarize(params.selection);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id || '') ||
          !basket.foods.length || !Number.isInteger(params.kcal) || params.kcal < 1 || params.kcal > 10000 ||
          (!checking && basket.kcal !== params.kcal) || params.mealType !== 7)
        throw new Error('meal values');
      // Checking an older pending entry must use its original saved kcal,
      // even if a subsequent catalogue update corrected portion estimates.
      // The persisted snapshot also preserves the helper's exact meal fingerprint
      // across catalogue updates. Old pending operations had no nutrients.
      const nutrients={};
      if(params.nutrients!==undefined) {
        if(!params.nutrients || typeof params.nutrients!=='object' || Array.isArray(params.nutrients)) throw Error('meal nutrients');
        const keys=['carbohydrates','protein','fatTotal','fiber','sugar'];
        if(Object.keys(params.nutrients).some(key=>!keys.includes(key))) throw Error('meal nutrients');
        for(const key of keys) {
          if(!Object.prototype.hasOwnProperty.call(params.nutrients,key)) continue;
          const value=params.nutrients[key];
          if(!Number.isFinite(value)||value<0||value>2000) throw Error('meal nutrients');
          nutrients[key]=value;
        }
        if(!checking && JSON.stringify(Object.keys(nutrients).sort().map(key=>[key,nutrients[key]]))!==
            JSON.stringify(Object.keys(basket.nutrients).sort().map(key=>[key,basket.nutrients[key]]))) throw Error('meal nutrients');
      }
      return {id: params.id, kcal: params.kcal, mealType: 7, foodName: basket.foodName,...nutrients};
    }
    const food = FOOD_PRESETS[params.foodKey];
    if (!/^[0-9a-fA-F-]{36}$/.test(params.id || '') || !Number.isInteger(params.kcal) || params.kcal < 1 || params.kcal > 10000 ||
      !Number.isInteger(params.mealType) || params.mealType < 1 || params.mealType > 7 ||
      (params.foodKey && (!Object.prototype.hasOwnProperty.call(FOOD_PRESETS, params.foodKey) || food.energy !== params.kcal)))
      throw new Error('meal values');
    return {id: params.id, kcal: params.kcal, mealType: params.mealType, foodName: food ? food.foodName : 'Watch meal',
      ...(food ? {carbohydrates: food.carbohydrates, fatTotal: food.fatTotal, protein: food.protein, fiber: food.fiber} : {})};
  }
  return {
    status: () => call('/status'),
    energyToday: () => call('/energy/today'),
    foodToday: () => call('/nutrition/today'),
    catalog: () => call('/foods'),
    async save(params) {
      const meal = payload(params);
      try {
        const status = await call('/status');
        if (status.status === 'rejected') return status;
        if (!status.nutritionRead || !status.nutritionWrite) return {status: 'rejected', message: 'Allow nutrition in phone helper.'};
        if(meal.sugar!==undefined&&!status.nutritionSugar) return {status:'rejected',message:'Update Health Bridge on your phone.'};
        return await call('/meal', meal);
      } catch (_) { return {status: 'pending', message: 'Open phone helper,\nthen tap Check save.'}; }
    },
    async check(params) {
      try {return await call('/check', payload(params,true));}
      catch (_) {return {status: 'pending', message: 'Open phone helper,\nthen tap Check save.'};}
    }
  };
}
