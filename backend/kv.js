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
 if(/^polderhop:/.test(args[1]) && ['GET','SET','GETDEL','DEL','ZSCORE','ZRANGE','ZCOUNT','ZCARD','HGETALL'].includes(args[0]))return args;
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
// The all-scores set is also the leaderboard. A name is never part of its key.
const gameCommit = `
if (redis.call('GET',KEYS[1]) or '') ~= ARGV[1] then return 0 end
if ARGV[3] ~= '' and redis.call('ZADD',KEYS[2],'NX',ARGV[4],ARGV[3]) == 1 then
 redis.call('HINCRBY',KEYS[3],'score:'..ARGV[4],1)
 for i=5,#ARGV do redis.call('HINCRBY',KEYS[3],ARGV[i],1) end
 redis.call('EXPIRE',KEYS[2],691200)
 redis.call('EXPIRE',KEYS[3],691200)
end
redis.call('SET',KEYS[1],ARGV[2],'EX',691200)
return 1`;
async function polderhopCommit(key, previous, next, finish) {
 const prefix=key.split(':').slice(0,3).join(':')+':';
 if(!/^polderhop:flight:\d{4}-\d{2}-\d{2}:(daily|practice):[a-f0-9]{64}$/.test(key))throw Error('KV_INVALID_COMMAND');
 const fields=finish?finish.choices.map((id,i)=>i+'-'+id):[];
 const args=['EVAL',gameCommit,'3',key,prefix+'all',prefix+'counts',previous||'',next,finish?.player||'',String(finish?.score??''),...fields];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
}
module.exports.polderhopCommit=polderhopCommit;

// Reserve the display name and update the passkey counter in the same transaction.
const profileCommit = `
if (redis.call('GET',KEYS[1]) or '') ~= ARGV[1] then return 0 end
if ARGV[2] == '' then
 redis.call('DEL',KEYS[1],KEYS[2])
else
 if ARGV[1] == '' and redis.call('EXISTS',KEYS[2]) == 1 then return 0 end
 redis.call('SET',KEYS[1],ARGV[2])
 redis.call('SET',KEYS[2],KEYS[1])
end
return 1`;
module.exports.polderhopProfile = async (id,name,previous,next)=>{
 if(![id,name].every(v=>/^[a-f0-9]{64}$/.test(v)))throw Error('KV_INVALID_COMMAND');
 const args=['EVAL',profileCommit,'2','polderhop:profile:'+id,'polderhop:name:'+name,previous||'',next||''];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
};
