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

import {quickCardPreview} from './quick-card-preview.js';

test('summary quick card fits every round screen, shows cached totals and remains fully tappable',()=>{
 for(const width of [480,466,454,416,360])for(const fraction of [392/480,0.7]){
  const data={date:dayKey(),intakeKcal:900,goalKcal:2200,macros:{carbs:80,protein:52,fat:null}};
  const {card,widgets,opens,height}=quickCardPreview(data,width,Math.round(width*fraction));
  assert.equal(height,Math.ceil(width/2));
  const overlay=widgets.at(-1),labels=()=>widgets.filter(w=>w.type==='text').map(w=>w.text);
  assert.equal(overlay.type,'button');
  for(const label of ['900','1300','326','Carbs 80g','Protein 52g','Fat --g'])assert.ok(labels().includes(label),label);
  for(const o of widgets){
   assert.ok(o.x>=overlay.x&&o.x+o.w<=overlay.x+overlay.w+1,'horizontal card bounds at '+width);
   assert.ok(o.y>=0&&o.y+o.h<=height,'vertical card bounds at '+width);
  }
  for(let i=0;i<3;i++)overlay.click_func();
  assert.equal(opens.length,3);assert.ok(opens.every(o=>o.url==='page/index'&&o.params.openHome));
  data.intakeKcal=1100;card.onResume();assert.ok(labels().includes('1100'));assert.ok(!labels().includes('900'));
  data.date='2000-01-01';card.onResume();assert.ok(!labels().includes('1100'));assert.ok(!labels().includes('Protein 52g'));
 }
});

test('every device registers a quick card, while full widgets are limited to capable models',()=>{
 const config=JSON.parse(fs.readFileSync(new URL('../app.json',import.meta.url),'utf8'));
 const matrix=JSON.parse(fs.readFileSync(new URL('../device-support.json',import.meta.url),'utf8'));
 for(const model of matrix.models)for(const source of model.sources){
  const target=Object.values(config.targets).find(t=>t.platforms.some(p=>p.deviceSource===source));
  assert.ok(target,model.name);assert.equal(target.module['app-widget'].widgets[0].path,'app-widget/index');
  assert.equal(!!target.module['secondary-widget'],model.secondaryWidget);
 }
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
