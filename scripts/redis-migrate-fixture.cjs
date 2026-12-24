'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');
const {snapshot,compare,report,backup,load,importEmpty,connect}=require('./redis-migrate.cjs');
const B=x=>Buffer.isBuffer(x)?x:Buffer.from(String(x));const key=x=>B(x).toString('base64');
class Mock{
 constructor(){this.rows=new Map();}
 put(k,type,value,expiresAt=null){this.rows.set(key(k),{type,value,expiresAt});}
 async sendCommand(args){
  const [op,k,...v]=args;const row=this.rows.get(key(k));switch(op){
   case 'SCAN':return [B('0'),[...this.rows.keys()].map(x=>Buffer.from(x,'base64')).filter(x=>x.toString().startsWith(String(args[3]).slice(0,-1)))];
   case 'DBSIZE':return this.rows.size;
   case 'TYPE':return row?.type||'none';
   case 'PTTL':return row?row.expiresAt===null?-1:Math.max(0,row.expiresAt-Date.now()):-2;
   case 'GET':return row?.value??null;
   case 'HGETALL':case 'ZRANGE':return row?.value.flat()??[];
   case 'LRANGE':return row?.value??[];
   case 'SET':this.put(k,'string',B(v[0]));return 'OK';
   case 'HSET':case 'ZADD':{let r=row??{type:op==='HSET'?'hash':'zset',value:[],expiresAt:null};for(let i=0;i<v.length;i+=2)r.value.push(op==='HSET'?[B(v[i]),B(v[i+1])]:[B(v[i+1]),B(v[i])]);this.rows.set(key(k),r);return r.value.length;}
   case 'RPUSH':this.put(k,'list',[...(row?.value??[]),...v.map(B)],row?.expiresAt);return this.rows.get(key(k)).value.length;
   case 'PEXPIREAT':row.expiresAt=Number(v[0]);return 1;
   default:throw Error('unexpected command');
  }
 }
}
test('exact binary hash/zset/list/string, TTL, backup tamper detection and empty guard',async t=>{
 const s=new Mock(),target=new Mock(),bytes=Buffer.from([0,255,1,128,10]);
 s.put('wordlee:names:fixture','hash',[[B('key'),bytes],[B('collision'),B('unicode 😀')]]);
 s.put('wordlee:lb:fixture','zset',[[B('member'),B('10000000000123')],[bytes,B('99999999999999')]]);
 s.put('stream:messages:v1','list',[B('1'),bytes,B('1')]);
 s.put('stream:fixture','string',bytes,Date.now()+60000);
 const a=await snapshot(s);assert.deepEqual(report(a).counts,{wordlee:{hash:1,zset:1},stream:{list:1,string:1}});
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'redis-snapshot-fixture-'));await fs.chmod(dir,0o700);t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const file=path.join(dir,'snapshot.json');await backup(file,a);assert.equal((await fs.stat(file)).mode&0o777,0o600);compare(a,await load(file));await assert.rejects(backup(file,a));
 await importEmpty(target,a);compare(a,await snapshot(target));assert.deepEqual(target.rows.get(key('stream:fixture')).value,bytes);
 assert.deepEqual(target.rows.get(key('stream:messages:v1')).value,[B('1'),bytes,B('1')]);
 await assert.rejects(importEmpty(target,a),/TARGET_NOT_EMPTY/);
 target.rows.get(key('stream:fixture')).expiresAt=null;await assert.rejects(async()=>compare(a,await snapshot(target)),/TTL_MISMATCH/);
 const corrupted=JSON.parse(await fs.readFile(file,'utf8'));corrupted.payload.rows[0].value='QQ==';await fs.writeFile(file,JSON.stringify(corrupted));await assert.rejects(load(file),/INVALID_SNAPSHOT/);
 s.put('wordlee:unexpected','string',B('no'));await assert.rejects(snapshot(s),/UNEXPECTED_TYPE_OR_NAMESPACE/);
});
test('maintained native client returns raw binary RESP bulk strings',async t=>{
 const {createServer}=require('node:net');const {once}=require('node:events');
 let seen=0;const server=createServer(socket=>{let buf=Buffer.alloc(0);socket.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk]);for(;;){let e=buf.indexOf('\r\n');if(e<0)return;const n=Number(buf.toString('ascii',1,e));let pos=e+2;const args=[];for(let i=0;i<n;i++){e=buf.indexOf('\r\n',pos);if(e<0)return;const len=Number(buf.toString('ascii',pos+1,e));if(buf.length<e+2+len+2)return;args.push(buf.subarray(e+2,e+2+len));pos=e+2+len+2;}buf=buf.subarray(pos);
   if(String(args[0])==='GET'){seen++;socket.write(Buffer.concat([Buffer.from('$4\r\n'),Buffer.from([0,255,128,10]),Buffer.from('\r\n')]));}
   else socket.write('+OK\r\n');
  }
 });});server.listen(0,'127.0.0.1');await once(server,'listening');
 const client=await connect(new URL('redis://127.0.0.1:'+server.address().port));
 t.after(async()=>{client.destroy();await new Promise(r=>server.close(r));});
 const result=await client.sendCommand(['GET','stream:binary']);assert(Buffer.isBuffer(result));assert.deepEqual(result,Buffer.from([0,255,128,10]));assert.equal(seen,1);
});
