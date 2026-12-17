import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeIntake,todayEnergy,nativeCalorieGoal,calorieCard} from '../lib/daily-energy.js';
import {readCalorieGoal} from '../app-side/read-calorie-goal.js';

test('native intake handles both Zepp response wrappers and preserves zero',()=>{
 assert.equal(nativeIntake({dailyIntake:{calories:0}}),0);
 assert.equal(nativeIntake(JSON.stringify({data:{dailyIntake:{calories:732}}})),732);
 for(const response of [{},{code:0},{dailyIntake:{calories:null}},{dailyIntake:{calories:'732'}}])assert.equal(nativeIntake(response),null);
});
test('the card uses the native intake target without adding exercise or total burn again',()=>{
 const date='2026-12-04';
 for(const [intakeKcal,goalKcal,remainingKcal,ringLevel] of [[504,1942,1438,26],[2100,1942,-158,100],[0,1942,1942,0],[504,null,null,0]]){
  assert.deepEqual(calorieCard({date,intakeKcal,goalKcal,burnKcal:2500},420,date),{intakeKcal,goalKcal,remainingKcal,ringLevel,exerciseKcal:420});
 }
 assert.deepEqual(calorieCard({date:'2026-12-03',intakeKcal:504,goalKcal:1942},null,date),{intakeKcal:null,goalKcal:null,remainingKcal:null,ringLevel:0,exerciseKcal:null});
});
test('native goals use the same Zepp dailyGoal field as Health Overview',async()=>{
 assert.equal(nativeCalorieGoal({dailyGoal:{calories:1942},isIncludeExerciseCalories:true}),1942);
 assert.equal(nativeCalorieGoal(JSON.stringify({data:{dailyGoal:{calories:1942}}})),1942);
 for(const raw of [{},{code:0,dailyGoal:{calories:1942}},{dailyGoal:{calories:0}},{dailyGoal:{calories:'1942'}}])assert.equal(nativeCalorieGoal(raw),null);
 assert.equal(await readCalorieGoal(async()=>{throw Error('offline');}),null);
 assert.equal(await readCalorieGoal(async()=>({dailyGoal:{calories:1942}})),1942);
});
test('another days totals and missing or invalid burn values are never shown as zero',()=>{
 assert.deepEqual(todayEnergy({date:'2026-11-28',intakeKcal:732,burnKcal:2000},'2026-11-29'),{intakeKcal:null,burnKcal:null});
 assert.deepEqual(todayEnergy({date:'2026-11-29',intakeKcal:0,burnKcal:null},'2026-11-29'),{intakeKcal:0,burnKcal:null});
 assert.deepEqual(todayEnergy({date:'2026-11-29',intakeKcal:NaN,burnKcal:-1},'2026-11-29'),{intakeKcal:null,burnKcal:null});
});
