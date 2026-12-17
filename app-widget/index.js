import {createWidget, widget, align, getAppWidgetSize, setAppWidgetSize} from '@zos/ui';
import {push} from '@zos/router';

const ACCENT=0x12cdbb; // Balance 2.1 watch-face accent (palette.blue).
const TEXT=0xf4f5f7; // Slightly brighter lettering; retain the watch-face accent for icons.
const CARD=0x1c1d21;
AppWidget({
  build() {
    // A tap must remain retryable if the feed suppresses navigation while settling.
    // Do not latch until onResume: a small scroll used to be needed to unlock it.
    const open=()=>push({url:'page/index',params:{openHome:true}});
    const height=128;
    setAppWidgetSize({h:height});
    const {w,margin,radius}=getAppWidgetSize();
    const inset=Math.max(0,Number(margin)||0);
    const width=Math.min(Number(w)||480,480-2*inset);
    const x=Math.round((480-width)/2);
    createWidget(widget.FILL_RECT,{x,y:0,w:width,h:height,radius:radius||24,color:CARD});
    const title='FOOD LOG';
    const labelWidth=174; // Roboto Bold, measured at36px.
    const iconWidth=36,gap=14,start=Math.round(240-(iconWidth+gap+174)/2);
    const icon=createWidget(widget.CANVAS,{x:start,y:46,w:36,h:36});
    icon.setPaint({color:ACCENT,line_width:3});
    [[4,3,4,14],[9,3,9,32],[14,3,14,14],[4,14,14,14],[28,3,28,32]].forEach(([x1,y1,x2,y2])=>icon.drawLine({x1,y1,x2,y2}));
    icon.drawPoly({data_array:[[28,3],[21,9],[20,18],[28,18]].map(([x,y])=>({x,y})),color:ACCENT});
    const label=createWidget(widget.TEXT,{x:start+iconWidth+gap,y:38,w:labelWidth,h:52,
      text:title,text_size:36,font:'fonts/card-bold.ttf',color:TEXT,align_h:align.CENTER_H,align_v:align.CENTER_V});
    // Transparent native button must be LAST: TEXT/CANVAS consume touches.
    createWidget(widget.BUTTON,{x,y:0,w:width,h:height,text:'',
      normal_src:'card-hit.png',press_src:'card-hit.png',click_func:open});
  }
});
