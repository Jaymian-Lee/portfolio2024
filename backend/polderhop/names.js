'use strict';
const {createHash,randomBytes}=require('node:crypto');
const kv=require('../kv');
const hash=s=>createHash('sha256').update(s).digest('hex');
const nameKey=name=>hash(name.normalize('NFKC').toLowerCase());
const playerId=id=>hash('polderhop-account:'+id);
const unavailable='Deze gebruikersnaam is al bezet. Kies een andere.';
const reserved=/[-]\d{4}$/;
const valid=/^[\p{L}\p{N}][\p{L}\p{N} _.-]{0,16}[\p{L}\p{N}]$/u;
const nameInput=value=>typeof value==='string'?value.trim().normalize('NFC'):'';
const allowed=name=>valid.test(name)&&!reserved.test(name);
async function reserve(name){
  const token='pending:'+randomBytes(32).toString('hex');
  return await kv.kvCommand(['SET','polderhop:name:'+nameKey(name),token,'NX','EX',600])?token:null;
}
async function release(name,token){return kv.polderhopName('release',nameKey(name),'',name,token);}
async function claim(id,name,token=''){
  return Boolean(await kv.polderhopName('claim',nameKey(name),playerId(id),name,token));
}
async function chosen(id){
  const account=playerId(id),name=await kv.kvCommand(['GET','polderhop:pilotname:'+account]);
  if(!name||!valid.test(name))return null;
  const [assigned,owner]=await Promise.all([
    kv.kvCommand(['GET','polderhop:claimed:'+account]),
    kv.kvCommand(['GET','polderhop:name:'+nameKey(name)])
  ]);
  return assigned==='polderhop:name:'+nameKey(name)&&owner==='polderhop:profile:'+account?name:null;
}
module.exports={nameKey,playerId,allowed,nameInput,unavailable,reserve,release,claim,chosen};
