import {FOODS} from './food-catalog.js';

export function validateCatalog(data) {
 if(!data||typeof data.revision!=='string'||!data.revision.length||data.revision.length>80||!Array.isArray(data.foods)||data.foods.length>200)throw Error('Invalid food list');
 const ids=new Set();
 const foods=data.foods.map(food=>{
  if(!food||typeof food.id!=='string'||! /^[a-zA-Z0-9_-]{1,80}$/.test(food.id)||ids.has(food.id)||!['meal','sweet','drink'].includes(food.category)||
   typeof food.name!=='string'||!food.name.trim()||food.name.length>60||typeof food.portion!=='string'||food.portion.length>100||
   !Number.isInteger(food.kcal)||food.kcal<1||food.kcal>10000||typeof food.logName!=='string'||!food.logName.length||food.logName.length>80)throw Error('Invalid food');
  ids.add(food.id);
  const clean={id:food.id,category:food.category,name:food.name,portion:food.portion,logName:food.logName,kcal:food.kcal};
  for(const key of ['carbohydrates','protein','fatTotal','fiber','sugar'])if(food[key]!==undefined&&food[key]!==null){
   if(!Number.isFinite(food[key])||food[key]<0||food[key]>2000)throw Error('Invalid nutrients');clean[key]=food[key];
  }
  for(const flag of ['estimated','nutrientsEstimated','sugarEstimated','fiberEstimated'])if(food[flag]!==undefined){if(typeof food[flag]!=='boolean')throw Error('Invalid estimate');clean[flag]=food[flag];}
  return clean;
 });
 return {revision:data.revision,foods};
}
export function applyCatalog(data) {
 const checked=validateCatalog(data);
 FOODS.splice(0,FOODS.length,...checked.foods);
 return checked;
}
export function cleanDraft(draft) {
 const result={...draft};
 for(const [key,category] of [['food1','meal'],['food2','meal'],['food3','meal'],['sweet','sweet'],['drink','drink']])
  if(result[key]!=null&&!FOODS.some(food=>food.id===result[key]&&food.category===category))result[key]=null;
 return result;
}
