import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {scaleOptions} from '../lib/screen-layout.js';
import {newMealId} from '../lib/meal-format.js';
import {FOODS} from '../lib/food-catalog.js';
import {applyCatalog,validateCatalog,cleanDraft} from '../lib/catalog-sync.js';
import {normalizeSelection,summarize} from '../lib/basket.js';
import {dayKey,todayEnergy,calorieCard} from '../lib/daily-energy.js';

function setup(previous,params,width=480){
 const source=fs.readFileSync(new URL('../page/index.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
 const storage=new Map(previous?[['entry',previous]]:[]);let page,gesture;const widgets=[],launches=[];
 vm.runInNewContext(source,{
  Page:o=>{page=o;const framework={};Object.defineProperty(page,'state',{get:()=>framework,set:()=>{}});},BasePage:o=>o,
  newMealId,FOODS,applyCatalog,validateCatalog,cleanDraft,normalizeSelection,summarize,dayKey,todayEnergy,calorieCard,Calorie:class{getCurrent(){return 420;}},setInterval:()=>0,clearInterval:()=>{},
  push:options=>launches.push(options),
  onGesture:({callback})=>{assert.equal(gesture,undefined,'must unregister before registering again');gesture=callback;},offGesture:()=>{gesture=undefined;},GESTURE_RIGHT:1,
  widget:{TEXT:'text',BUTTON:'button',CANVAS:'canvas',IMG:'image',FILL_RECT:'background',SCROLL_LIST:'list'},align:{CENTER_H:1,CENTER_V:1},
  LocalStorage:class{getItem(k){return storage.get(k);}setItem(k,v){storage.set(k,JSON.parse(JSON.stringify(v)));}},
  createWidget(type,options){options=scaleOptions(options,n=>Math.ceil(n*width/480));const item={type,options:{...options},setEnable(value){this.enabled=value;},setPaint(){},drawLine(){},drawPoly(){}};widgets.push(item);return item;},deleteWidget:item=>item.deleted=true
 });if(params)page.onInit(params);page.build();
 return{page,storage,widgets,launches,swipe:event=>gesture?gesture(event):false,pick(index,id){
  page.fieldButtons[index].options.click_func();assert.equal(page.entry.view,'picker');
  const foodCategory=page.pickerField.category;
  const row=id?1+FOODS.filter(f=>f.category===foodCategory).findIndex(f=>f.id===id):0;
  page.list.options.item_click_func(page.list,row);assert.equal(page.entry.view,page.entry.kind);
 }};
}

test('meal combines two food selectors and a snack in one save',async()=>{
 const{page,pick}=setup();page.homeButtons[0].options.click_func();
 assert.equal(page.fieldButtons.length,3);assert.match(page.fieldButtons[2].options.text,/^Snack: None$/);
 pick(0,'whey80-chocolate');pick(1,'apple');pick(2,'barebells');
 assert.equal(page.total.options.text,'~432 kcal');
 assert.match(page.fieldButtons[2].options.text,/Barebells/);
 const requests=[];page.request=async r=>{if(r.method.startsWith('bridge.'))requests.push(r);return{status:'saved'};};
 await page.save();assert.equal(page.entry.view,'home');assert.equal(requests.length,1);
 assert.equal(requests[0].method,'bridge.save');assert.equal(requests[0].params.kcal,432);
 assert.equal(requests[0].params.selection.meals.join(','),'whey80-chocolate,apple');
 assert.equal(requests[0].params.selection.sweet,'barebells');
 assert.equal(requests[0].params.nutrients.protein,47.51);
 assert.equal(requests[0].params.nutrients.carbohydrates,44.51);
 await page.save();assert.equal(requests.length,1);
 page.homeButtons[0].options.click_func();for(const b of page.fieldButtons)assert.match(b.options.text,/: None$/);
});

test('daily summary is read-only and a late result does not close a selector',async()=>{
 const{page}=setup();await Promise.resolve();
 page.start('meal');page.fieldButtons[0].options.click_func();
 const list=page.list,requests=[];
 page.request=async request=>{requests.push(request);return{date:dayKey(),intakeKcal:732,burnKcal:2150};};
 await page.refreshEnergy();assert.equal(page.entry.view,'picker');assert.equal(page.list,list);assert.equal(list.deleted,undefined);
 assert.equal(requests.length,1);assert.equal(requests[0].method,'food.summary');
 page.entry.view='home';page.paint();
 const labels=page.widgets.filter(w=>w.type==='text').map(w=>w.options.text);
 assert.ok(labels.includes('732'));assert.ok(labels.includes('420'));assert.ok(!labels.includes('2150'));
 page.onDestroy();await page.refreshEnergy();assert.equal(requests.length,1);
});

test('Calorie card pushes the bundled food page',async()=>{
 const{page,launches}=setup();await Promise.resolve();const calls=[];
 page.request=async r=>{calls.push(r);return{};};
 const tap=page.widgets.at(-1);assert.equal(tap.type,'button');assert.equal(tap.options.x,36);assert.equal(tap.options.y,96);assert.equal(tap.options.normal_src,'card-hit.png');
 tap.options.click_func();await new Promise(setImmediate);
 const config=JSON.parse(fs.readFileSync(new URL('../app.json',import.meta.url),'utf8'));
 assert.equal(launches.length,1);assert.equal(launches[0].url,'page/food');assert.equal(launches[0].appId,undefined);
 for(const target of Object.values(config.targets))assert.ok(target.module.page.pages.includes('page/food'));
 assert.equal(page.entry.view,'home');assert.equal(calls.length,0);assert.equal(page.paintHistory,undefined);assert.equal(page.refreshHistory,undefined);
});

test('an old persisted built-in history view migrates to the main page',()=>{
 const{page}=setup({version:5,view:'history',kind:'meal',draft:{food1:null,food2:null,food3:null,sweet:null,drink:null}});
 assert.equal(page.entry.view,'home');assert.equal(page.homeButtons.length,3);
});
test('approved home has full-card taps, larger buttons and vertically centered food sync',()=>{
 const {page,launches}=setup();
 page.dailyEnergy={date:dayKey(),intakeKcal:504,goalKcal:1942};page.paint();
 assert.ok(page.widgets.some(w=>w.type==='image'&&w.options.src==='home-rings/26.png'));
 assert.ok(page.widgets.some(w=>w.type==='text'&&w.options.text==='1438'));
 assert.ok(!page.widgets.some(w=>w.type==='text'&&(/CALORIES|Intake goal/.test(w.options.text))));
 assert.ok(page.homeButtons.every(w=>w.options.h===88));
 const drink=page.homeButtons[2].options;
 const sync=page.syncButton.options;
 assert.equal(sync.y,374);assert.ok(sync.y>drink.y+drink.h);assert.equal(sync.h,60);
 assert.ok(page.widgets.some(w=>w.options.text==='/ 1942 kcal'));
 for(const icon of ['meal','snack','drink'])assert.ok(page.widgets.some(w=>w.options.src==='home-'+icon+'-white.png'));
 const overlay=page.widgets.at(-1);assert.equal(overlay.options.w,408);assert.equal(overlay.options.h,164);
 for(const [x,y] of [[106,110],[106,144],[240,138],[376,144],[40,200]]){
  const top=page.widgets.filter(w=>x>=w.options.x&&x<w.options.x+w.options.w&&y>=w.options.y&&y<w.options.y+w.options.h).at(-1);
  assert.equal(top,overlay);top.options.click_func();
 }
 assert.equal(launches.length,5);assert.ok(launches.every(o=>o.appId===undefined&&o.url==='page/food'));
});

test('picker has no checkbox/apply step, tap fills only its selector, Back keeps the remaining choices',()=>{
 const{page,pick}=setup();page.start('meal');pick(0,'banana');pick(1,'apple');
 page.fieldButtons[2].options.click_func();const list=page.list;
 assert.equal(list.options.item_focus_change_func,undefined);assert.ok(list.options.data_array.every(r=>!('mark'in r)));
 page.backButton.options.click_func();assert.equal(page.entry.draft.food1,'banana');assert.equal(page.entry.draft.food2,'apple');assert.equal(page.entry.draft.food3,null);
 pick(0,null);assert.equal(page.entry.draft.food1,null);assert.equal(page.total.options.text,'~95 kcal');
 page.goBack();assert.equal(page.entry.view,'home');
});

test('sweet and optional drink save together, then return home',async()=>{
 const{page,pick}=setup();assert.ok(page.widgets.some(w=>w.options.text==='Snacks'));
 page.start('sweet');assert.equal(page.fieldButtons.length,2);
 assert.match(page.saveButton.options.text,/Save snack/);
 pick(0,'jacky');pick(1,'milk330');assert.equal(page.total.options.text,'~292 kcal');
 let sent;page.request=async r=>{if(r.method.startsWith('bridge.'))sent=r;return{status:'saved'};};await page.save();
 assert.equal(page.entry.view,'home');assert.equal(sent.params.selection.sweet,'jacky');assert.equal(sent.params.selection.drink,'milk330');
 assert.equal(sent.params.selection.meals.length,0);
});

test('drink page has one independent selector',()=>{
 const{page,pick}=setup();page.start('drink');assert.equal(page.fieldButtons.length,1);pick(0,'soda330');assert.equal(page.total.options.text,'~139 kcal');
});

test('uncertain save keeps exact operation across restart; only checking is allowed until confirmed',async()=>{
 const{page,pick,storage}=setup();page.start('meal');pick(0,'banana');
 page.request=async()=>{throw Error('lost');};await page.save();const original=page.entry.operation;
 page.openPicker({key:'food2',category:'meal'});assert.equal(page.entry.view,'meal');page.goBack();assert.equal(page.entry.view,'home');
 const reopened=setup(storage.get('entry')).page;let sent;reopened.request=async r=>{if(r.method.startsWith('bridge.'))sent=r;return{status:'saved'};};
 reopened.start('meal');await reopened.save();assert.equal(sent.method,'bridge.check');assert.equal(JSON.stringify(sent.params),JSON.stringify(original));assert.equal(reopened.entry.view,'home');
});

test('old pending two-meal and calorie-only operations remain unchanged after migration',async()=>{
 const selection={meal1:'banana',meal2:'apple',sweet:null,drink:null};
 const operation={id:'12345678-1234-4234-8234-123456789012',kcal:200,mealType:7,selection};
 const{page}=setup({version:2,selection,pending:true,transport:'healthConnect',operation});let sent;
 page.request=async r=>{if(r.method.startsWith('bridge.'))sent=r;return{status:'saved'};};await page.save();assert.equal(sent.method,'bridge.check');assert.deepEqual(sent.params,operation);
 const old=setup({id:operation.id,kcal:95,mealType:3,foodKey:'apple',pending:true,transport:'healthConnect'}).page;
 old.request=async r=>{if(r.method.startsWith('bridge.'))sent=r;return{status:'saved'};};await old.save();assert.equal(sent.params.foodKey,'apple');assert.equal(sent.method,'bridge.check');
});

test('downloaded custom food appears in selectors and Save snapshots its name and unknown nutrients',async()=>{
 const defaults=JSON.parse(JSON.stringify(FOODS));
 try{
  const {page,pick,storage}=setup();
  page.request=async()=>({revision:'custom-v1',foods:[{id:'my-food',category:'meal',name:'My food',portion:'1 serving',logName:'My food',kcal:123,protein:7}]});
  await page.refreshCatalog(true);
  assert.equal(storage.get('foodCatalog').revision,'custom-v1');
  page.start('meal');pick(0,'my-food');assert.equal(page.total.options.text,'123 kcal');
  let operation;
  page.request=async r=>{if(r.method==='bridge.save')operation=r.params;return{status:'saved'};};
  await page.save();assert.equal(operation.foodName,'My food');assert.equal(operation.nutrients.protein,7);
  assert.equal(operation.nutrients.carbohydrates,undefined);
 }finally{applyCatalog({revision:'defaults',foods:defaults});}
});

test('a late catalogue result cannot change an open picker or its selected portions',async()=>{
 const {page,pick}=setup();let finish;
 page.request=()=>new Promise(resolve=>{finish=resolve;});
 const refresh=page.refreshCatalog();
 page.start('meal');pick(0,'banana');page.fieldButtons[1].options.click_func();
 const list=page.list;
 finish({revision:'empty-list',foods:[]});await refresh;
 assert.equal(page.entry.view,'picker');assert.equal(page.list,list);assert.equal(list.deleted,undefined);
 assert.ok(FOODS.some(food=>food.id==='banana'));assert.equal(page.entry.draft.food1,'banana');
});

test('widget launches land home and selecting Meal resumes the unfinished draft',()=>{
 const first=setup();first.page.start('meal');first.pick(0,'banana');first.pick(1,'apple');
 const reopened=setup(first.storage.get('entry'),JSON.stringify({openHome:true}));
 assert.equal(reopened.page.entry.view,'home');assert.ok(reopened.page.widgets.some(w=>w.options.text==='Sync foods'));
 reopened.page.start('meal');assert.equal(reopened.page.entry.draft.food1,'banana');assert.equal(reopened.page.entry.draft.food2,'apple');
 assert.equal(reopened.page.total.options.text,'~200 kcal');
});

test('widget home navigation preserves the exact pending operation and never resubmits it',async()=>{
 const first=setup();first.page.start('meal');first.pick(0,'banana');
 first.page.request=async()=>{throw Error('offline');};await first.page.save();
 const original=JSON.stringify(first.page.entry.operation);
 const reopened=setup(first.storage.get('entry'),{openHome:true});assert.equal(reopened.page.entry.view,'home');assert.equal(reopened.page.entry.pending,true);
 reopened.page.start('meal');let sent;
 reopened.page.request=async r=>{sent=r;return{status:'pending'};};await reopened.page.save();
 assert.equal(sent.method,'bridge.check');assert.equal(JSON.stringify(sent.params),original);
});

test('right swipe returns every entry form home, preserves its draft and exits normally only from home',()=>{
 for(const [kind,id]of [['meal','banana'],['sweet','jacky'],['drink','soda330']]){
  const {page,pick,swipe}=setup();assert.equal(swipe(1),false);
  page.start(kind);pick(0,id);const draft=JSON.stringify(page.entry.draft);
  assert.equal(swipe(2),false);assert.equal(page.entry.view,kind);
  assert.equal(swipe(1),true);assert.equal(page.entry.view,'home');
  page.start(kind);assert.equal(JSON.stringify(page.entry.draft),draft);
 }
});

test('back swipe closes a picker first and gesture handling survives pause and resume',()=>{
 const {page,pick,swipe}=setup();page.start('meal');pick(0,'banana');page.fieldButtons[1].options.click_func();
 assert.equal(swipe(1),true);assert.equal(page.entry.view,'meal');assert.equal(page.entry.draft.food1,'banana');
 assert.equal(swipe(1),true);assert.equal(page.entry.view,'home');
 page.onPause();assert.equal(swipe(1),false);page.onResume();assert.equal(swipe(1),false);
 page.start('meal');assert.equal(swipe(1),true);page.onDestroy();assert.equal(swipe(1),false);
});

test('back swipe consumes the OS exit during a save and preserves a pending operation when returning home',async()=>{
 const {page,pick,swipe}=setup();page.start('meal');pick(0,'banana');page.busy=true;
 assert.equal(swipe(1),true);assert.equal(page.entry.view,'meal');page.busy=false;
 page.request=async()=>({status:'pending'});await page.save();const original=JSON.stringify(page.entry.operation);
 assert.equal(swipe(1),true);assert.equal(page.entry.view,'home');assert.equal(page.entry.pending,true);
 assert.equal(JSON.stringify(page.entry.operation),original);page.start('meal');assert.equal(page.entry.view,'meal');
});


test('home, meal controls and nested picker templates scale to every round resolution',()=>{
 for(const width of [480,466,454,416,360]){
  const {page,widgets}=setup(undefined,undefined,width);
  const live=()=>widgets.filter(w=>!w.deleted);
  const bounds=()=>{for(const {options:o} of live())if(o.w!==undefined){
   assert.ok(o.x>=0&&o.x+o.w<=width+1,'horizontal app bounds at '+width);
   assert.ok(o.y>=0&&o.y+o.h<=width+1,'vertical app bounds at '+width);
  }};
  bounds();page.homeButtons[0].options.click_func();bounds();
  page.fieldButtons[0].options.click_func();bounds();
  assert.equal(page.list.options.item_config[0].item_height,Math.ceil(74*width/480));
  assert.equal(page.list.options.item_config[0].text_view[0].text_size,Math.ceil(23*width/480));
  const first=FOODS.find(f=>f.category==='meal');
  assert.equal(page.list.options.data_array[1].energy,(first.estimated?'~':'')+first.kcal);
 }
});
