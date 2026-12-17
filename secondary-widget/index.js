import {deleteWidget,widget,align} from '@zos/ui';
import {createWidget} from '../lib/display';
import {LocalStorage} from '@zos/storage';
import {Calorie} from '@zos/sensor';
import {push} from '@zos/router';
import {dayKey,calorieCard} from '../lib/daily-energy';

const storage=new LocalStorage();
const white=0xf4f6fa, muted=0xa5a8ae;
const value=n=>Number.isFinite(n)?String(Math.round(n)):'--';
SecondaryWidget({
 build(){this.items=[];this.paint();},
 onResume(){if(this.items)this.paint();},
 paint(){
  const date=dayKey(), cached=storage.getItem('dailyEnergy');
  const data=cached&&cached.date===date?cached:null;
  let exercise=null;
  try{exercise=new Calorie().getCurrent();}catch(_){}
  const t=calorieCard(data,exercise,date), macros=data&&data.macros||{};
  const goals=data&&data.macroGoals||{};
  const key=JSON.stringify([date,t,macros,goals,data&&data.asOf]);
  if(key===this.last)return;
  this.items.slice().reverse().forEach(w=>deleteWidget(w));this.items=[];
  const add=(type,o)=>this.items.push(createWidget(type,o));
  const rect=(x,y,w,h,color,radius=0)=>add(widget.FILL_RECT,{x,y,w,h,color,radius});
  const image=(x,y,size,src)=>add(widget.IMG,{x,y,w:size,h:size,src});
  const text=(x,y,w,h,label,size,color=white,bold=false,left=false)=>add(widget.TEXT,{x,y,w,h,text:label,text_size:size,color,align_h:left?align.LEFT:align.CENTER_H,align_v:align.CENTER_V,...(bold?{font:'fonts/card-bold.ttf'}:{})});
  rect(0,0,480,480,0);
  text(90,31,300,42,'FOOD LOG',28,white,true);
  image(54,85,152,'home-rings/'+t.ringLevel+'.png');
  text(64,124,132,48,value(t.intakeKcal),36,white,true);
  text(62,168,136,28,'/ '+value(t.goalKcal)+' kcal',19,muted);
  [['food',t.intakeKcal,'Eaten'],['flame',t.remainingKcal===null?null:Math.abs(t.remainingKcal),t.remainingKcal<0?'Over goal':'Remaining'],['exercise',t.exerciseKcal,'Exercise']].forEach(([icon,n,label],i)=>{
    const y=95+i*48;
    image(224,y+2,30,'home-'+icon+'.png');
    text(257,y,70,34,value(n),24,white,true);
    text(332,y,108,34,label,18,muted,false,true);
  });
  rect(66,253,348,1,0x303338);
  [['Carbs','carbs',0x00b8ed],['Protein','protein',0xb58aff],['Fat','fat',0xffad43]].forEach(([label,k,color],i)=>{
    const x=54+i*124;
    text(x,266,124,26,label,19,color);
    const grams=value(macros[k])+'/'+value(goals[k])+'g';
    text(x,292,124,36,grams,grams.length>8?19:23,white,true);
  });
  rect(92,348,296,68,0x1c1d21,24);
  image(148,364,36,'ui-food-36.png');
  text(192,348,144,68,'Log food',28,white,true);
  const time=new Date(data&&data.asOf);
  const stamp=data&&Number.isFinite(data.asOf)?'Synced '+String(time.getHours()).padStart(2,'0')+':'+String(time.getMinutes()).padStart(2,'0'):'Open to sync';
  text(130,422,220,25,stamp,16,muted);
  add(widget.BUTTON,{x:92,y:348,w:296,h:68,radius:24,text:'',normal_src:'card-hit.png',press_src:'card-hit.png',click_func:()=>push({url:'page/index',params:{openHome:true}})});
  this.last=key;
 }
});
