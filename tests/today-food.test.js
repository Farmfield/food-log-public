import test from 'node:test';
import assert from 'node:assert/strict';
import {nutrition,goals} from '../lib/nutrition-model.js';
import {foodList} from '../lib/food-layout.js';

test('today totals include all pages and incomplete nutrients stay unknown',()=>{
 const entries=Array.from({length:6},(_,i)=>({name:'Meal '+i,time:Date.now(),kcal:100,protein:7,carbs:10,fat:i?4:null}));
 const log=nutrition({totalKcal:600,entries});
 const ui={rect(){},icon(){},ring(){},button(){},text(x,y,w,h,t){labels.push(t)}};
 const labels=[];
 for(const batch of [0,1]){
  labels.length=0;
  foodList(ui,{batch,log,goals:goals({kcal:2000,protein:100,carbs:200,fat:70}),activeBurn:0,status:''},{});
  for(const label of ['600','42 / 100 g','60 / 200 g','-- / 70 g'])assert.ok(labels.includes(label),label);
  assert.equal(labels.includes('Meal 5'),batch===1);
 }
});
