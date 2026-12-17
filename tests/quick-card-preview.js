import fs from 'node:fs';
import vm from 'node:vm';
import {dayKey,calorieCard} from '../lib/daily-energy.js';
export function quickCardPreview(data,width=480,cardWidth=Math.round(392*width/480)){
 let card,height;const widgets=[],opens=[];
 const source=fs.readFileSync(new URL('../app-widget/index.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
 vm.runInNewContext(source,{AppWidget:o=>card=o,widget:{TEXT:'text',IMG:'image',FILL_RECT:'rect',BUTTON:'button'},
  align:{CENTER_H:1,CENTER_V:1},px:n=>Math.ceil(n*width/480),
  LocalStorage:class{getItem(){return data}},Calorie:class{getCurrent(){return 326}},dayKey,calorieCard,
  getAppWidgetSize:()=>({w:cardWidth,margin:Math.round((width-cardWidth)/2),radius:Math.round(24*width/480)}),
  setAppWidgetSize:({h})=>height=h,
  createWidget:(type,o)=>{const item={type,...o};widgets.push(item);return item},
  deleteWidget:w=>widgets.splice(widgets.indexOf(w),1),push:o=>opens.push(o)});
 card.build();return {card,widgets,opens,height};
}
