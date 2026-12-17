import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {scaleOptions} from '../lib/screen-layout.js';

test('native display adapter uses the actual watch width for every target',()=>{
 const source=fs.readFileSync(new URL('../lib/display.js',import.meta.url),'utf8')
  .replace(/^import .*;\r?\n/gm,'').replace(/export /g,'');
 for(const width of [480,466,454,416,360]){
  let create,pixel;
  vm.runInNewContext(source+'\nexpose(createWidget,px);',{
   expose:(c,p)=>{create=c;pixel=p;},getDeviceInfo:()=>({width}),scaleOptions,
   nativeCreateWidget:(type,options)=>({type,options})
  });
  assert.equal(pixel(480),width);
  assert.equal(create('rect',{x:0,y:0,w:480,h:480}).options.w,width);
 }
});

test('screen scaling preserves food values, colors, callbacks and list indices',()=>{
 const callback=()=>{},data=[{name:'Lunch',energy:480,type_id:1}];
 const source={x:65,y:111,w:350,h:301,color:0x12cdbb,item_space:6,data_count:480,data_array:data,
  item_click_func:callback,item_config:[{type_id:1,item_height:74,text_view:[{x:14,y:5,w:322,h:29,text_size:23,color:0xffffff}]}]};
 const result=scaleOptions(source,n=>Math.ceil(n*466/480));
 assert.equal(result.x,64);assert.equal(result.w,340);
 assert.equal(result.data_array,data);assert.equal(result.data_count,480);
 assert.equal(result.item_click_func,callback);assert.equal(result.color,0x12cdbb);
 assert.equal(result.item_config[0].type_id,1);assert.equal(result.item_config[0].text_view[0].color,0xffffff);
 assert.equal(source.item_config[0].item_height,74,'does not mutate the design');
});

test('daily food view scales containers, child controls and later property updates exactly once',()=>{
 for(const width of [480,466,454,416,360]){
  const scale=n=>Math.ceil(n*width/480),layoutOptions=o=>scaleOptions(o,scale),created=[];
  const nativeCreate=(type,options)=>{
   const item={type,options,createWidget:nativeCreate,setProperty(_,value){this.options=value;}};
   created.push(item);return item;
  };
  let nativeUI,container;
  const code=fs.readFileSync(new URL('../lib/food-ui.js',import.meta.url),'utf8')
   .replace(/^import .*;\r?\n/gm,'').replace(/export /g,'');
  vm.runInNewContext(code+'\nexpose(nativeUI,container);',{
   expose:(ui,c)=>{nativeUI=ui;container=c;},layoutOptions,
   createWidget:(type,o)=>nativeCreate(type,layoutOptions(o)),deleteWidget(){},
   widget:{VIEW_CONTAINER:'view',TEXT:'text',FILL_RECT:'rect'},align:{CENTER_H:1,CENTER_V:1,LEFT:0,RIGHT:2},prop:{MORE:1}
  });
  const view=container(90,390),ui=nativeUI(view);
  assert.equal(view.options.y,scale(90));assert.equal(view.options.w,width);
  ui.begin();ui.text(64,53,132,48,'900',36,0xffffff);ui.end();
  const item=created.at(-1);assert.equal(item.options.x,scale(64));assert.equal(item.options.text_size,scale(36));
  ui.begin();ui.text(64,53,132,48,'1000',36,0xffffff);ui.end();
  assert.equal(created.at(-1),item);assert.equal(item.options.text,'1000');assert.equal(item.options.x,scale(64));
 }
});
