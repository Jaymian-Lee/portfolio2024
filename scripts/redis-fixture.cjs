const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:net');
const {once}=require('node:events');
const {kvCommand,kvPipeline,closeKv,isKvConfigured}=require('../backend/kv');
const b=s=>Buffer.from(s);
function encode(v){if(v===null)return b('$-1\r\n');if(Array.isArray(v))return Buffer.concat([b('*'+v.length+'\r\n'),...v.map(encode)]);if(typeof v==='number')return b(':'+v+'\r\n');const bytes=b(v);return Buffer.concat([b('$'+bytes.length+'\r\n'),bytes,b('\r\n')]);}
function parse(input){const end=input.indexOf('\r\n');if(end<0)return;const n=Number(input.toString('utf8',1,end));let i=end+2;const args=[];for(let j=0;j<n;j++){const e=input.indexOf('\r\n',i);if(e<0)return;const size=Number(input.toString('utf8',i+1,e));if(input.length<e+2+size+2)return;args.push(input.toString('utf8',e+2,e+2+size));i=e+2+size+2;}return [args,i];}
test('node-redis transport and explicit REST fallback, with no external service',async t=>{
 const data=new Map(),ttl=new Map(),received=[];
 const server=createServer(socket=>{let input=Buffer.alloc(0);socket.on('data',chunk=>{
  input=Buffer.concat([input,chunk]);for(;;){const next=parse(input);if(!next)break;const [args,size]=next;input=input.subarray(size);const [op0,key,...rest]=args;const op=op0.toUpperCase();received.push(op);
  let result;switch(op){
   case 'CLIENT': case 'AUTH': case 'SELECT': socket.write('+OK\r\n');continue;
   case 'SET': data.set(key,rest[0]);if(rest[1]==='EX')ttl.set(key,Number(rest[2]));socket.write('+OK\r\n');continue;
   case 'GET': result=data.get(key)??null;break;
   case 'TTL': result=ttl.get(key)??-1;break;
   case 'HSET':{const map=data.get(key)??new Map();const old=map.has(rest[0]);map.set(rest[0],rest[1]);data.set(key,map);result=old?0:1;break;}
   case 'HGET':result=data.get(key)?.get(rest[0])??null;break;
   case 'HGETALL':result=[...(data.get(key)??new Map()).entries()].flat();break;
   case 'HMGET':result=rest.map(k=>data.get(key)?.get(k)??null);break;
   case 'ZADD':{const map=data.get(key)??new Map();map.set(rest[1],rest[0]);data.set(key,map);result=1;break;}
   case 'ZSCORE':result=data.get(key)?.get(rest[0])??null;break;
   case 'ZRANGE':result=[...(data.get(key)??new Map()).entries()].sort((a,b)=>Number(a[1])-Number(b[1])).flat();break;
   case 'LPUSH':{const list=data.get(key)??[];list.unshift(rest[0]);data.set(key,list);result=list.length;break;}
   case 'LTRIM':data.set(key,(data.get(key)??[]).slice(Number(rest[0]),Number(rest[1])+1));socket.write('+OK\r\n');continue;
   case 'LRANGE':result=(data.get(key)??[]).slice(Number(rest[0]),Number(rest[1])+1);break;
   default:socket.write('-ERR unexpected command\r\n');continue;
  }socket.write(encode(result));}
 });});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{await closeKv();if(server.listening)await new Promise(r=>server.close(r));});
 process.env.KV_BACKEND='redis';process.env.REDIS_URL='redis://127.0.0.1:'+server.address().port;
 assert(isKvConfigured());assert.equal(await kvCommand(['GET','stream:missing']),null);
 const value=JSON.stringify({name:'Å / # 😀',text:'line\nnext'});
 await kvCommand(['SET','stream:state',value,'EX','90']);assert.equal(await kvCommand(['GET','stream:state']),value);assert.equal(await kvCommand(['TTL','stream:state']),90);
 await kvCommand(['HSET','wordlee:names:fixture','a',value]);assert.equal(await kvCommand(['HGET','wordlee:names:fixture','a']),value);assert.deepEqual(await kvCommand(['HGETALL','wordlee:names:fixture']),['a',value]);assert.deepEqual(await kvCommand(['HMGET','wordlee:names:fixture','a','none']),[value,null]);
 await kvCommand(['ZADD','wordlee:lb:fixture','10000000000123','a']);await kvCommand(['ZADD','wordlee:lb:fixture','20000000000123','b']);assert.equal(await kvCommand(['ZSCORE','wordlee:lb:fixture','a']),'10000000000123');assert.deepEqual(await kvCommand(['ZRANGE','wordlee:lb:fixture','0','-1','WITHSCORES']),['a','10000000000123','b','20000000000123']);
 assert.deepEqual(await kvPipeline([['LPUSH','stream:messages:v1','one'],['LPUSH','stream:messages:v1','two'],['LTRIM','stream:messages:v1','0','0']]),[1,2,'OK']);assert.deepEqual(await kvCommand(['LRANGE','stream:messages:v1','0','499']),['two']);
 await assert.rejects(kvCommand(['FLUSHALL','stream:state']),/KV_INVALID_COMMAND/);await assert.rejects(kvCommand(['GET','other:data']),/KV_INVALID_COMMAND/);
 const call=async(handler,method,query={},body={})=>{let result;const res={setHeader(){},status(code){this.code=code;return this;},json(payload){result={status:this.code,payload};return this;}};await handler({method,query,body},res);return result;};
 const leaderboard=require('../backend/wordlee/leaderboard'),history=require('../backend/wordlee/history'),players=require('../backend/wordlee/players');
 const game=require('../backend/wordlee/game'),dateKey='2026-12-20',name='Synthetic fixture';
 const score=await call(leaderboard,'POST',{}, {name,dateKey,language:'nl',durationMs:2000,guesses:[game.getDailyWord('nl',dateKey)]});assert.equal(score.status,200);assert.equal(score.payload.entries[0].name,name);
 assert.equal((await call(leaderboard,'GET',{date:dateKey,language:'nl'})).payload.entries[0].durationMs,2000);
 assert.equal((await call(history,'GET',{name,language:'nl'})).payload.records[0].dateKey,dateKey);
 assert.deepEqual((await call(players,'GET',{language:'nl',q:'fixture'})).payload.players,[name]);
 delete process.env.YOUTUBE_API_KEY;
 const ingest=require('../backend/stream/chat/ingest'),messages=require('../backend/stream/chat/messages');
 assert.equal((await call(ingest,'POST',{}, {platform:'twitch',author:'fixture',text:'hello / 😀',timestamp:Date.now()})).status,200);
 const chat=await call(messages,'GET',{platforms:'twitch'});assert.equal(chat.status,200);assert.equal(chat.payload.messages[0].text,'hello / 😀');
 const fetchOrig=global.fetch; t.after(()=>{global.fetch=fetchOrig;delete process.env.KV_BACKEND;delete process.env.REDIS_URL;delete process.env.KV_REST_API_URL;delete process.env.KV_REST_API_TOKEN;});
 process.env.KV_REST_API_URL='https://example.invalid';process.env.KV_REST_API_TOKEN='test';let calls=[];global.fetch=async (url,opts)=>{calls.push([url,opts]);return Response.json(url.endsWith('/pipeline')?[{result:1},{result:'OK'}]:{result:value});};
 assert.equal(await kvCommand(['GET','stream:state']),value);assert.equal(calls.length,0);
 process.env.KV_BACKEND='upstash';assert.equal(await kvCommand(['HGET','wordlee:fixture',value]),value);assert.ok(calls[0][0].endsWith(encodeURIComponent(value)));assert.deepEqual(await kvPipeline([['LPUSH','stream:fixture',value],['LTRIM','stream:fixture','0','0']]),[1,'OK']);
 delete process.env.KV_BACKEND;assert.equal(isKvConfigured(),false);await assert.rejects(kvCommand(['GET','stream:state']),/KV_NOT_CONFIGURED/);assert.equal((await call(history,'GET',{name,language:'nl'})).status,503);assert.equal((await call(players,'GET',{language:'nl'})).status,503);assert.equal((await call(leaderboard,'GET',{date:dateKey})).status,503);
 process.env.KV_BACKEND='redis';await closeKv();await new Promise(r=>server.close(r));await assert.rejects(kvCommand(['GET','stream:state']),/KV_UNAVAILABLE/);assert.equal(calls.length,2);
});
