import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {pairingToken} from '../lib/pairing.js';
import {createHelperClient} from '../app-side/helper-api.js';
import {nutrition} from '../lib/nutrition-model.js';
import {foodHistory} from '../lib/food-history.js';
import {dayKey,kcal} from '../lib/daily-energy.js';
import {readGoals} from '../app-side/read-goals.js';
const source=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
test('public settings pair, rotate and forget without a rebuild',async()=>{
 const store=new Map(),settingsStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 let ui,service;const calls=[];
 vm.runInNewContext(source('setting/index.js'),{pairingToken,AppSettingsPage:o=>ui=o,View:(_,children)=>children,Text:(_,t)=>t,TextInput:o=>o,Button:o=>o});
 const ctx={pairingToken,createHelperClient,nutrition,foodHistory,dayKey,kcal,readGoals,settings:{settingsStorage},BaseSideService:o=>o,AppSideService:o=>service=o,
 dataSource:{create:()=>({read:async()=>({dailyGoal:{calories:2300,protein:108,carbs:250,fat:70}})})},
 fetch:async req=>{calls.push(req);const url=new URL(req.url);assert.equal(url.host,'127.0.0.1:52841');
 const body={'/status':{nutritionRead:true,nutritionWrite:true,nutritionSugar:true},'/foods':{revision:'abc',foods:[]},'/meal':{status:'saved'},'/check':{status:'saved'},'/nutrition/today':{totalKcal:200,entries:[{time:Date.now(),kcal:200,carbs:21,protein:12,fat:8}]},'/energy/today':{status:'ready',date:dayKey(),burnKcal:500}}[url.pathname];assert.ok(body);return {status:200,body};}};
 vm.runInNewContext(source('app-side/index.js'),ctx);
 const send=(method,params)=>service.onRequest({method,params},(_,r)=>r);
 const controls=()=>ui.build({settingsStorage});
 controls()[2].onChange('bad');assert.equal((await send('bridge.save')).status,'pairing');assert.equal(calls.length,0);
 controls()[2].onChange(' '+ 'a'.repeat(64)+' ');assert.equal((await send('food.catalog')).revision,'abc');assert.equal(calls.at(-1).headers.Authorization,'Bearer '+'a'.repeat(64));
 controls()[2].onChange('b'.repeat(64));const summary=await send('food.summary');assert.equal(summary.macros.protein,12);assert.equal(summary.macroGoals.protein,108);assert.equal(calls.at(-1).headers.Authorization,'Bearer '+'b'.repeat(64));
 assert.equal((await send('food.today')).food.entries.length,1);
 const op={id:'12345678-1234-4234-8234-123456789012',foodName:'Test',kcal:200,mealType:7,nutrients:{protein:12,carbohydrates:21,fatTotal:8,sugar:2,fiber:1}};
 for(const method of ['bridge.save','bridge.check'])assert.equal((await send(method,op)).status,'saved');
 assert.deepEqual(calls.filter(c=>c.method==='POST').map(c=>new URL(c.url).pathname),['/meal','/check']);
 assert.equal(calls.at(-1).body,calls.at(-2).body);
 controls().at(-1).onClick();assert.equal((await send('food.catalog')).status,'pairing');
});
