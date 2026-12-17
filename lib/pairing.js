export function pairingToken(raw){
 const value=typeof raw==='string'?raw.trim().toLowerCase():'';
 return /^[0-9a-f]{64}$/.test(value)?value:'';
}
