'use strict';
const allowed=new Set(['GET','SET','HGET','HGETALL','HMGET','HSET','ZADD','ZSCORE','ZRANGE','LPUSH','LRANGE','LTRIM','TTL','PTTL','EXPIRE']);
function backend(env=process.env){
 const mode=String(env.KV_BACKEND||'').trim();
 if(mode==='redis'&&env.REDIS_URL)return mode;
 if(mode==='upstash'&&env.KV_REST_API_URL&&env.KV_REST_API_TOKEN)return mode;
 throw Error('KV_NOT_CONFIGURED');
}
function isKvConfigured(){try{backend();return true;}catch{return false;}}
function prepare(input){
 if(!Array.isArray(input)||input.length<2)throw Error('KV_INVALID_COMMAND');
 const args=input.map(String);args[0]=args[0].toUpperCase();
 if(/^polderhop:/.test(args[1]) && ['GET','SET','ZRANGE','ZCOUNT','ZCARD','HGETALL'].includes(args[0]))return args;
 if(!allowed.has(args[0])||!(/^(wordlee|stream):/.test(args[1])))throw Error('KV_INVALID_COMMAND');
 return args;
}
let pending;
async function client(){
 if(!pending){
  let instance;
  pending=(async()=>{
   try{
    const {createClient}=require('@redis/client');
    instance=createClient({url:process.env.REDIS_URL,RESP:2,disableOfflineQueue:true,socket:{connectTimeout:3000,reconnectStrategy:false}});
    instance.on('error',()=>{});
    await instance.connect();return instance;
   }catch{pending=undefined;try{if(instance?.isOpen)instance.destroy();}catch{}throw Error('KV_UNAVAILABLE');}
  })();
 }
 const current=pending;
 const c=await current;
 if(!c.isReady){if(pending===current)pending=undefined;try{if(c.isOpen)c.destroy();}catch{}throw Error('KV_UNAVAILABLE');}
 return c;
}
async function rest(commands,pipeline){
 try{
  const base=process.env.KV_REST_API_URL.replace(/\/$/,'');
  const response=await fetch(pipeline?base+'/pipeline':base+'/'+commands[0].map(encodeURIComponent).join('/'),{
   method:pipeline?'POST':'GET',headers:{Authorization:'Bearer '+process.env.KV_REST_API_TOKEN,...(pipeline?{'Content-Type':'application/json'}:{})},
   ...(pipeline?{body:JSON.stringify(commands)}:{}),signal:AbortSignal.timeout(6000),
  });
  const result=await response.json();
  if(!response.ok||result?.error)throw Error();
  if(pipeline){const rows=Array.isArray(result)?result:result?.result;if(!Array.isArray(rows)||rows.length!==commands.length||rows.some(r=>r?.error||!Object.hasOwn(r??{},'result')))throw Error();return rows.map(r=>r.result);}
  if(!Object.hasOwn(result??{},'result'))throw Error();
  return result.result;
 }catch{throw Error('KV_UNAVAILABLE');}
}
async function kvCommand(command){
 const mode=backend();const args=prepare(command);
 if(mode==='upstash')return rest([args],false);
 try{return await (await client()).sendCommand(args);}catch{throw Error('KV_UNAVAILABLE');}
}
async function kvPipeline(commands){
 const mode=backend();const args=commands.map(prepare);
 if(mode==='upstash')return rest(args,true);
 try{
  const c=await client();
  // One connection; commands are queued synchronously in original order.
  // The old REST pipeline was not atomic. Do not retry ambiguous writes.
  const outcomes=await Promise.allSettled(args.map(command=>c.sendCommand(command)));
  if(outcomes.some(r=>r.status==='rejected'))throw Error();
  return outcomes.map(r=>r.value);
 }catch{throw Error('KV_UNAVAILABLE');}
}
async function closeKv(){const prior=pending;pending=undefined;if(prior)try{const c=await prior;if(c.isOpen)c.destroy();}catch{}}
module.exports={isKvConfigured,kvCommand,kvPipeline,closeKv};
// Compare-and-set, a single anonymous finish and optional public listing.
// No user-supplied scripts, commands or key names.
const gameCommit = `
if (redis.call('GET',KEYS[1]) or '') ~= ARGV[1] then return 0 end
if ARGV[3] ~= '' then
 redis.call('ZADD',KEYS[2],ARGV[3],ARGV[4])
 redis.call('EXPIRE',KEYS[2],691200)
end
if ARGV[5] ~= '' then
 if redis.call('ZADD',KEYS[3],'NX',ARGV[6],ARGV[5]) == 1 then
  redis.call('HINCRBY',KEYS[4],'score:'..ARGV[6],1)
  for i=7,#ARGV do redis.call('HINCRBY',KEYS[4],ARGV[i],1) end
  redis.call('EXPIRE',KEYS[3],691200)
  redis.call('EXPIRE',KEYS[4],691200)
 end
end
redis.call('SET',KEYS[1],ARGV[2],'EX',691200)
return 1`;
async function polderhopCommit(key, board, previous, next, score, member, finish) {
 const prefix=key.split(':').slice(0,3).join(':')+':';
 if(!/^polderhop:flight:\d{4}-\d{2}-\d{2}:(daily|practice):[a-f0-9]{64}$/.test(key) ||
    board!==prefix+'board')throw Error('KV_INVALID_COMMAND');
 const fields=finish?finish.choices.map((id,i)=>i+'-'+id):[];
 const args=['EVAL',gameCommit,'4',key,board,prefix+'all',prefix+'counts',previous||'',next,String(score??''),member||'',finish?.player||'',String(finish?.score??''),...fields];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
}
module.exports.polderhopCommit=polderhopCommit;
