import {dayKey} from './daily-energy.js';
export const DEFAULT_GOALS={kcal:null,protein:null,carbs:null,fat:null};
export function goals(raw){const result={};for(const key of Object.keys(DEFAULT_GOALS)){const v=raw&&raw[key];result[key]=typeof v==='number'&&Number.isFinite(v)&&v>0?Math.round(v):null;}return result;}
export function zeppGoals(raw,date=dayKey(),now=Date.now()){
 const parsed=typeof raw==='string'?JSON.parse(raw):raw;
 const info=parsed&&parsed.data?parsed.data:parsed;
 if(!info||info.code===0||!info.dailyGoal)throw Error('Zepp nutrition goals unavailable');
 const values=goals({kcal:info.dailyGoal.calories,protein:info.dailyGoal.protein,carbs:info.dailyGoal.carbs,fat:info.dailyGoal.fat});
 if(values.kcal===null)throw Error('Zepp calorie goal unavailable');
 return {status:'ready',date,asOf:now,values,includesExercise:info.isIncludeExerciseCalories===true};
}
export const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
export const number=v=>amount(v)===null?'--':String(Math.round(v*10)/10);
export const percent=(v,target)=>amount(v)===null||!(target>0)?null:Math.round(v/target*100);
export function nutrition(raw,date=dayKey(),now=Date.now()){
 if(!raw||raw.error||raw.status==='rejected'||raw.date&&raw.date!==date||!Array.isArray(raw.entries)||amount(raw.totalKcal)===null)throw Error('Nutrition unavailable');
 const entries=raw.entries.map(e=>{
  if(!e||!Number.isFinite(e.time)||dayKey(e.time)!==date)throw Error('Nutrition day mismatch');
  const d=new Date(e.time);
  return {name:typeof e.name==='string'&&e.name.trim()?e.name.trim():'Food entry',time:e.time,timeLabel:String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'),kcal:amount(e.kcal),protein:amount(e.protein),carbs:amount(e.carbs),fat:amount(e.fat)};
 }).sort((a,b)=>a.time-b.time);
 const totals={},coverage={};for(const key of ['protein','carbs','fat']){coverage[key]=entries.filter(e=>e[key]!==null).length;totals[key]=coverage[key]===entries.length?entries.reduce((s,e)=>s+e[key],0):null;}
 coverage.kcal=entries.filter(e=>e.kcal!==null).length;
 return {status:'ready',date,asOf:now,totalKcal:coverage.kcal===entries.length?raw.totalKcal:null,entries,totals,coverage};
}
export function currentNutrition(raw,date=dayKey()){return raw&&raw.status==='ready'&&raw.date===date?raw:null;}
export function nameLines(name,max=26){const words=String(name).replace(/\s+/g,' ').trim().split(' '),lines=[''];for(let word of words){let i=lines.length-1;if(lines[i]&&(lines[i]+' '+word).length>max){if(lines.length===2){lines[1]=lines[1].slice(0,max-1)+'…';break;}lines.push(word);}else lines[i]+=(lines[i]?' ':'')+word;}return lines.map(x=>x.length>max?x.slice(0,max-1)+'…':x);}
