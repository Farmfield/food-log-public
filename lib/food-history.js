import {dayKey,kcal} from './daily-energy.js';

// Phone-local times travel with the rows so the list uses the same day as its total.
export function foodHistory(raw,date=dayKey(),asOf=Date.now()) {
 if(!raw||raw.error||raw.status==='rejected'||raw.date&&raw.date!==date||
    !Array.isArray(raw.entries)||kcal(raw.totalKcal)===null)throw new Error('Food history unavailable');
 const entries=raw.entries.map(entry=>{
  if(!entry||typeof entry.time!=='number'||!Number.isFinite(entry.time)||dayKey(entry.time)!==date)throw new Error('Food history date mismatch');
  const time=new Date(entry.time);
  return {name:typeof entry.name==='string'&&entry.name.trim()?entry.name.trim():'Food entry',
   kcal:kcal(entry.kcal),time:entry.time,timeLabel:String(time.getHours()).padStart(2,'0')+':'+String(time.getMinutes()).padStart(2,'0')};
 }).sort((a,b)=>b.time-a.time);
 return {status:'ready',date,totalKcal:kcal(raw.totalKcal),entries,asOf:typeof raw.asOf==='number'?raw.asOf:asOf};
}

export function foodNameLines(name,max=29) {
 const words=String(name).replace(/\s+/g,' ').trim().split(' '),lines=[''];
 for(const word of words){
  const i=lines.length-1;
  if(lines[i]&&(lines[i]+' '+word).length>max){if(lines.length===2){lines[1]=lines[1].slice(0,max-1)+'…';break;}lines.push(word);}
  else lines[i]+=(lines[i]?' ':'')+word;
 }
 return lines.map(line=>line.length>max?line.slice(0,max-1)+'…':line);
}
