import test from 'node:test';
import assert from 'node:assert/strict';
import {createHelperClient} from '../app-side/helper-api.js';

const params = {id: '12345678-1234-4234-8234-123456789012', kcal: 95, mealType: 3, foodKey: 'apple'};
test('food history only reads the paired phone endpoint and never writes meals',async()=>{
 const requests=[];
 const helper=createHelperClient({token:'test',port:52841,request:async r=>{requests.push(r);return{status:200,body:{totalKcal:531,entries:[]}};}});
 assert.equal((await helper.foodToday()).totalKcal,531);
 assert.equal(requests.length,1);assert.equal(requests[0].method,'GET');assert.equal(requests[0].url,'http://127.0.0.1:52841/nutrition/today');
 assert.equal(requests[0].body,undefined);assert.equal(requests[0].headers.Authorization,'Bearer test');
});
test('daily total burn uses only the authenticated read endpoint',async()=>{
 const requests=[];
 const helper=createHelperClient({token:'test',port:52841,request:async r=>{requests.push(r);return{status:200,body:{status:'ready',burnKcal:2150}};}});
 assert.equal((await helper.energyToday()).burnKcal,2150);
 assert.equal(requests.length,1);assert.equal(requests[0].method,'GET');assert.equal(requests[0].url,'http://127.0.0.1:52841/energy/today');
 assert.equal(requests[0].body,undefined);assert.equal(requests[0].headers.Authorization,'Bearer test');
});
test('paired helper receives a complete meal only over phone loopback', async () => {
  const requests = [];
  const helper = createHelperClient({token: 'test-pairing', port: 52841, request: async request => {
    requests.push(request);
    return {status: 200, body: request.url.endsWith('/status') ? {nutritionRead: true, nutritionWrite: true} : {status: 'saved'}};
  }});
  assert.equal((await helper.save(params)).status, 'saved');
  assert.equal(requests.length, 2);
  assert.ok(requests.every(request => request.url.startsWith('http://127.0.0.1:52841/')));
  assert.equal(requests[1].headers.Authorization, 'Bearer test-pairing');
  const meal = JSON.parse(requests[1].body);
  assert.equal(meal.foodName, 'Apple'); assert.equal(meal.kcal, 95);
  assert.equal(meal.carbohydrates, 25.1); assert.equal(meal.protein, 0.5);
});
test('missing permissions prevent a meal submission', async () => {
  const requests = [];
  const helper = createHelperClient({token: 'test', port: 52841, request: async request => {
    requests.push(request); return {status: 200, body: {nutritionRead: true, nutritionWrite: false}};
  }});
  assert.equal((await helper.save(params)).status, 'rejected');
  assert.equal(requests.length, 1); assert.ok(requests[0].url.endsWith('/status'));
});
test('checking uses the read-only check endpoint and never submits to meal', async () => {
  const requests = [];
  const helper = createHelperClient({token: 'test', port: 52841, request: async request => {
    requests.push(request); return {status: 200, body: JSON.stringify({status: 'pending'})};
  }});
  assert.equal((await helper.check(params)).status, 'pending');
  assert.equal(requests.length, 1); assert.ok(requests[0].url.endsWith('/check'));
});
test('lost helper responses remain pending, and wrong pairing prevents a write', async () => {
  const offline = createHelperClient({token: 'test', port: 52841, request: async () => {throw Error('offline');}});
  assert.equal((await offline.save(params)).status, 'pending');
  const denied = createHelperClient({token: 'test', port: 52841, request: async () => ({status: 401, body: {}})});
  assert.equal((await denied.save(params)).status, 'rejected');
});
