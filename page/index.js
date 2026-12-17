import {deleteWidget, widget, align} from '@zos/ui';
import {createWidget} from '../lib/display';
import {LocalStorage} from '@zos/storage';
import {onGesture, offGesture, GESTURE_RIGHT} from '@zos/interaction';
import {BasePage} from '../lib/zml-page';
import {newMealId} from '../lib/meal-format';
import {FOODS} from '../lib/food-catalog';
import {applyCatalog, validateCatalog, cleanDraft} from '../lib/catalog-sync';
import {normalizeSelection, summarize} from '../lib/basket';
import {dayKey, todayEnergy, calorieCard} from '../lib/daily-energy';
import {push} from '@zos/router';
import {Calorie} from '@zos/sensor';

const storage=new LocalStorage();
const BG=0x000000,CARD=0x1c1d21,GREEN=0x12cdbb,MUTED=0xa5a8ae;
const DRAFT=()=>({food1:null,food2:null,food3:null,sweet:null,drink:null});
const FIELDS={
 meal:[{key:'food1',title:'Food 1',category:'meal'},{key:'food2',title:'Food 2',category:'meal'},{key:'sweet',title:'Snack',category:'sweet'}],
 sweet:[{key:'sweet',title:'Snack',category:'sweet'},{key:'drink',title:'Drink',category:'drink'}],
 drink:[{key:'drink',title:'Drink',category:'drink'}]
};
const TITLES={meal:'LOG MEAL',sweet:'LOG SNACK',drink:'LOG DRINK'};
const foodFor=id=>FOODS.find(food=>food.id===id)||null;
const calories=basket=>(basket.estimated?'~':'')+basket.kcal+' kcal';
const fresh=(kind,lastSaved)=>({version:5,view:kind||'home',kind:kind||'meal',draft:DRAFT(),lastSaved:lastSaved||null,transport:'healthConnect'});

Page(BasePage({
 onInit(params){
  try{const options=typeof params==='string'?JSON.parse(params):params;this.homeLaunch=!!(options&&options.openHome);}
  catch(_){this.homeLaunch=false;}
 },
 landHome(){
  if(this.entry.view!=='home'&&!this.entry.pending)this.entry.resumeDraft=true;
  this.entry.view='home';this.homeLaunch=false;this.persist();
 },
 build(){
  this.alive=true;this.busy=false;this.widgets=[];
  try{const cached=storage.getItem('foodCatalog');if(cached)this.catalogRevision=applyCatalog(cached).revision;}catch(_){/* Keep bundled foods if cache is invalid. */}
  this.dailyEnergy=storage.getItem('dailyEnergy');
  const old=storage.getItem('entry');
  this.entry=old&&old.version===5?old:fresh();
  if(this.entry.view==='history')this.entry.view='home';
  if(!this.entry.pending)this.entry.draft=cleanDraft(this.entry.draft);
  if(old&&old.version!==5&&old.pending){
   let selection;try{selection=normalizeSelection(old.selection);}catch(_){selection={meals:[],sweet:null,drink:null};}
   const kind=selection.meals.length?'meal':selection.sweet?'sweet':'drink';
   this.entry=fresh(kind);this.entry.pending=true;this.entry.transport=old.transport;
   this.entry.operation=old.operation||{id:old.id,kcal:old.kcal,mealType:old.mealType,foodKey:old.foodKey||null};
   this.entry.draft={food1:selection.meals[0]||null,food2:selection.meals[1]||null,food3:selection.meals[2]||null,sweet:selection.sweet,drink:selection.drink};
   this.entry.message='Previous entry / check save';
  }
  if(this.homeLaunch)this.landHome();
  this.handleUi(()=>this.paint());
  this.bindGestures();
  this.refreshEnergy();
  this.refreshCatalog();
  this.energyTimer=setInterval(()=>{if(this.entry.view==='home'){this.refreshEnergy();this.refreshCatalog();}},60000);
 },
 own(item){this.widgets.push(item);return item;},
 bindGestures(){
  if(this.gestureRegistered)return;
  onGesture({callback:event=>{
   if(!this.alive||event!==GESTURE_RIGHT||this.entry.view==='home')return false;
   this.handleUi(()=>this.goBack());
   return true;
  }});
  this.gestureRegistered=true;
 },
 onPause(){if(this.gestureRegistered){offGesture();this.gestureRegistered=false;}},
 label(x,y,w,h,value,size=22,color=0xffffff){return this.own(createWidget(widget.TEXT,{x,y,w,h,text:value,text_size:size,color,align_h:align.CENTER_H,align_v:align.CENTER_V}));},
 button(x,y,w,h,value,action,size=22,color=CARD,ink=0xffffff){return this.own(createWidget(widget.BUTTON,{x,y,w,h,text:value,text_size:size,color:ink,radius:18,normal_color:color,press_color:0x456353,click_func:()=>this.handleUi(action)}));},
 persist(){storage.setItem('entry',this.entry);},
 handleUi(action){try{return action();}catch(error){console.log('Food Log UI error: '+String(error.message||error)+' '+String(error.stack||''));this.label(70,74,340,32,'UI: '+String(error.message||error).slice(0,32),16,0xffb4a5);}},
 basket(){
  const d=this.entry.draft,kind=this.entry.kind;
  return {meals:kind==='meal'?[d.food1,d.food2].filter(id=>id!=null):[],sweet:kind==='meal'||kind==='sweet'?d.sweet:null,drink:kind==='sweet'||kind==='drink'?d.drink:null};
 },
 exerciseCalories(){try{return new Calorie().getCurrent();}catch(_){return null;}},
 paint(){
  if(!this.alive)return;
  this.widgets.slice().reverse().forEach(item=>deleteWidget(item));this.widgets=[];
  this.own(createWidget(widget.FILL_RECT,{x:0,y:0,w:480,h:480,color:BG}));
  if(this.entry.view==='home')this.paintHome();
  else if(this.entry.view==='picker')this.paintPicker();
  else this.paintForm();
 },
 paintHome(){
  this.label(90,35,300,48,'FOOD LOG',34);
  const totals=calorieCard(this.dailyEnergy,this.exerciseCalories()),number=value=>value===null?'--':String(value);
  this.own(createWidget(widget.IMG,{x:56,y:102,w:152,h:152,src:'home-rings/'+totals.ringLevel+'.png'}));
  this.label(66,141,132,48,number(totals.intakeKcal),36);
  this.label(63,185,138,28,'/ '+number(totals.goalKcal)+' kcal',20,MUTED);
  const rows=[['food',totals.intakeKcal,'Eaten'],['flame',totals.remainingKcal===null?null:Math.abs(totals.remainingKcal),totals.remainingKcal!==null&&totals.remainingKcal<0?'Over goal':'Remaining'],['exercise',totals.exerciseKcal,'Exercise']];
  rows.forEach(([icon,value,title],i)=>{
   const y=108+i*47;
   this.own(createWidget(widget.IMG,{x:232,y:y+2,w:30,h:30,src:'home-'+icon+'.png'}));
   this.label(269,y,68,35,number(value),25);
   this.own(createWidget(widget.TEXT,{x:340,y,w:104,h:35,text:title,text_size:18,color:MUTED,align_h:align.LEFT,align_v:align.CENTER_V}));
  });
  this.homeButtons=[['meal','Meal','meal'],['sweet','Snacks','snack'],['drink','Drink','drink']].map(([kind,title,icon],i)=>{
   const x=42+i*134;
   const b=this.own(createWidget(widget.BUTTON,{x,y:272,w:128,h:88,text:'',normal_src:'home-category.png',press_src:'home-category-pressed.png',click_func:()=>this.handleUi(()=>this.start(kind))}));
   const picture=this.own(createWidget(widget.IMG,{x:x+48,y:282,w:32,h:32,src:'home-'+icon+'-white.png'}));picture.setEnable(false);
   const caption=this.label(x,318,128,34,title,24);caption.setEnable(false);return b;
  });
  this.syncButton=this.own(createWidget(widget.BUTTON,{x:98,y:374,w:284,h:60,text:'',normal_src:'home-sync-button.png',press_src:'home-sync-pressed.png',click_func:()=>this.handleUi(()=>this.refreshCatalog(true))}));
  const syncIcon=this.own(createWidget(widget.IMG,{x:151,y:389,w:30,h:30,src:'home-sync.png'}));syncIcon.setEnable(false);
  const syncLabel=this.label(187,383,173,42,this.catalogLoading?'Syncing…':this.catalogMessage||'Sync foods',this.catalogMessage?16:25);syncLabel.setEnable(false);
  // Create the full-card hit area last, above every label, icon and ring.
  this.own(createWidget(widget.BUTTON,{x:36,y:96,w:408,h:164,text:'',normal_src:'card-hit.png',press_src:'card-hit.png',click_func:()=>this.handleUi(()=>this.openFoodList())}));
 },
 openFoodList(){push({url:'page/food'});},
 async refreshEnergy(){
  if(!this.alive||this.energyLoading)return;
  this.energyLoading=true;
  try{
   const result=await this.request({method:'food.summary'},{timeout:50000});
   if(!this.alive||!result||result.date!==dayKey())return;
   const previousGoal=this.dailyEnergy&&this.dailyEnergy.date===result.date?this.dailyEnergy.goalKcal:null;
   this.dailyEnergy={date:result.date,...todayEnergy(result),macros:result.macros||null,macroGoals:result.macroGoals||(this.dailyEnergy&&this.dailyEnergy.date===result.date?this.dailyEnergy.macroGoals:null),goalKcal:result.goalKcal>0?result.goalKcal:previousGoal,asOf:Date.now()};
   storage.setItem('dailyEnergy',this.dailyEnergy);
   // Use the same Health Connect intake as the daily list; do not add saves locally.
   if(this.entry.view==='home')this.handleUi(()=>this.paint());
  }catch(_){ /* Keep today's last known values; otherwise show --. */ }
  finally{this.energyLoading=false;}
 },
 async refreshCatalog(manual=false){
  if(!this.alive||this.catalogLoading||this.entry.view!=='home'||this.entry.pending)return;
  this.catalogLoading=true;this.catalogMessage='';if(manual)this.paint();
  try{
   const response=await this.request({method:'food.catalog'},{timeout:50000});
   if(response&&(response.status==='pairing'||response.status==='rejected')){
    this.catalogMessage='Pair in Zepp settings';this.catalogLoading=false;if(this.alive&&this.entry.view==='home')this.paint();return;
   }
   const data=validateCatalog(response);
   // Never change a portion beneath a picker or a meal being saved.
   if(this.alive&&this.entry.view==='home'&&!this.entry.pending){
    if(data.revision!==this.catalogRevision){
     storage.setItem('foodCatalog',data);applyCatalog(data);this.catalogRevision=data.revision;
     this.entry.draft=cleanDraft(this.entry.draft);this.persist();
    }
    this.catalogMessage=manual?'Foods up to date':'';
   }
  }catch(_){if(manual)this.catalogMessage='Offline · tap to retry';}
  this.catalogLoading=false;if(this.alive&&this.entry.view==='home')this.handleUi(()=>this.paint());
 },
 onResume(){if(this.alive){this.bindGestures();if(this.homeLaunch&&!this.busy)this.landHome();if(this.entry.view==='home'){this.paint();this.refreshCatalog();}this.refreshEnergy();}},
 start(kind){
  if(this.busy)return;
  if(this.entry.pending){this.entry.view=this.entry.kind;this.paint();return;}
  if(this.entry.resumeDraft&&this.entry.kind===kind){this.entry.resumeDraft=false;this.entry.view=kind;this.persist();this.paint();return;}
  this.entry=fresh(kind,this.entry.lastSaved);this.persist();this.paint();
 },
 paintForm(){
  const kind=this.entry.kind,fields=FIELDS[kind];
  this.label(85,34,310,42,TITLES[kind],29,GREEN);
  this.label(55,78,370,28,this.entry.message||(kind==='meal'?'Choose foods and an optional snack':'Choose your items'),17,MUTED);
  this.fieldButtons=fields.map((field,index)=>{
   const food=foodFor(this.entry.draft[field.key]);
   const y=fields.length===3?110+index*80:fields.length===2?151+index*94:200;
   return this.button(62,y,356,64,field.title+': '+(food?food.name+' '+(food.estimated?'~':'')+food.kcal:'None'),()=>this.openPicker(field),19);
  });
  const basket=this.entry.pending&&this.entry.operation?{kcal:this.entry.operation.kcal,estimated:false}:summarize(this.basket());
  this.total=this.label(70,345,340,35,this.entry.pending&&this.entry.operation?this.entry.operation.kcal+' kcal':calories(basket),29,GREEN);
  this.saveButton=this.button(108,386,264,54,this.busy?'Saving...':this.entry.pending?'Check save':'Save '+(kind==='sweet'?'snack':kind),()=>this.save(),24,GREEN,BG);
  this.backButton=this.button(160,444,160,26,'Back',()=>this.goBack(),17,BG,MUTED);
 },
 openPicker(field){
  if(this.busy||this.entry.pending)return;
  this.pickerField=field;this.entry.view='picker';this.paint();
 },
 paintPicker(){
  const field=this.pickerField;
  this.label(70,31,340,40,field.title.toUpperCase(),28,GREEN);
  this.label(55,76,370,26,'Tap to choose / swipe to scroll',17,MUTED);
  const values=[null,...FOODS.filter(food=>food.category===field.category)];
  this.list=this.own(createWidget(widget.SCROLL_LIST,{
   x:65,y:111,w:350,h:301,item_space:6,item_config_count:1,
   item_config:[{type_id:1,item_height:74,item_bg_color:CARD,item_bg_radius:15,text_view:[
    {x:14,y:5,w:322,h:29,key:'name',text_size:23,color:0xffffff,action:true},
    {x:14,y:35,w:242,h:29,key:'portion',text_size:16,color:MUTED,action:true},
    {x:257,y:35,w:80,h:29,key:'energy',text_size:19,color:GREEN,action:true}
   ],text_view_count:3}],
   data_array:values.map(food=>food?{name:food.name,portion:food.portion,energy:(food.estimated?'~':'')+food.kcal}:{name:'None',portion:'Leave this part empty',energy:'0'}),
   data_count:values.length,data_type_config:[{start:0,end:values.length-1,type_id:1}],data_type_config_count:1,
   item_click_func:(_,index)=>this.handleUi(()=>{
    if(!Number.isInteger(index)||index<0||index>=values.length)return;
    this.entry.draft[field.key]=values[index]?values[index].id:null;
    this.entry.message='';this.entry.view=this.entry.kind;this.persist();this.paint();
   })
  }));
  this.backButton=this.button(160,425,160,32,'Back',()=>{this.entry.view=this.entry.kind;this.paint();},19,BG,MUTED);
 },
 goBack(){
  if(this.busy)return;
  if(this.entry.view==='picker'){this.entry.view=this.entry.kind;this.persist();}
  else this.landHome();
  this.paint();
 },
 async save(){
  if(this.busy||this.entry.view!==this.entry.kind)return;
  const checking=this.entry.pending;
  if(!checking){
   const selection=this.basket(),basket=summarize(selection);
   if(!basket.foods.length){this.entry.message='Choose at least one item';this.paint();return;}
   if(basket.kcal>10000){this.entry.message='Maximum 10,000 kcal per entry';this.paint();return;}
   this.entry.operation={id:newMealId(),kcal:basket.kcal,mealType:7,selection,foodName:basket.foodName,nutrients:{...basket.nutrients}};
   this.entry.transport='healthConnect';
  }
  this.entry.pending=true;this.busy=true;this.entry.message=checking?'Checking saved entry...':'Saving your entry...';this.persist();this.paint();
  try{
   const result=await this.request({method:this.entry.transport==='healthConnect'?(checking?'bridge.check':'bridge.save'):'food.check',params:this.entry.operation},{timeout:120000});
   if(result.status==='pairing'||result.message==='Phone helper pairing mismatch.'){this.entry.pending=checking;this.entry.message='Pair in Zepp settings';}
   else if(result.status==='saved'){
    this.entry.lastSaved={kcal:this.entry.operation.kcal,time:Date.now()};this.entry.pending=false;this.entry.view='home';this.entry.message='';
   }else{
    this.entry.pending=!['rejected','missing'].includes(result.status);
    this.entry.message=result.status==='missing'?'Not sent / save again':result.status==='rejected'?'Open the phone helper':'Not confirmed / check save';
   }
  }catch(_){this.entry.message='No reply / check save';}
  finally{this.busy=false;this.persist();this.paint();if(!this.entry.pending&&this.entry.view==='home')this.refreshEnergy();}
 },
 onDestroy(){this.onPause();this.alive=false;clearInterval(this.energyTimer);}
}));
