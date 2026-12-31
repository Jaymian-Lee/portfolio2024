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
const lifetime = 'polderhop:alltime';
// Index the absolute, deduplicated account total, including linked guest days.
// Old mixed practice/daily wallets become eligible after splitFlights runs.
const indexTotal = `
local function indexTotal(key,member,raw)
 if raw and string.sub(member,1,1)=='a' then
  local p=cjson.decode(raw)
  local s=p.pilotStats
  if p.dailyOnly and s and (s.days or 0)>0 then
   redis.call('ZADD',key,s.points or 0,member)
  end
 end
end
`;
// One incremental migration, off the gameplay path. Read current values
// inside each script so a concurrent landing or deletion always wins.
let indexing;
module.exports.ensurePolderhopTotals = function () {
 if (!indexing) indexing = backfillTotals().catch(err=>{indexing=undefined;throw err;});
 return indexing;
};
async function backfillTotals() {
 const ready=lifetime+':ready';
 if(await kvCommand(['GET',ready]))return;
 const send=async args=>backend()==='upstash'?(await rest([args],true))[0]:(await client()).sendCommand(args);
 const script=indexTotal+`
 for i=2,#KEYS,2 do
  if redis.call('EXISTS',KEYS[i+1])==1 then
   indexTotal(KEYS[1],ARGV[i/2],redis.call('GET',KEYS[i]))
  end
 end
 return 1`;
 let cursor='0';
 do {
  const [next,keys]=await send(['SCAN',cursor,'MATCH','polderhop:purse:a*','COUNT','100']);
  const ids=keys.filter(k=>/^polderhop:purse:a[a-f0-9]{64}$/.test(k)).map(k=>k.split(':')[2]);
  const pairs=ids.flatMap(id=>['polderhop:purse:'+id,'polderhop:profile:'+id.slice(1)]);
  if(ids.length)await send(['EVAL',script,String(pairs.length+1),lifetime,...pairs,...ids]);
  cursor=String(next);
 } while(cursor!=='0');
 await kvCommand(['SET',ready,'1']);
}
// The all-scores set is also the leaderboard. A name is never part of its key.
// KEYS 1..3 = flight, day rank, answer counts, 4..6 = wallet, guest wallet, week rank.
// ARGV 1..6 come from purseArgs. ARGV 7 is the daily closing time, in seconds.
// Compare both balances before a guest transfer. A landing, its day score,
// its weekly total and its coins must either all be committed or all retry.
const purseCheck = `
if KEYS[4] ~= '' then
 if (redis.call('GET',KEYS[4]) or '') ~= ARGV[1] then return 0 end
 if KEYS[5] ~= '' and (redis.call('GET',KEYS[5]) or '') ~= ARGV[2] then return 0 end
end
`;
const purseWrite = indexTotal + `
if KEYS[4] ~= '' then
 redis.call('SET',KEYS[4],ARGV[3])
 indexTotal(KEYS[#KEYS],ARGV[4],ARGV[3])
 if string.sub(ARGV[4],1,1)=='g' then redis.call('EXPIRE',KEYS[4],31536000) end
 if KEYS[5] ~= '' then
  redis.call('DEL',KEYS[5])
  redis.call('ZREM',KEYS[6],ARGV[5])
 end
 if ARGV[6] ~= '' then
  redis.call('ZADD',KEYS[6],ARGV[6],ARGV[4])
  redis.call('EXPIRE',KEYS[6],32227200)
 end
end
return 1`;
const gameCommit = purseCheck + `
if ARGV[7] ~= '' and tonumber(redis.call('TIME')[1]) >= tonumber(ARGV[7]) then return -1 end
if (redis.call('GET',KEYS[1]) or '') ~= ARGV[8] then return 0 end
if ARGV[10] ~= '' and redis.call('ZADD',KEYS[2],'NX',ARGV[11],ARGV[10]) == 1 then
 redis.call('HINCRBY',KEYS[3],'score:'..ARGV[11],1)
 for i=12,#ARGV do redis.call('HINCRBY',KEYS[3],ARGV[i],1) end
 redis.call('EXPIRE',KEYS[2],691200)
 redis.call('EXPIRE',KEYS[3],691200)
 -- Keep only the winning score beyond the eight-day public ranking.
 redis.call('SET',KEYS[7],redis.call('ZRANGE',KEYS[2],-1,-1,'WITHSCORES')[2],'EX',32227200)
end
redis.call('SET',KEYS[1],ARGV[9],'EX',691200)
` + purseWrite;
function purseArgs(p) {
 if(!p)return Array(9).fill('');
 if(!/^[ag][a-f0-9]{64}$/.test(p.id)|| (p.guest&&!/^g[a-f0-9]{64}$/.test(p.guest))||!/^\d{4}-\d{2}-\d{2}$/.test(p.week))throw Error('KV_INVALID_COMMAND');
 return ['polderhop:purse:'+p.id,p.guest?'polderhop:purse:'+p.guest:'','polderhop:week:'+p.week,
 p.before||'',p.other||'',p.next,p.id,p.guest||'',String(p.score??'')];
}
module.exports.polderhopSave=async (p)=>{
 const wallet=purseArgs(p);
 const args=['EVAL',purseCheck+purseWrite,'7','','','',...wallet.slice(0,3),lifetime,...wallet.slice(3)];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
};
async function polderhopCommit(key, previous, next, finish, purse) {
 const prefix=key.split(':').slice(0,3).join(':')+':';
 if(!/^polderhop:flight:\d{4}-\d{2}-\d{2}:(daily|practice):[a-f0-9]{64}$/.test(key))throw Error('KV_INVALID_COMMAND');
 const fields=finish?finish.choices.map((id,i)=>i+'-'+id):[];
 const wallet=purseArgs(purse);
 const args=['EVAL',gameCommit,'8',key,prefix+'all',prefix+'counts',...wallet.slice(0,3),prefix+'best',lifetime,
 ...wallet.slice(3),String(finish?.closesAt??''),previous||'',next,finish?.player||'',String(finish?.score??''),...fields];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
}
module.exports.polderhopCommit=polderhopCommit;

// Reserve the display name and update the passkey counter in the same transaction.
const profileCommit = `
if (redis.call('GET',KEYS[1]) or '') ~= ARGV[1] then return 0 end
if ARGV[1] ~= '' and redis.call('GET',KEYS[2]) ~= KEYS[1] then return 0 end
if ARGV[2] == '' then
 redis.call('DEL',KEYS[1],KEYS[2],KEYS[3])
 redis.call('ZREM',KEYS[4],ARGV[3])
else
 if ARGV[1] == '' and redis.call('EXISTS',KEYS[2]) == 1 then return 0 end
 redis.call('SET',KEYS[1],ARGV[2])
 redis.call('SET',KEYS[2],KEYS[1])
end
return 1`;
module.exports.polderhopProfile = async (id,name,previous,next)=>{
 if(![id,name].every(v=>/^[a-f0-9]{64}$/.test(v)))throw Error('KV_INVALID_COMMAND');
 const args=['EVAL',profileCommit,'4','polderhop:profile:'+id,'polderhop:name:'+name,'polderhop:purse:a'+id,lifetime,previous||'',next||'','a'+id];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
};

 // Single persistent namespace for email accounts, Google aliases and existing
 // passkeys. The name AND account ownership are committed atomically.
const claimName = `
local current=redis.call('GET',KEYS[1])
if ARGV[1]=='release' then
 if current==ARGV[4] and ARGV[4]~='' then return redis.call('DEL',KEYS[1]) end
 return 0
end
local assigned=redis.call('GET',KEYS[3])
if assigned and assigned~=KEYS[1] then return 0 end
if current and current~=KEYS[2] and (ARGV[4]=='' or current~=ARGV[4]) then return 0 end
if ARGV[4]~='' and current~=ARGV[4] and current~=KEYS[2] then return 0 end
redis.call('SET',KEYS[1],KEYS[2])
redis.call('SET',KEYS[3],KEYS[1])
redis.call('SET',KEYS[4],ARGV[2])
redis.call('SET',KEYS[2],ARGV[3])
return 1
`;
module.exports.polderhopName=async (action,name,id,display,token='')=>{
 if(!['claim','release'].includes(action)||!(/^[a-f0-9]{64}$/.test(name))||
    (action==='claim'&&!(/^[a-f0-9]{64}$/.test(id)))||
    (token&&!(/^pending:[a-f0-9]{64}$/.test(token)))||
    (action==='release'&&!token))throw Error('KV_INVALID_COMMAND');
 const args=['EVAL',claimName,'4','polderhop:name:'+name,'polderhop:profile:'+id,
   'polderhop:claimed:'+id,'polderhop:pilotname:'+id,action,display,JSON.stringify({name:display,provider:'supabase'}),token];
 if(backend()==='upstash')return (await rest([args],true))[0];
 return (await client()).sendCommand(args);
};
