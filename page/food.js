import {Calorie} from '@zos/sensor';
import {amount} from '../lib/nutrition-model';
import {BasePage} from '../lib/zml-page';
import {back} from '@zos/router';
import {onGesture,offGesture,GESTURE_RIGHT} from '@zos/interaction';
import {nativeUI,container,remove} from '../lib/food-ui';
import {foodHeader,foodList} from '../lib/food-layout';
import {LocalStorage} from '@zos/storage';
import {dayKey} from '../lib/daily-energy';
import {goals,currentNutrition} from '../lib/nutrition-model';
const storage=new LocalStorage();
Page(BasePage({
 build(){this.alive=true;this.active=true;this.batch=0;this.bind();this.reload();},
 async reload(){
  const date=dayKey(), cached=storage.getItem('foodGoals');
  const s=this.snapshot={log:currentNutrition(storage.getItem('todayFood')),goals:goals(cached&&cached.date===date?cached.values:null),loading:true,foodExercise:null};
  try{s.foodExercise=amount(new Calorie().getCurrent());}catch(_){}
  this.paint();
  try{
   const result=await this.request({method:'food.today'},{timeout:50000});
   if(!this.alive||this.snapshot!==s)return;
   const report=result.goalReport;
   if(report&&report.date===dayKey()&&report.status==='ready'){s.goals=goals(report.values);storage.setItem('foodGoals',report);}
   const log=currentNutrition(result.food);
   if(log){s.log=log;storage.setItem('todayFood',log);storage.setItem('dailyEnergy',{date,asOf:log.asOf,intakeKcal:log.totalKcal,goalKcal:s.goals.kcal,macros:log.totals,macroGoals:s.goals});}else s.error=true;
  }catch(_){s.error=true;}
  if(!this.alive||this.snapshot!==s)return;
  if(date!==dayKey()){if(this.active)this.reload();return;}
  s.loading=false;if(this.active)this.paint();
 },
 bind(){if(this.bound)return;onGesture({callback:e=>{if(e!==GESTURE_RIGHT)return false;this.goBack();return true;}});this.bound=true;},
 paint(){if(!this.alive)return;if(!this.view){this.view=container(90,390);this.ui=nativeUI(this.view);this.header=container(0,90);this.headerUI=nativeUI(this.header);}const s=this.snapshot;if(!s.log||this.batch*5>=s.log.entries.length)this.batch=0;
  this.ui.begin();foodList(this.ui,{log:s.log,loading:s.loading,status:s.loading?'Refreshing…':s.error?'Offline · cached':'Updated just now',goals:s.goals,activeBurn:s.foodExercise,batch:this.batch},{next:()=>this.changeBatch(1),previous:()=>this.changeBatch(-1)});this.ui.end();
  this.headerUI.goals=s.goals;this.headerUI.back=()=>this.goBack();this.headerUI.begin();this.headerUI.rect(0,0,480,90,0);foodHeader(this.headerUI,s.log);this.headerUI.end();
 },
 goBack(){back();},
 changeBatch(delta){this.batch=Math.max(0,this.batch+delta);remove(this.view);remove(this.header);this.view=null;this.header=null;this.paint();},
 onPause(){this.active=false;this.wasPaused=true;if(this.bound){offGesture();this.bound=false;}},
 onResume(){if(this.alive){this.active=true;this.bind();if(this.wasPaused){this.wasPaused=false;this.reload();}}},
 onDestroy(){this.alive=false;if(this.bound)offGesture();remove(this.view);remove(this.header);this.view=null;this.header=null;this.ui=null;this.headerUI=null;}
}));
