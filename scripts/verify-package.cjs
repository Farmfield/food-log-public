const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Zip=require('jszip');
const root=path.resolve(__dirname,'..'),config=require('../app.json'),pkg=require('../package.json'),matrix=require('../device-support.json');
const expected=matrix.models.flatMap(m=>m.sources);
const models=new Map(matrix.models.flatMap(m=>m.sources.map(id=>[id,m])));
async function verifyDevice(device,platforms){
 const c=JSON.parse(await device.file('app.json').async('string'));
 assert.equal(c.app.appId,20016);assert.deepEqual(c.app.version,config.app.version);
 assert.equal(c.app.appName,'Food Log','Incorrect installed app name');
 for(const locale of Object.values(c.i18n||{}))assert.equal(locale.appName,'Food Log','Incorrect localized app name');

 const selected=platforms.map(p=>models.get(p.deviceSource));
 assert.ok(selected.every(Boolean),'Unknown packaged source');
 assert.equal(c.designWidth,selected[0].width);
 const secondary=selected[0].secondaryWidget;
 assert.ok(selected.every(m=>m.secondaryWidget===secondary),'Mixed widget capabilities in device package');
 assert.equal(!!c.module['secondary-widget'],secondary,'Incorrect secondary-widget registration');
 for(const f of ['page/index.js','page/food.js','app-widget/index.js','assets/back-arrow.png','assets/fonts/NotoSans-Regular.ttf','assets/fonts/card-bold.ttf'])assert.ok(device.file(f),'Missing '+f);
 if(secondary)assert.ok(device.file('secondary-widget/index.js'));
 else assert.ok(!device.file('secondary-widget/index.js'),'Unsupported widget bundled');
 for(let i=0;i<=100;i++)assert.ok(device.file('assets/home-rings/'+i+'.png'),'Missing summary ring '+i);
 for(const name of ['food','flame','exercise'])assert.ok(device.file('assets/home-'+name+'.png'));
 for(const color of ['00b8ed','a570f6','ffad43'])for(let i=0;i<=100;i++)assert.ok(device.file('assets/rings/'+color+'-'+i+'.png'));
 const food=await device.file('page/food.js').async('string');assert.ok(food.includes('home-rings/'));assert.ok(food.includes('food.today'));
 const home=await device.file('page/index.js').async('string');assert.ok(home.includes('page/food')&&!home.includes('1139582'));assert.ok(!/\.strokeCircle\(|\.strokeArc\(/.test(food));
 const card=await device.file('app-widget/index.js').async('string');assert.ok(card.includes('dailyEnergy')&&card.includes('Cached today'),'Missing summary quick card');
 const bytes=await device.file('assets/home-rings/0.png').async('nodebuffer');
 const width=bytes[0]===137?bytes.readUInt32BE(16):bytes.readUInt16LE(14);
 const expectedWidth=Math.ceil(152*selected[0].width/480);
 assert.ok(Math.abs(width-expectedWidth)<=1,'Incorrect resized ring: '+width+' expected '+expectedWidth);
}
async function main(){
 assert.equal(config.app.version.name,pkg.version);assert.equal(config.app.appId,20016);
 assert.equal(config.app.appName,'Food Log');
 for(const locale of Object.values(config.i18n))assert.equal(locale.appName,'Food Log');
 const configured=Object.values(config.targets).flatMap(t=>t.platforms.map(p=>p.deviceSource));
 assert.equal(new Set(configured).size,configured.length,'Duplicate source');
 assert.deepEqual([...configured].sort((a,b)=>a-b),[...expected].sort((a,b)=>a-b));
 for(const [name,target] of Object.entries(config.targets)){
  const selected=target.platforms.map(p=>models.get(p.deviceSource));
  assert.ok(selected.every(m=>m.width===selected[0].width&&m.secondaryWidget===selected[0].secondaryWidget));
  assert.equal(!!target.module['secondary-widget'],selected[0].secondaryWidget);
  for(let i=0;i<=100;i++)assert.ok(fs.existsSync(path.join(root,'assets',name,'home-rings',i+'.png')));
 }
 if(process.argv.includes('--source')){console.log('Verified source: '+pkg.version+', '+matrix.models.length+' model families / '+expected.length+' device sources.');return;}
 const preview=process.argv.includes('--preview');
 const supplied=process.argv.slice(2).find(a=>!a.startsWith('--'));
 const file=supplied||fs.readdirSync(path.join(root,'dist')).filter(f=>f.endsWith('.zab')&&f.includes('-'+pkg.version+'-')).sort((a,b)=>fs.statSync(path.join(root,'dist',a)).mtimeMs-fs.statSync(path.join(root,'dist',b)).mtimeMs).at(-1);
 assert.ok(file,'No build package for '+pkg.version);
 const filePath=path.isAbsolute(file)?file:path.join(root,'dist',file),outer=await Zip.loadAsync(fs.readFileSync(filePath),{checkCRC32:true});
 let count=0;
 if(outer.file('manifest.json')){
  if(!preview)for(const notice of ['LICENSE','THIRD_PARTY_NOTICES.md','licenses/LICENSE-NotoSans.txt','licenses/LICENSE-Roboto.txt','licenses/Apache-2.0.txt','licenses/NOTICE-ZML.txt'])assert.ok(outer.file(notice),'Missing release license '+notice);
  const manifest=JSON.parse(await outer.file('manifest.json').async('string'));
  const actual=manifest.zpks.flatMap(v=>v.platforms.map(p=>p.deviceSource));
  assert.equal(new Set(actual).size,actual.length,'Duplicate packaged sources');
  if(!preview)assert.deepEqual([...actual].sort((a,b)=>a-b),[...expected].sort((a,b)=>a-b),'Packager dropped device sources');
  else assert.ok(actual.length>0&&actual.every(id=>models.has(id)));
  for(const zpk of manifest.zpks){
   assert.deepEqual(zpk.version,config.app.version);
   const bytes=await outer.file(zpk.name).async('nodebuffer');
   assert.equal(require('node:crypto').createHash('md5').update(bytes).digest('hex'),zpk.md5,'Device manifest hash mismatch');
   const bundle=await Zip.loadAsync(bytes,{checkCRC32:true});assert.ok(bundle.file('app-side.zip'));
   await verifyDevice(await Zip.loadAsync(await bundle.file('device.zip').async('nodebuffer'),{checkCRC32:true}),zpk.platforms);count++;
  }
 }else{
  assert.ok(preview,'Full release must include a device manifest');
  assert.ok(outer.file('app-side.zip'));
  const device=await Zip.loadAsync(await outer.file('device.zip').async('nodebuffer'),{checkCRC32:true});
  const c=JSON.parse(await device.file('app.json').async('string'));await verifyDevice(device,c.platforms);count=1;
 }
 console.log('Verified '+(preview?'preview':'multi-device release')+': '+pkg.version+', '+fs.statSync(filePath).size+' bytes, '+count+' device bundles; routes, quick cards, widgets and resized assets intact.');
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
