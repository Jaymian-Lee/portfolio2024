'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const http=require('node:http');
const {createServer}=require('../deployment/server.cjs');
test('Polderhop host serves the game, only its own API/assets, and preserves the portfolio',async t=>{
  const build=await fs.mkdtemp(path.join(os.tmpdir(),'polderhop-host-'));
  await fs.mkdir(path.join(build,'polderhop'));
  for(const [f,v] of Object.entries({'404.html':'NOT FOUND','index.html':'PORTFOLIO','polderhop/index.html':'POLDERHOP','polderhop/app.js':'game','polderhop/frog.svg':'frog'})) await fs.writeFile(path.join(build,f),v);
  const server=await createServer({build,dispatch:async(req,res)=>res.status(200).json({route:req.query.path})});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.close();await fs.rm(build,{recursive:true,force:true});});
  function get(url,host='polderhop.jaymian-lee.nl',method='GET'){
    return new Promise((resolve,reject)=>{let r=http.request({hostname:'127.0.0.1',port:server.address().port,path:url,method,headers:{Host:host}},res=>{let b='';res.on('data',x=>b+=x);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:b}));});r.on('error',reject);r.end();});
  }
  assert.equal((await get('/')).body,'POLDERHOP');
  assert.equal((await get('/','www.jaymian-lee.nl')).body,'PORTFOLIO');
  assert.equal((await get('/polderhop/app.js')).body,'game');
  assert.equal((await get('/polderhop/frog.svg')).body,'frog');
  assert.equal((await get('/polderhop/?x=1')).headers.location,'/?x=1');
  assert.equal((await get('/api/polderhop','polderhop.jaymian-lee.nl','POST')).body,'{"route":"polderhop"}');
  assert.equal((await get('/api/polderhop/account','polderhop.jaymian-lee.nl','POST')).body,'{"route":"polderhop/account"}');
  assert.equal((await get('/api?path=chat')).status,404);
  assert.equal((await get('/api/wordlee/players')).status,404);
  assert.equal((await get('/polderhop/%2e%2e/index.html')).status,404);
  assert.equal((await get('/nl/lab?x=1')).headers.location,'https://www.jaymian-lee.nl/nl/lab?x=1');
  assert.equal((await get('/robots.txt')).status,200);
  assert.equal((await get('/api/health','www.jaymian-lee.nl')).status,200);
  assert.equal((await get('/','polderhop.jaymian-lee.nl','HEAD')).body,'');
});
