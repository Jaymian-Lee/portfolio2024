'use strict';
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const {dirname}=require('node:path');
const {createClient,RESP_TYPES}=require('@redis/client');
const MAX_KEYS=2000,MAX_BYTES=64*1024*1024,MAX_ITEM=2*1024*1024,MAX_SCAN=10000,TTL_DRIFT=2000;
const patterns=['wordlee:*','stream:*'];
const err=code=>Object.assign(Error(code),{safeCode:code});
const fail=code=>{throw err(code);};
const asBytes=v=>{if(Buffer.isBuffer(v))return v;if(typeof v==='string')return Buffer.from(v);fail('UNEXPECTED_REPLY');};
const b64=v=>asBytes(v).toString('base64');
const raw=v=>{if(typeof v!=='string')fail('INVALID_SNAPSHOT');const b=Buffer.from(v,'base64');if(b.toString('base64')!==v||b.length>MAX_ITEM)fail('INVALID_SNAPSHOT');return b;};
const sha=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const sort=(a,b)=>Buffer.compare(raw(a),raw(b));
const allowed=(key,type)=>{
 const k=raw(key).toString('utf8');
 return k.startsWith('wordlee:')&&['hash','zset'].includes(type)||k.startsWith('stream:')&&['list','string'].includes(type);
};
const orderPairs=pairs=>pairs.sort((a,b)=>sort(a[0],b[0]));
async function snapshot(c){
 const keys=new Set();
 for(const pattern of patterns){
  let cursor='0',rounds=0;
  do{
   if(++rounds>MAX_SCAN)fail('SCAN_LIMIT');
   const res=await c.sendCommand(['SCAN',cursor,'MATCH',pattern,'COUNT','200']);
   if(!Array.isArray(res)||res.length!==2||!Array.isArray(res[1]))fail('UNEXPECTED_REPLY');
   cursor=String(res[0]);if(!/^\d+$/.test(cursor))fail('INVALID_CURSOR');
   for(const k of res[1]){const value=b64(k);raw(value);keys.add(value);if(keys.size>MAX_KEYS)fail('KEY_LIMIT');}
  }while(cursor!=='0');
 }
 const rows=[];let total=0;
 for(const key of [...keys].sort(sort)){
  const k=raw(key),type=String(await c.sendCommand(['TYPE',k]));
  if(!allowed(key,type))fail('UNEXPECTED_TYPE_OR_NAMESPACE');
  let value;
  const before=Date.now();
  const ttl=Number(await c.sendCommand(['PTTL',k]));
  if(!Number.isSafeInteger(ttl)||ttl<-1)fail('KEY_CHANGED_DURING_SCAN');
  const expiresAt=ttl===-1?null:before+ttl;
  if(type==='string'){
   const v=await c.sendCommand(['GET',k]);if(v===null)fail('KEY_CHANGED_DURING_SCAN');value=b64(v);raw(value);
  }else{
   const cmd=type==='hash'?['HGETALL',k]:type==='zset'?['ZRANGE',k,'0','-1','WITHSCORES']:['LRANGE',k,'0','-1'];
   const v=await c.sendCommand(cmd);
   if(!Array.isArray(v)||!v.length)fail('KEY_CHANGED_DURING_SCAN');
   if(type==='list')value=v.map(b64);
   else{if(v.length%2)fail('UNEXPECTED_REPLY');value=[];for(let i=0;i<v.length;i+=2)value.push([b64(v[i]),b64(v[i+1])]);value=orderPairs(value);}
  }
  const row={key,type,value,expiresAt};validateRow(row);
  total+=Buffer.byteLength(JSON.stringify(row));if(total>MAX_BYTES)fail('SNAPSHOT_TOO_LARGE');
  rows.push(row);
 }
 if(!rows.length)fail('SOURCE_OR_TARGET_EMPTY');
 return rows;
}
function validateRow(r){
 if(!r||!allowed(r.key,r.type)||!(r.expiresAt===null||Number.isSafeInteger(r.expiresAt)&&r.expiresAt>0))fail('INVALID_SNAPSHOT');
 raw(r.key);
 if(r.type==='string')raw(r.value);
 else if(r.type==='list'){
  if(!Array.isArray(r.value)||!r.value.length)fail('INVALID_SNAPSHOT');for(const v of r.value)raw(v);
 }else{
  if(!Array.isArray(r.value)||!r.value.length)fail('INVALID_SNAPSHOT');
  let previous;for(const p of r.value){
   if(!Array.isArray(p)||p.length!==2)fail('INVALID_SNAPSHOT');
   raw(p[0]);const data=raw(p[1]);if(previous!==undefined&&sort(previous,p[0])>=0)fail('INVALID_SNAPSHOT');previous=p[0];
   if(r.type==='zset'&&!/^(?:[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?|[-+]?inf)$/.test(data.toString('ascii')))fail('INVALID_SCORE');
  }
 }
}
function compare(a,b){
 if(a.length!==b.length)fail('KEY_COUNT_MISMATCH');
 for(let i=0;i<a.length;i++){
  const x=a[i],y=b[i];
  if(x.key!==y.key||x.type!==y.type||JSON.stringify(x.value)!==JSON.stringify(y.value))fail('CONTENT_MISMATCH');
  if((x.expiresAt===null)!==(y.expiresAt===null)||x.expiresAt!==null&&Math.abs(x.expiresAt-y.expiresAt)>TTL_DRIFT)fail('TTL_MISMATCH');
 }
}
function report(rows){
 const counts={wordlee:{hash:0,zset:0},stream:{list:0,string:0}};
 for(const r of rows)counts[raw(r.key).toString('utf8').split(':')[0]][r.type]++;
 return {keys:rows.length,counts,withExpiry:rows.filter(r=>r.expiresAt!==null).length,sha256:sha(rows.map(({expiresAt,...r})=>r))};
}
async function backup(file,rows){
 const dir=await fs.stat(dirname(file));if(!dir.isDirectory()||(dir.mode&0o077)!==0)fail('UNSAFE_BACKUP_DIR');
 const payload={version:1,rows};await fs.writeFile(file,JSON.stringify({payload,sha256:sha(payload)})+'\n',{flag:'wx',mode:0o600});
}
async function load(file){
 const stat=await fs.lstat(file);if(!stat.isFile()||(stat.mode&0o077)!==0||stat.size>MAX_BYTES+1024*1024)fail('UNSAFE_BACKUP_FILE');
 const {payload,sha256}=JSON.parse(await fs.readFile(file,'utf8'));
 if(payload?.version!==1||!Array.isArray(payload.rows)||payload.rows.length>MAX_KEYS||sha(payload)!==sha256)fail('INVALID_SNAPSHOT');
 let previous;for(const r of payload.rows){validateRow(r);if(previous!==undefined&&sort(previous,r.key)>=0)fail('INVALID_SNAPSHOT');previous=r.key;}
 return payload.rows;
}
async function importEmpty(target,rows){
 if(Number(await target.sendCommand(['DBSIZE']))!==0)fail('TARGET_NOT_EMPTY');
 for(const r of rows){validateRow(r);if(r.expiresAt!==null&&r.expiresAt<=Date.now()+TTL_DRIFT)fail('EXPIRY_TOO_NEAR');}
 // No source writes. Partial target on any error is quarantined, never retried or erased here.
 for(const r of rows){
  const k=raw(r.key);
  if(r.type==='string')await target.sendCommand(['SET',k,raw(r.value)]);
  else if(r.type==='list'){for(let i=0;i<r.value.length;i+=100)await target.sendCommand(['RPUSH',k,...r.value.slice(i,i+100).map(raw)]);}
  else for(let i=0;i<r.value.length;i+=100){
   const args=r.value.slice(i,i+100).flatMap(p=>r.type==='zset'?[raw(p[1]),raw(p[0])]:p.map(raw));
   await target.sendCommand([r.type==='zset'?'ZADD':'HSET',k,...args]);
  }
  if(r.expiresAt!==null&&Number(await target.sendCommand(['PEXPIREAT',k,String(r.expiresAt)]))!==1)fail('TTL_RESTORE_FAILED');
 }
 if(Number(await target.sendCommand(['DBSIZE']))!==rows.length)fail('TARGET_KEY_COUNT_MISMATCH');
 compare(rows,await snapshot(target));
}
function endpoint(name,source){
 let u;try{u=new URL(process.env[name]);}catch{fail('ENV_MISSING_OR_INVALID');}
 if(source?u.protocol!=='rediss:':!['redis:','rediss:'].includes(u.protocol))fail('UNSAFE_TRANSPORT');
 if(!u.password||!u.hostname||(u.pathname&&u.pathname!=='/'&&u.pathname!=='/0')||u.search||u.hash)fail('INVALID_ENDPOINT');
 return u;
}
async function connect(u){
 const c=createClient({url:u.href,RESP:2,disableOfflineQueue:true,socket:{connectTimeout:4000,reconnectStrategy:false}}).withTypeMapping({[RESP_TYPES.BLOB_STRING]:Buffer});
 c.on('error',()=>{});
 try{await c.connect();return {get isOpen(){return c.isOpen;},destroy:()=>c.destroy(),sendCommand:args=>c.sendCommand(args,{abortSignal:AbortSignal.timeout(12000),rejectInFlight:true})};}catch{if(c.isOpen)c.destroy();fail('CONNECTION_FAILED');}
}
async function main(){
 const mode=process.argv[2],file=process.argv[3];if(!['snapshot','import','verify'].includes(mode)||!file||process.argv.length!==4)fail('USAGE');
 if(mode!=='snapshot'&&(process.env.SOURCE_WRITES_FENCED!=='YES'||process.env.TARGET_PRIVATE_ISOLATED!=='YES'))fail('CUTOVER_FENCE_NOT_CONFIRMED');
 const su=endpoint('REDIS_URL',true),tu=mode==='snapshot'?null:endpoint('TARGET_REDIS_URL',false);
 if(tu&&su.hostname===tu.hostname&&(su.port||'6379')===(tu.port||'6379'))fail('SAME_ENDPOINT');
 let source,target;
 try{
  source=await connect(su);
  if(mode==='snapshot'){const a=await snapshot(source);compare(a,await snapshot(source));await backup(file,a);console.log(JSON.stringify({mode,...report(a)}));return;}
  const a=await load(file);compare(a,await snapshot(source));
  target=await connect(tu);
  if(mode==='import')await importEmpty(target,a);
  else{if(Number(await target.sendCommand(['DBSIZE']))!==a.length)fail('TARGET_KEY_COUNT_MISMATCH');compare(a,await snapshot(target));}
  compare(a,await snapshot(source));
  console.log(JSON.stringify({mode,verified:true,...report(a)}));
 }finally{if(source?.isOpen)source.destroy();if(target?.isOpen)target.destroy();}
}
if(require.main===module)main().catch(e=>{console.error(JSON.stringify({ok:false,code:e.safeCode||'MIGRATION_STOPPED',action:'Do not retry or publish target until investigated.'}));process.exitCode=1;});
module.exports={snapshot,compare,report,backup,load,importEmpty,connect};
