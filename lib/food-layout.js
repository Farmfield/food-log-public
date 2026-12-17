import {number,percent,nameLines} from './nutrition-model.js';
export const C={white:0xf4f6fa,muted:0x9ca7b7,card:0x151b23,heart:0xff657b,stress:0xcfadff,steps:0x7cdda6,food:0xffbd71,protein:0xa570f6,carbs:0x00b8ed,fat:0xffad43};
const text=(u,x,y,w,h,t,size=22,color=C.white,align='left')=>u.text(x,y,w,h,String(t),size,color,align);
function card(u,y,h){u.rect(36,y,408,h,C.card,22);}
function bar(u,x,y,w,value,target,color){const p=percent(value,target);u.rect(x,y,w,8,0x2b3340,4);if(p!==null&&p>0)u.rect(x,y,Math.max(1,Math.min(w,w*value/target)),8,color,4);}
function macroRings(u,y,values,goals){
 [['Carbs','carbs'],['Protein','protein'],['Fats','fat']].forEach(([label,key],i)=>{
  const x=60+i*124,value=values?values[key]:null,target=goals[key],p=percent(value,target),caption=p===null?'--':p+'%';
  text(u,x,y,112,24,label,20,C[key],'center');u.ring(x+14,y+26,84,value,target,C[key]);
  text(u,x+19,y+52,74,32,caption,caption.length>4?20:25,C.white,'center');
  text(u,x,y+112,112,24,number(value)+' / '+number(target)+' g',17,C.muted,'center');
 });
}
export function foodHeader(u,log){text(u,170,15,250,37,'TODAY’S FOOD',24);u.backButton(125,17,u.back);text(u,95,57,310,30,log?'Today · '+log.entries.length+(log.entries.length===1?' meal':' meals'):'Today’s food',20,C.muted,'center');}
function foodTotals(u,m){
 const intake=m.log?m.log.totalKcal:null,goal=m.goals.kcal,p=percent(intake,goal);
 const remaining=typeof intake==='number'&&typeof goal==='number'&&goal>0?Math.round(goal-intake):null;
 card(u,8,332);u.icon(56,14,152,152,'home-rings/'+(p===null?0:Math.min(100,p))+'.png');
 text(u,66,53,132,48,number(intake),36,C.white,'center');text(u,63,97,138,28,'/ '+number(goal)+' kcal',20,C.muted,'center');
 [['food',intake,'Eaten'],['flame',remaining===null?null:Math.abs(remaining),remaining!==null&&remaining<0?'Over goal':'Remaining'],['exercise',m.activeBurn,'Exercise']].forEach(([icon,value,label],i)=>{
  const y=20+i*47;u.icon(232,y+2,30,30,'home-'+icon+'.png');text(u,269,y,68,35,number(value),25,C.white,'center');text(u,340,y,104,35,label,18,C.muted);
 });
 u.rect(60,179,360,1,0x2b3340);macroRings(u,190,m.log?m.log.totals:null,m.goals);
}
export function foodList(u,m,actions){
 foodTotals(u,m);
 if(!m.log){text(u,80,386,320,130,m.loading?'Reading today’s food…':'Could not read today’s food.\nKeep Zepp and Health Bridge\nrunning on your phone.',22,C.muted,'center');return;}
 const list=m.log.entries,start=m.batch*5,visible=list.slice(start,start+5);
 let cursor=352;
 if(!list.length){text(u,80,380,320,74,'Nothing logged today',25,C.muted,'center');cursor=466;}
 visible.forEach((entry,i)=>{
  const y=cursor,names=nameLines(entry.name,25),nameHeight=names.length*30,height=264+nameHeight;card(u,y,height);
  names.forEach((name,j)=>text(u,64,y+10+j*30,350,30,name,25));
  text(u,64,y+12+nameHeight,230,24,entry.timeLabel,18,C.muted);text(u,320,y+12+nameHeight,90,24,(start+i+1)+' / '+list.length,18,C.muted,'right');
  text(u,64,y+38+nameHeight,250,38,number(entry.kcal)+' kcal',31,C.food);
  text(u,310,y+38+nameHeight,100,38,percent(entry.kcal,m.goals.kcal)===null?'--':percent(entry.kcal,m.goals.kcal)+'%',27,C.food,'right');bar(u,64,y+82+nameHeight,346,entry.kcal,m.goals.kcal,C.food);
  macroRings(u,y+98+nameHeight,entry,m.goals);text(u,80,y+236+nameHeight,320,22,'% of daily goals',16,C.muted,'center');
  cursor+=height+12;
 });
 const end=cursor+7;text(u,80,end,320,50,m.status,18,C.muted,'center');
 if(start>0)u.button(90,end+65,300,48,'Previous entries',actions.previous);
 if(start+5<list.length)u.button(90,end+125,300,48,'More entries',actions.next);
 u.rect(200,end+270,80,1,0);
}
