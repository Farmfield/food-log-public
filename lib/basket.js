import { FOODS } from './food-catalog.js';

export const SLOTS = [
  {key: 'meals', title: 'Meal', category: 'meal', multiple: true},
  {key: 'sweet', title: 'Snacks', category: 'sweet'},
  {key: 'drink', title: 'Drink', category: 'drink'}
];
export function emptySelection() { return {meals: [], sweet: null, drink: null}; }
export function selectedFood(id) { return FOODS.find(food => food.id === id) || null; }
export function normalizeSelection(selection) {
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) throw Error('Invalid selection');
  const legacy = !Object.prototype.hasOwnProperty.call(selection,'meals') &&
    (Object.prototype.hasOwnProperty.call(selection,'meal1') || Object.prototype.hasOwnProperty.call(selection,'meal2'));
  const allowed = legacy ? ['meal1','meal2','sweet','drink'] : ['meals','sweet','drink'];
  if (Object.keys(selection).some(key => !allowed.includes(key))) throw Error('Unknown slot');
  const meals = legacy ? [selection.meal1,selection.meal2].filter(id=>id != null) : selection.meals;
  if (!Array.isArray(meals) || meals.length > 32) throw Error('Invalid meal list');
  const result={meals:meals.slice(),sweet:selection.sweet || null,drink:selection.drink || null};
  for (const slot of SLOTS) {
    const ids=slot.multiple ? result.meals : [result[slot.key]].filter(id=>id != null);
    for (const id of ids) {
      const food=selectedFood(id);
      if (!food || food.category !== slot.category) throw Error('Invalid food for slot');
    }
  }
  return result;
}
export function summarize(selection) {
  const normalized=normalizeSelection(selection);
  const foods=[...normalized.meals,normalized.sweet,normalized.drink].filter(id=>id != null).map(selectedFood);
  const joined=foods.map(food=>food.logName).join(' + ');
  const nutrients={};
  for(const key of ['carbohydrates','protein','fatTotal','fiber','sugar']) {
    // Unknown is not zero, and a partial sum is not a meal total.
    if(foods.length && foods.every(food=>Number.isFinite(food[key]) && food[key]>=0))
      nutrients[key]=Math.round(foods.reduce((total,food)=>total+food[key],0)*100)/100;
  }
  return {foods,kcal:foods.reduce((total,food)=>total+food.kcal,0),
    foodName:joined.length>80 ? joined.slice(0,77)+'...' : joined,estimated:foods.some(food=>food.estimated),nutrients};
}
