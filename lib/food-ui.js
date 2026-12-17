import {deleteWidget,widget,align,prop} from '@zos/ui';
import {createWidget,layoutOptions} from './display';
export function nativeUI(parent){
 const records=new Map();let counts=new Map(),used=new Set();
 const make=(type,options)=>{
  const base=type+':'+options.x+':'+options.y,n=counts.get(base)||0;counts.set(base,n+1);const key=base+':'+n;used.add(key);
  const action=options.click_func,plain={...options};delete plain.click_func;
  const signature=JSON.stringify(plain);let record=records.get(key);
  if(!record){record={signature,action};const initial={...plain};if(action)initial.click_func=()=>record.action&&record.action();record.item=parent?parent.createWidget(type,layoutOptions(initial)):createWidget(type,initial);records.set(key,record);}
  else{record.action=action;if(record.signature!==signature){record.item.setProperty(prop.MORE,layoutOptions(plain));record.signature=signature;}}
  return record.item;
 };
 return {
  begin(){counts=new Map();used=new Set();},
  end(){for(const [key,record] of records)if(!used.has(key)){deleteWidget(record.item);records.delete(key);}},
  text(x,y,w,h,text,size,color,a='left'){return make(widget.TEXT,{x,y,w,h,text,text_size:size,color,...(/[^\x00-\x7f]/.test(String(text))?{font:"fonts/NotoSans-Regular.ttf"}:{}),align_h:a==='right'?align.RIGHT:a==='center'?align.CENTER_H:align.LEFT,align_v:align.CENTER_V});},
  rect(x,y,w,h,color,radius=0){return make(widget.FILL_RECT,{x,y,w:Math.round(w),h,color,radius});},
  button(x,y,w,h,text,action,color=0x202c39,size=22){return make(widget.BUTTON,{x,y,w,h,text,text_size:size,color:0xf4f6fa,radius:16,normal_color:color,press_color:0x354151,click_func:action});},
  backButton(x,y,action){return make(widget.BUTTON,{x,y,w:48,h:44,text:'',normal_src:'back-arrow.png',press_src:'back-arrow.png',click_func:action});},
  icon(x,y,w,h,src){return make(widget.IMG,{x,y,w,h,src});},
  ring(x,y,size,value,target,color){
   // Static build-time images avoid device-dependent Canvas arc rendering.
   const valid=typeof value==='number'&&Number.isFinite(value)&&value>=0&&typeof target==='number'&&Number.isFinite(target)&&target>0;
   const level=valid?Math.max(0,Math.min(100,Math.round(value/target*100))):0;
   const palette=color.toString(16).padStart(6,'0');
   return make(widget.IMG,{x,y,w:size,h:size,src:'rings/'+palette+'-'+level+'.png'});
  },
 };
}
export function container(y=0,h=480,pos=0){return createWidget(widget.VIEW_CONTAINER,{x:0,y,w:480,h,scroll_enable:1,pos_y:pos,modal:0,bounce:0});}
export function remove(view){if(view)deleteWidget(view);}
