import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

test('36-pixel log icon slots use complete native-size images on both watch targets',()=>{
  for(const target of ['active-max','balance-2']){
    for(const name of ['food']){
      const file=new URL('../assets/'+target+'/ui-'+name+'-36.png',import.meta.url);
      const bytes=fs.readFileSync(file);
      assert.equal(bytes.readUInt32BE(16),36,file.pathname);
      assert.equal(bytes.readUInt32BE(20),36,file.pathname);
    }
  }
  for(const name of ['food','heart','meal','snack','drink']){
    const bytes=fs.readFileSync(new URL('../assets/balance-2/ui-'+name+'.png',import.meta.url));
    assert.equal(bytes.readUInt32BE(16),48,'Main-page icons retain their 48px assets');
  }
});

test('quick card is registered, fits its native size and opens the food page',()=>{
  const config=JSON.parse(fs.readFileSync(new URL('../app.json',import.meta.url),'utf8'));
  assert.equal(config.targets['active-max'].module['app-widget'].widgets[0].path,'app-widget/index');
  const source=fs.readFileSync(new URL('../app-widget/index.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'');
  let card,opened,height,attempts=0;const widgets=[];
  vm.runInNewContext(source,{AppWidget:o=>card=o,widget:{TEXT:'text',BUTTON:'button',CANVAS:'icon',IMG:'image'},event:{CLICK_UP:1},getTextLayout:()=>({width:150}),align:{CENTER_H:1,CENTER_V:1},
    getAppWidgetSize:()=>({w:392,h:128,margin:44,radius:24}),setAppWidgetSize:({h})=>height=h,push:o=>{attempts++;opened=o;},
    createWidget:(type,options)=>{const item={type,options,setPaint(){},drawLine(){},drawPoly(){},addEventListener(){}};widgets.push(item);return item;}});
  card.build();assert.equal(height,128);assert.equal(widgets.length,4);
  for(const {options:o} of widgets){assert.ok(o.x>=44&&o.x+o.w<=436);assert.ok(o.y>=0&&o.y+o.h<=128);}
  const icon=widgets.find(w=>w.type==='icon').options,label=widgets.find(w=>w.type==='text').options;
  assert.ok(Math.abs((icon.x+label.x+label.w)/2-240)<=1);assert.equal(label.color,0xf4f5f7);
  assert.equal(label.text_size,36);assert.equal(label.font,'fonts/card-bold.ttf');
  const overlay=widgets.at(-1);assert.equal(overlay.type,'button');assert.equal(overlay.options.normal_src,'card-hit.png');
  assert.equal(widgets[0].options.y,0);assert.equal(widgets[0].options.h,height);
  assert.equal(overlay.options.y,0);assert.equal(overlay.options.h,height);
  assert.equal(icon.x,128);assert.equal(label.x,178);
  for(const [px,py]of [[icon.x+18,icon.y+18],[label.x+label.w/2,label.y+26],[46,64]]){
    const top=widgets.filter(({options:o})=>px>=o.x&&px<o.x+o.w&&py>=o.y&&py<o.y+o.h).at(-1);
    assert.equal(top,overlay);top.options.click_func();assert.equal(opened.url,'page/index');assert.equal(opened.params.openHome,true);
  }
  assert.equal(attempts,3,'repeated taps can retry without a focus/scroll lifecycle callback');
});


import {widgetPreview} from './widget-preview.js';
import {dayKey} from '../lib/daily-energy.js';
test('public widget shows daily totals, refreshes and opens only Food Log',()=>{
 const data={date:dayKey(),intakeKcal:900,goalKcal:2200,macros:{carbs:80,protein:52,fat:null},macroGoals:{carbs:240,protein:108,fat:70}};
 const {card,widgets,opens}=widgetPreview(data);
 const labels=()=>widgets.map(w=>w.text);
 for(const label of ['900','1300','80/240g','52/108g','--/70g','Log food'])assert.ok(labels().includes(label),label);
 assert.equal(widgets.filter(w=>w.type==='button').length,1);
 widgets.at(-1).click_func();assert.equal(opens[0].url,'page/index');assert.equal(opens[0].params.openHome,true);
 data.date='2000-01-01';card.onResume();assert.ok(!labels().includes('52/108g'));assert.ok(!labels().includes('900'));
});
