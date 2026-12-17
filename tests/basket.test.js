import test from 'node:test';
import assert from 'node:assert/strict';
import {FOODS} from '../lib/food-catalog.js';
import {emptySelection, summarize} from '../lib/basket.js';
import {createHelperClient} from '../app-side/helper-api.js';

test('complete catalogue has stable unique IDs, valid kcal and names that fit the existing helper', () => {
  assert.equal(FOODS.length,36);
  assert.equal(new Set(FOODS.map(food=>food.id)).size,36);
  for (const food of FOODS) {
    assert.ok(Number.isInteger(food.kcal) && food.kcal>0);
    for(const key of ['carbohydrates','protein','fatTotal','sugar','fiber']) assert.ok(Number.isFinite(food[key])&&food[key]>=0,food.id+' '+key);
    assert.ok(food.sugar<=food.carbohydrates,food.id+' sugar is a carbohydrate subset');
  }
  const longest = category => FOODS.filter(food=>food.category===category).sort((a,b)=>b.logName.length-a.logName.length)[0].id;
  const basket=summarize({meal1:longest('meal'),meal2:longest('meal'),sweet:longest('sweet'),drink:longest('drink')});
  assert.ok(basket.foodName.length<=80);
});

test('food categories are enforced and the same food can be selected in both meal slots', () => {
  assert.throws(()=>summarize({...emptySelection(),drink:'banana'}));
  assert.throws(()=>summarize({...emptySelection(),meal1:'unknown'}));
  assert.equal(summarize({meal1:'banana',meal2:'banana',sweet:null,drink:null}).kcal,210);
});

test('Abisko options distinguish one bread with four slices from two breads with eight slices',()=>{
 const food=FOODS.find(f=>f.id==='abisko-medwurst2');
 assert.equal(food.category,'meal');assert.equal(food.kcal,Math.round(80*300/100+8*(200/35)*410/100));
 assert.equal(food.kcal,427);assert.equal(food.carbohydrates,47.66);
 assert.equal(food.protein,13.06);assert.equal(food.fatTotal,19.58);
 assert.equal(food.sugar,10.45);assert.equal(food.fiber,3.12);
 assert.equal(summarize({meals:[food.id],sweet:null,drink:null}).kcal,427);
 const single=FOODS.find(f=>f.id==='abisko-medwurst1');
 assert.equal(single.kcal,Math.round(40*300/100+4*(200/35)*410/100));assert.equal(single.kcal,214);
 assert.equal(single.carbohydrates,23.83);assert.equal(single.protein,6.53);assert.equal(single.fatTotal,9.79);
 assert.equal(single.sugar,5.22);assert.equal(single.fiber,1.56);
 assert.notEqual(single.name,food.name);assert.equal(food.logName,'2x Abisko+8 medwurst');
 assert.equal(summarize({meals:[single.id],sweet:null,drink:null}).kcal,214);
});

test('corrected branded portions use grams for steak/sauce/fries and millilitres for ice cream',()=>{
 const food=id=>FOODS.find(f=>f.id===id);
 assert.equal(food('entrecote-bea').kcal,Math.round(250*200/100+70*650/100));
 assert.equal(food('fries').kcal,Math.round(250*153/100));
 assert.equal(food('gb-nougat500').category,'sweet');
 assert.equal(food('gb-nougat500').kcal,Math.round(500*124/100));
});

test('checking a pending entry preserves its original calories after a catalogue correction',async()=>{
 const requests=[];
 const helper=createHelperClient({token:'test',port:52841,request:async r=>{requests.push(r);return{status:200,body:{status:'saved'}};}});
 const old={id:'12345678-1234-4234-8234-123456789012',kcal:2429,mealType:7,selection:{meals:['entrecote-bea','fries','garlic-baguette'],sweet:null,drink:null}};
 assert.equal((await helper.check(old)).status,'saved');
 assert.equal(requests.length,1);assert.ok(requests[0].url.endsWith('/check'));
 assert.equal(JSON.parse(requests[0].body).kcal,2429);
 assert.equal(JSON.parse(requests[0].body).carbohydrates,undefined);
 await assert.rejects(()=>helper.save(old));assert.equal(requests.length,1);
});

test('one combined helper record sums portion nutrients and preserves selected names',async()=>{
  const selection={meals:['schnitzel','fries'],sweet:'jacky',drink:'milk330'};
  const params={id:'12345678-1234-4234-8234-123456789012',selection,kcal:1135,mealType:7,nutrients:summarize(selection).nutrients};
  const requests=[];
  const helper=createHelperClient({token:'test',port:52841,request:async r=>{
    requests.push(r);return {status:200,body:r.url.endsWith('/status')?{nutritionRead:true,nutritionWrite:true,nutritionSugar:true}:{status:'saved'}};
  }});
  await helper.save(params);
  const body=JSON.parse(requests[1].body);
  assert.equal(body.kcal,1135);assert.equal(body.mealType,7);
  assert.equal(body.foodName,'Schnitzel200g + Fries250g + Jacky120g + Milk33cl');
  assert.equal(body.carbohydrates,128.61);assert.equal(body.protein,52.6);assert.equal(body.fatTotal,43.06);
  assert.equal(body.fiber,8.85);assert.equal(body.sugar,41.81);
  await assert.rejects(()=>helper.save({...params,kcal:1}));
  assert.equal(requests.length,2);
});

test('a missing nutrient stays unknown, and an older phone helper cannot silently discard sugar',async()=>{
 const food=FOODS.find(f=>f.id==='banana'),previous=food.fiber;
 try{delete food.fiber;assert.equal(summarize({meals:['banana','apple'],sweet:null,drink:null}).nutrients.fiber,undefined);}finally{food.fiber=previous;}
 const requests=[];const helper=createHelperClient({token:'test',port:52841,request:async r=>{requests.push(r);return{status:200,body:{nutritionRead:true,nutritionWrite:true}};}});
 const selection={meals:['whey80-chocolate'],sweet:null,drink:null};
 const result=await helper.save({id:'12345678-1234-4234-8234-123456789012',selection,kcal:143,mealType:7,nutrients:summarize(selection).nutrients});
 assert.equal(result.status,'rejected');assert.match(result.message,/Update Health Bridge/);assert.equal(requests.length,1);
});

test('new fixed portions use whole snack bags and water for the whey serving',()=>{
 const food=id=>FOODS.find(f=>f.id===id);
 assert.equal(food('whey80-chocolate').kcal,Math.round(386*.37));
 assert.equal(food('whey80-chocolate').protein,27.01);
 assert.match(food('whey80-chocolate').portion,/water/);
 assert.equal(food('cheez-cruncherz225').kcal,Math.round(590*2.25));
 assert.equal(food('cheez-cruncherz225').carbohydrates,99);
 assert.equal(food('grillchips40').kcal,Math.round(517*.4));
 assert.equal(food('grillchips40').fatTotal,13.2);
 const soda=summarize({meals:[],sweet:null,drink:'soda330'});
 assert.equal(soda.nutrients.protein,0);assert.equal(soda.nutrients.fatTotal,0);
 const repeat=summarize({meals:['whey80-chocolate','whey80-chocolate'],sweet:null,drink:null});
 assert.equal(repeat.nutrients.protein,54.02);
});

test('pending nutrient snapshots survive future catalogue changes; changed save values are rejected',async()=>{
 const requests=[];
 const helper=createHelperClient({token:'test',port:52841,request:async r=>{requests.push(r);return{status:200,body:{status:'saved'}};}});
 const operation={id:'12345678-1234-4234-8234-123456789012',kcal:143,mealType:7,
   selection:{meals:['whey80-chocolate'],sweet:null,drink:null},nutrients:{carbohydrates:2.5,protein:26,fatTotal:3}};
 assert.equal((await helper.check(operation)).status,'saved');
 const body=JSON.parse(requests[0].body);assert.equal(body.protein,26);assert.equal(body.carbohydrates,2.5);
 await assert.rejects(()=>helper.save(operation),/meal nutrients/);
 await assert.rejects(()=>helper.save({...operation,nutrients:{protein:-1}}),/meal nutrients/);
 assert.equal(requests.length,1);
});
