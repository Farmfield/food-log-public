import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FOODS} from '../lib/food-catalog.js';
import {validateCatalog,applyCatalog,cleanDraft} from '../lib/catalog-sync.js';
import {summarize} from '../lib/basket.js';
import {createHelperClient} from '../app-side/helper-api.js';
const defaults=JSON.parse(JSON.stringify(FOODS));
const custom={id:'custom-portion',category:'meal',name:'My sandwich',portion:'1 sandwich',logName:'My sandwich',kcal:234,protein:12};
test('phone seed matches all existing watch foods exactly',()=>{
 const seed=JSON.parse(fs.readFileSync(new URL('./fixtures/phone-food-catalog.json',import.meta.url)));
 assert.deepEqual(seed,defaults);
});
test('custom foods, changed categories and removed selections use the downloaded list',()=>{
 try{
  applyCatalog({revision:'1',foods:[custom,{...defaults.find(f=>f.id==='banana'),category:'sweet'}]});
  const basket=summarize({meals:['custom-portion'],sweet:'banana',drink:null});
  assert.equal(basket.kcal,339);assert.equal(basket.nutrients.protein,13.3);
  assert.equal(basket.nutrients.carbohydrates,undefined);
  assert.deepEqual(cleanDraft({food1:'apple',food2:'custom-portion',food3:'banana',sweet:'banana',drink:null}),
   {food1:null,food2:'custom-portion',food3:null,sweet:'banana',drink:null});
 }finally{applyCatalog({revision:'defaults',foods:defaults});}
});
test('invalid downloads do not overwrite the working catalogue and an intentionally empty list is valid',()=>{
 for(const foods of [[custom,custom],[{...custom,kcal:-1}],[{...custom,category:'x'}],[{...custom,protein:NaN}]]){
  assert.throws(()=>applyCatalog({revision:'bad',foods}));assert.deepEqual(FOODS,defaults);
 }
 assert.deepEqual(validateCatalog({revision:'empty',foods:[]}).foods,[]);
});
test('saved snapshot survives a rename, changed calories, removed food and side-service restart',async()=>{
 const calls=[];
 const helper=createHelperClient({token:'test',port:52841,request:async r=>{calls.push(r);return{status:200,body:r.url.endsWith('/status')?{nutritionRead:true,nutritionWrite:true,nutritionSugar:true}:{status:'saved'}};}});
 const operation={id:'12345678-1234-4234-8234-123456789012',kcal:234,mealType:7,foodName:'My sandwich',
  selection:{meals:['custom-portion'],sweet:null,drink:null},nutrients:{protein:12}};
 assert.equal((await helper.save(operation)).status,'saved');
 assert.equal((await helper.check(operation)).status,'saved');
 assert.deepEqual(JSON.parse(calls[1].body),JSON.parse(calls[2].body));
 assert.equal(JSON.parse(calls[2].body).foodName,'My sandwich');
 await assert.rejects(()=>helper.save({...operation,nutrients:{protein:-1}}));
 assert.equal(calls.length,3);
});
test('food catalogue fetch only reads the authenticated phone endpoint',async()=>{
 let request;
 const helper=createHelperClient({token:'test',port:52841,request:async r=>{request=r;return{status:200,body:{revision:'v',foods:[custom]}};}});
 assert.equal((await helper.catalog()).revision,'v');assert.equal(request.method,'GET');assert.match(request.url,/\/foods$/);
 assert.equal(request.headers.Authorization,'Bearer test');
});
