import {pairingToken} from '../lib/pairing';
AppSettingsPage({
 build({settingsStorage}){
  const token=pairingToken(settingsStorage.getItem('bridgeToken'));
  const invalid=settingsStorage.getItem('invalidToken')==='1';
  return View({style:{padding:'20px'}},[
   Text({style:{fontSize:'20px',fontWeight:'bold'}},'Health Bridge Public'),
   Text({style:{margin:'14px 0',lineHeight:'22px'}},'In Health Bridge Public, open Settings → Watch pairing and copy the pairing token. Paste it below, then tap Sync foods on your watch.'),
   TextInput({label:token?'Replace pairing token':'Paste pairing token',onChange:raw=>{
    const value=pairingToken(raw);
    if(value)settingsStorage.setItem('bridgeToken',value);
    settingsStorage.setItem('invalidToken',value?'0':'1');
   }}),
   Text({style:{margin:'16px 0'}},invalid?'Invalid token. Copy all 64 characters.':token?'Token saved.':'No token saved.'),
   ...(token?[Button({label:'Forget token',onClick:()=>{settingsStorage.removeItem('bridgeToken');settingsStorage.removeItem('invalidToken');}})]:[])
  ]);
 }
});
