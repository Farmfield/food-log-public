const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Zip=require('jszip');
const root=path.resolve(__dirname,'..'),config=require('../app.json'),pkg=require('../package.json');
const sources=[9568512,9568513,9568515,9572608,9572609,9572611];
async function verifyDevice(device){
 const c=JSON.parse(await device.file('app.json').async('string'));assert.equal(c.app.appId,20016);assert.deepEqual(c.app.version,config.app.version);
 for(const f of ['page/index.js','page/food.js','assets/back-arrow.png','assets/fonts/NotoSans-Regular.ttf'])assert.ok(device.file(f),'Missing '+f);
 for(let i=0;i<=100;i++)assert.ok(device.file('assets/home-rings/'+i+'.png'),'Missing summary ring '+i);
 for(const name of ['food','flame','exercise'])assert.ok(device.file('assets/home-'+name+'.png'));
 for(const color of ['00b8ed','a570f6','ffad43'])for(let i=0;i<=100;i++)assert.ok(device.file('assets/rings/'+color+'-'+i+'.png'));
 const food=await device.file('page/food.js').async('string');assert.ok(food.includes('home-rings/'));assert.ok(food.includes('food.today'));
 const home=await device.file('page/index.js').async('string');assert.ok(home.includes('page/food')&&!home.includes('1139582'));assert.ok(!/\.strokeCircle\(|\.strokeArc\(/.test(food));return c;
}
async function main(){
 assert.equal(config.app.version.name,pkg.version);assert.equal(config.app.appId,20016);
 const configured=config.targets['balance-2'].platforms.map(v=>v.deviceSource);for(const id of sources)assert.ok(configured.includes(id),'Missing configured device '+id);
 for(const target of ['balance-2','active-max'])for(let i=0;i<=100;i++)assert.ok(fs.existsSync(path.join(root,'assets',target,'home-rings',i+'.png')));
 if(process.argv.includes('--source')){console.log('Verified source: '+pkg.version+', all six Balance 2 targets and daily-summary assets.');return;}
 const file=process.argv[2]||fs.readdirSync(path.join(root,'dist')).filter(f=>f.endsWith('.zab')).sort().at(-1);assert.ok(file,'No build package');
 const filePath=path.isAbsolute(file)?file:path.join(root,'dist',file),outer=await Zip.loadAsync(fs.readFileSync(filePath),{checkCRC32:true});
 if(outer.file('manifest.json')){const manifest=JSON.parse(await outer.file('manifest.json').async('string'));const actual=manifest.zpks.flatMap(v=>v.platforms.map(p=>p.deviceSource));for(const id of sources)assert.ok(actual.includes(id),'Packager dropped Balance 2 source '+id);
 for(const zpk of manifest.zpks){const bundle=await Zip.loadAsync(await outer.file(zpk.name).async('nodebuffer'),{checkCRC32:true});assert.ok(bundle.file('app-side.zip'));await verifyDevice(await Zip.loadAsync(await bundle.file('device.zip').async('nodebuffer'),{checkCRC32:true}));}
 }else{assert.ok(outer.file('app-side.zip'));await verifyDevice(await Zip.loadAsync(await outer.file('device.zip').async('nodebuffer'),{checkCRC32:true}));}
 console.log('Verified package: '+pkg.version+', '+fs.statSync(filePath).size+' bytes, daily summary/routes/assets intact.');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
