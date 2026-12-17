const fs=require('node:fs'),path=require('node:path'),Zip=require('jszip');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
async function main(){
 const dist=path.join(root,'dist');
 const name=fs.readdirSync(dist).filter(f=>f.endsWith('.zab')&&f.includes('-'+version+'-'))
  .sort((a,b)=>fs.statSync(path.join(dist,a)).mtimeMs-fs.statSync(path.join(dist,b)).mtimeMs).at(-1);
 if(!name)throw new Error('No current-version package');
 const file=path.join(dist,name),zip=await Zip.loadAsync(fs.readFileSync(file),{checkCRC32:true});
 if(!zip.file('manifest.json'))throw new Error('Expected multi-device release');
 for(const [from,to] of [
  ['LICENSE','LICENSE'],['THIRD_PARTY_NOTICES.md','THIRD_PARTY_NOTICES.md'],
  ['LICENSE-NotoSans.txt','licenses/LICENSE-NotoSans.txt'],
  ['assets/balance-2/fonts/LICENSE-Roboto.txt','licenses/LICENSE-Roboto.txt'],
  ['licenses/Apache-2.0.txt','licenses/Apache-2.0.txt'],['licenses/NOTICE-ZML.txt','licenses/NOTICE-ZML.txt']
 ])zip.file(to,fs.readFileSync(path.join(root,from)));
 // Remove Zeus build intermediates before the release archive is verified/published.
 zip.remove('.ip-package');
 // Device payloads and their manifest hashes remain unchanged.
 fs.writeFileSync(file,await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}}));
 console.log('Included project and third-party license notices in '+name);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
