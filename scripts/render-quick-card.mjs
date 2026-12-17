import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {quickCardPreview} from '../tests/quick-card-preview.js';
import {dayKey} from '../lib/daily-energy.js';
const sample={date:dayKey(),intakeKcal:1432,goalKcal:2277,asOf:Date.now(),macros:{carbs:142,protein:67,fat:48}};
const color=n=>'#'+n.toString(16).padStart(6,'0');
const escape=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="880"><rect width="1100" height="880" fill="#101215"/>';
const sizes=[480,466,454,416,360];
for(let i=0;i<sizes.length;i++){
 const width=sizes[i],{widgets}=quickCardPreview(sample,width),left=30+(i%2)*550,top=45+Math.floor(i/2)*285;
 svg+='<text x="'+(left+width/2)+'" y="'+(top-14)+'" text-anchor="middle" font-family="Arial" font-size="16" fill="#c0c6ce">'+width+' × '+width+'</text><g transform="translate('+left+','+top+')">';
 for(const o of widgets){
  if(o.type==='rect')svg+='<rect x="'+o.x+'" y="'+o.y+'" width="'+o.w+'" height="'+o.h+'" rx="'+o.radius+'" fill="'+color(o.color)+'"/>';
  if(o.type==='image')svg+='<image x="'+o.x+'" y="'+o.y+'" width="'+o.w+'" height="'+o.h+'" href="data:image/png;base64,'+fs.readFileSync('assets/balance-2/'+o.src).toString('base64')+'"/>';
  if(o.type==='text')svg+='<text x="'+(o.x+o.w/2)+'" y="'+(o.y+o.h/2)+'" font-family="Arial" font-weight="'+(o.font?700:400)+'" font-size="'+o.text_size+'" fill="'+color(o.color)+'" text-anchor="middle" dominant-baseline="central">'+escape(o.text)+'</text>';
 }
 svg+='</g>';
}
svg+='</svg>';
fs.mkdirSync('docs',{recursive:true});await sharp(Buffer.from(svg)).png().toFile('docs/quick-card-preview.png');
console.log(path.resolve('docs/quick-card-preview.png'));
