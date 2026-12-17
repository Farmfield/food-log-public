import {widgetPreview} from '../tests/widget-preview.js';
import {dayKey} from '../lib/daily-energy.js';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const sharp=createRequire(import.meta.url)('sharp');
const {widgets}=widgetPreview({date:dayKey(),intakeKcal:1432,goalKcal:2277,asOf:new Date().setHours(14,32),macros:{carbs:142,protein:67,fat:48},macroGoals:{carbs:260,protein:108,fat:75}});
const color=n=>'#'+n.toString(16).padStart(6,'0');
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480"><clipPath id="face"><circle cx="240" cy="240" r="240"/></clipPath><g clip-path="url(#face)">';
for(const o of widgets){
 const {x,y,w,h}=o;
 if(o.type==='rect')svg+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+o.radius+'" fill="'+color(o.color)+'"/>';
 if(o.type==='image')svg+='<image x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" href="data:image/png;base64,'+fs.readFileSync('assets/balance-2/'+o.src).toString('base64')+'"/>';
 if(o.type==='text')svg+='<text x="'+(o.align_h?x+w/2:x)+'" y="'+(y+h/2)+'" font-family="Arial" font-weight="'+(o.font?700:400)+'" font-size="'+o.text_size+'" fill="'+color(o.color)+'" text-anchor="'+(o.align_h?'middle':'start')+'" dominant-baseline="central">'+o.text+'</text>';
}
const png=await sharp(Buffer.from(svg+'</g></svg>')).png().toBuffer();
for(const target of ['active-max','balance-2'])for(const name of ['food-preview.png','food-preview_en-US.png'])fs.writeFileSync('assets/'+target+'/'+name,png);
fs.writeFileSync('widget-mockup.png',png);
