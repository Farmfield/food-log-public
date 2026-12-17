const dimensions=new Set(['x','y','w','h','radius','text_size','line_width',
 'item_height','item_space','item_bg_radius','pos_y','x1','y1','x2','y2']);
const templates=new Set(['item_config','text_view','image_view']);

export function scaleOptions(options,scale){
 const result={...options};
 for(const [key,value] of Object.entries(result)){
  if(dimensions.has(key)&&typeof value==='number')result[key]=scale(value);
  else if(templates.has(key)&&Array.isArray(value))result[key]=value.map(item=>scaleOptions(item,scale));
 }
 return result;
}
