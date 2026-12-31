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
  await fs.writeFile(path.join(build,'polderhop/sitemap.xml'),'GAME SITEMAP');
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
  for (const host of ['www.jaymian-lee.nl', 'jaymian-lee.nl']) {
    for (const url of ['/polderhop', '/polderhop/', '/polderhop/index.html', '/nl/polderhop/', '/Polderhop', '/polderhop//']) {
      const response = await get(url + '?lab=en&via=a%2Fb', host);
      assert.equal(response.status, 308);
      assert.equal(response.headers.location, 'https://polderhop.jaymian-lee.nl/?lab=en&via=a%2Fb');
      assert.equal(response.body, '');
    }
    assert.equal((await get('/polderhop/',host,'HEAD')).headers.location,'https://polderhop.jaymian-lee.nl/');
    for (const doc of ['privacy', 'bronnen']) {
      const path = '/polderhop/' + doc + '.html';
      assert.equal((await get(path,host)).headers.location,'https://polderhop.jaymian-lee.nl'+path);
    }
  }
  assert.equal((await get('/polderhop/index.html?lab=en')).headers.location,'/?lab=en');
  assert.equal((await get('/polderhop/app.js','www.jaymian-lee.nl')).body,'game');
  assert.equal((await get('/polderhop/','localhost')).body,'POLDERHOP');
  assert.equal((await get('/sitemap.xml')).body,'GAME SITEMAP');
  assert.match((await get('/robots.txt')).body,/Sitemap: https:\/\/polderhop\.jaymian-lee\.nl\/sitemap\.xml/);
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

test('Polderhop versioned builds negotiate compression and immutable caching only for hashed assets', async t=>{
  const build=await fs.mkdtemp(path.join(os.tmpdir(),'polderhop-bundle-'));
  await fs.mkdir(path.join(build,'polderhop'));
  const asset='polderhop/game-1234567890abcdef.js';
  for(const [name,value] of Object.entries({'404.html':'NOT FOUND','polderhop/index.html':'home','polderhop/index.html.br':'encoded home',[asset]:'plain',[asset+'.br']:'compressed'}))
    await fs.writeFile(path.join(build,name),value);
  const server=await createServer({build,dispatch:()=>{}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.close();await fs.rm(build,{recursive:true,force:true})});
  function read(url,encoding,extra={}){
    return new Promise((resolve,reject)=>{
      http.get({hostname:'127.0.0.1',port:server.address().port,path:url,headers:{Host:'polderhop.jaymian-lee.nl','Accept-Encoding':encoding,...extra}},res=>{
        let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve({body,headers:res.headers,status:res.statusCode}));
      }).on('error',reject);
    });
  }
  const br=await read('/'+asset,'gzip, br');
  assert.equal(br.body,'compressed');
  assert.equal(br.headers['content-encoding'],'br');
  assert.equal(br.headers.vary,'Accept-Encoding');
  assert.match(br.headers['content-type'],/javascript/);
  assert.match(br.headers['cache-control'],/immutable/);
  assert.equal((await read('/'+asset,'br;q=0, gzip')).body,'plain');
  assert.equal((await read('/'+asset,'br',{Range:'bytes=0-1'})).body,'pl');
  assert.equal((await read('/'+asset,'br',{'If-None-Match':br.headers.etag})).status,304);
  const home = await read('/','br');
  assert.equal(home.body,'encoded home');
  assert.equal(home.headers['content-encoding'],'br');
  assert.match(home.headers['content-type'],/^text\/html/);
  assert.doesNotMatch(home.headers['cache-control'],/immutable/);
  assert.equal((await read('/','br;q=0')).body,'home');
  assert.equal((await read('/','br',{'If-None-Match':home.headers.etag})).status,304);
  assert.equal((await read('/','br',{Range:'bytes=0-1'})).body,'ho');
});
