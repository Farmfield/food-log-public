import {createWidget,deleteWidget,widget,align,getAppWidgetSize,setAppWidgetSize} from '@zos/ui';
import {px} from '../lib/display';
import {LocalStorage} from '@zos/storage';
import {Calorie} from '@zos/sensor';
import {push} from '@zos/router';
import {dayKey,calorieCard} from '../lib/daily-energy';

const storage=new LocalStorage();
const WHITE=0xf4f5f7,MUTED=0xa5a8ae,CARD=0x1c1d21;
const value=n=>Number.isFinite(n)?String(Math.round(n)):'--';
AppWidget({
 build(){this.items=[];this.paint();},
 onResume(){if(this.items)this.paint();},
 paint(){
  this.items.slice().reverse().forEach(item=>deleteWidget(item));this.items=[];
  const screen=px(480),height=px(240);
  setAppWidgetSize({h:height});
  const size=getAppWidgetSize(),inset=Math.max(0,Number(size.margin)||0);
  const width=Math.min(Number(size.w)||screen,screen-2*inset);
  const x=Math.round((screen-width)/2),unit=Math.min(width/392,height/240);
  const s=n=>Math.round(n*unit);
  const contentX=x+Math.round((width-s(392))/2);
  const add=(type,o)=>{const item=createWidget(type,o);this.items.push(item);return item;};
  const text=(left,top,w,h,label,fontSize,color=WHITE,bold=false)=>add(widget.TEXT,{
   x:contentX+s(left),y:s(top),w:s(w),h:s(h),text:label,text_size:s(fontSize),color,
   align_h:align.CENTER_H,align_v:align.CENTER_V,...(bold?{font:'fonts/card-bold.ttf'}:{})});
  const today=dayKey(),cached=storage.getItem('dailyEnergy');
  const data=cached&&cached.date===today?cached:null;
  let exercise=null;try{exercise=new Calorie().getCurrent();}catch(_){}
  const totals=calorieCard(data,exercise,today),macros=data&&data.macros||{};
  add(widget.FILL_RECT,{x,y:0,w:width,h:height,radius:size.radius||px(24),color:CARD});
  text(70,7,252,31,'FOOD LOG',24,WHITE,true);
  add(widget.IMG,{x:contentX+s(15),y:s(44),w:s(118),h:s(118),src:'home-rings/'+totals.ringLevel+'.png',auto_scale:true});
  text(24,73,100,35,value(totals.intakeKcal),28,WHITE,true);
  text(23,110,102,24,'/ '+value(totals.goalKcal),16,MUTED);
  [['Eaten',totals.intakeKcal],
   [totals.remainingKcal<0?'Over goal':'Remaining',totals.remainingKcal===null?null:Math.abs(totals.remainingKcal)],
   ['Exercise',totals.exerciseKcal]].forEach(([label,n],i)=>{
    text(147,44+i*38,108,32,value(n),24,WHITE,true);
    text(255,44+i*38,122,32,label,18,MUTED);
   });
  [['Carbs','carbs',0x00b8ed],['Protein','protein',0xb58aff],['Fat','fat',0xffad43]].forEach(([label,key,color],i)=>{
   text(7+i*126,167,126,25,label+' '+value(macros[key])+'g',17,color);
  });
  text(30,199,332,29,data?'Cached today · tap to log':'Open to sync · tap to log',18,MUTED);
  // The final transparent button keeps every part of the card tappable.
  add(widget.BUTTON,{x,y:0,w:width,h:height,text:'',normal_src:'card-hit.png',press_src:'card-hit.png',
   click_func:()=>push({url:'page/index',params:{openHome:true}})});
 }
});
