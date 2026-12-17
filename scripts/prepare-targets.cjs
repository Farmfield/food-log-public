const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp');
const root=path.resolve(__dirname,'..'),config=require('../app.json');
const source=path.join(root,'assets','balance-2');
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name)):[path.join(dir,e.name)]);}
async function main(){
 const images=files(source).filter(f=>f.endsWith('.png'));
 for(const [name,target] of Object.entries(config.targets)){
  if(['balance-2','active-max'].includes(name))continue;
  const destination=path.join(root,'assets',name);
  fs.mkdirSync(destination,{recursive:true});fs.cpSync(source,destination,{recursive:true});
  // Explicit native-size raster assets avoid Zeus's differing resize rules
  // for deviceSource targets, screen targets and preview builds.
  const ratio=target.designWidth/480;
  let next=0;
  await Promise.all(Array.from({length:6},async()=>{
   while(next<images.length){
    const file=images[next++],meta=await sharp(file).metadata();
    await sharp(file).resize(Math.ceil(meta.width*ratio),Math.ceil(meta.height*ratio))
     .png().toFile(path.join(destination,path.relative(source,file)));
   }
  }));
 }
 console.log('Prepared native-size artwork for '+Object.keys(config.targets).length+' round-screen targets.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
