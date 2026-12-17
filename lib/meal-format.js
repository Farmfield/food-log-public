// Zepp uses the same UUID for all foods in one meal. This app creates one
// calorie-only food per meal. Identifier randomness is not authentication.
import { FOOD_PRESETS } from './food-presets.js';
export function newMealId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, key => {
    const n = Math.floor(Math.random() * 16);
    return (key === 'x' ? n : (n & 3) | 8).toString(16);
  });
}
export function mealSample(operation) {
  const sample = {
    s: 0, e: 1, u: (operation.updated || operation.time) - operation.time,
    uuid: operation.id, foodLogId: operation.id,
    energy: operation.kcal, mealType: operation.mealType,
    foodName: 'Watch calorie entry', foodText: operation.kcal + ' kcal entered on watch',
    mealName: 'Watch calorie entry', mealtime: operation.time,
    recognizeType: 'appNutritionFacts', eatingBehavior: '', labels: [],
    jsonExtra: JSON.stringify({recognizeSourceType: 'appNutritionFacts', mediaInfos: []})
  };
  const food = FOOD_PRESETS[operation.foodKey];
  if (!food) return sample;
  return {...sample, ...food, labels: food.labels.slice(), foodText: food.foodName,
    mealName: food.foodName, recognizeType: 'appText',
    jsonExtra: JSON.stringify({recognizeSourceType: 'appText', mediaInfos: []})};
}
