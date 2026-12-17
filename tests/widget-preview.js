import fs from 'node:fs';
import vm from 'node:vm';
import {dayKey,calorieCard} from '../lib/daily-energy.js';
export function widgetPreview(data){
 let card,widgets=[],opens=[];
 const code=fs.readFileSync(new URL('../secondary-widget/index.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
 vm.runInNewContext(code,{SecondaryWidget:o=>card=o,widget:{TEXT:'text',IMG:'image',FILL_RECT:'rect',BUTTON:'button'},align:{CENTER_H:1,CENTER_V:1,LEFT:0},LocalStorage:class{getItem(){return data}},Calorie:class{getCurrent(){return 326}},dayKey,calorieCard,createWidget:(type,o)=>{const item={type,...o};widgets.push(item);return item},deleteWidget:w=>widgets.splice(widgets.indexOf(w),1),push:o=>opens.push(o)});
 card.build();return {card,widgets,opens};
}
