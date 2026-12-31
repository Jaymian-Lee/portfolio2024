'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const account = require('../backend/polderhop/account');
const { randomUUID } = require('node:crypto');

test('Polderhop account signup, two browser sessions, refresh, logout and denied cross-origin', async t => {
  const records = new Map();
  t.mock.method(require('../backend/kv'), 'kvCommand', async ([op,key,val,flag])=>{
    if(op==='SET'){
      if(flag==='NX' && records.has(key))return null;
      records.set(key,val);return 'OK';
    }
    const value=records.get(key);
    if(op==='GETDEL')records.delete(key);
    return value;
  });
  t.mock.method(require('../backend/kv'),'polderhopName',async(action,key,id,display,token)=>{
    const name='polderhop:name:'+key,owner='polderhop:profile:'+id,assignment='polderhop:claimed:'+id;
    const current=records.get(name);
    if(action==='release'){if(current!==token)return 0;records.delete(name);return 1;}
    if(records.has(assignment)&&records.get(assignment)!==name)return 0;
    if(current&&current!==owner&&current!==token)return 0;
    if(token&&current!==token&&current!==owner)return 0;
    records.set(name,owner); records.set(assignment,name);
    records.set('polderhop:pilotname:'+id,display);
    records.set(owner,JSON.stringify({name:display,provider:'supabase'}));
    return 1;
  });
  const googleUser={id:randomUUID(),email:'pilot@example.org',user_metadata:{full_name:'Private Name'},identities:[{provider:'google'}]};
  let expectedNonce, checks = 0;
  const identities = new Map(), sessions = new Map(), tokens = new Map();
  function issue(user) {
    const access_token = randomUUID(), refresh_token = randomUUID();
    sessions.set(access_token, user);
    tokens.set(refresh_token, user);
    return { access_token, refresh_token, expires_in: 3600, user };
  }
  const fixture = http.createServer(async (req, res) => {
    let buf = '';
    for await (const chunk of req) buf += chunk;
    const body = buf ? JSON.parse(buf) : {};
    const reply = (status, data) => { res.writeHead(status, {'Content-Type':'application/json'}); res.end(JSON.stringify(data)); };
    if (req.url === '/health') return reply(200,{status:'ok'});
    if (req.url === '/signup') {
      if (identities.has(body.email)) return reply(422, {});
      const u = { id: randomUUID(), email: body.email, user_metadata: body.data };
      identities.set(body.email, { user: u, password: body.password });
      return reply(200, issue(u));
    }
    if(req.url==='/token?grant_type=id_token'){
      if(body.provider!=='google'||require('node:crypto').createHash('sha256').update(body.nonce).digest('hex')!==expectedNonce)
        return reply(400,{});
      if(body.id_token==='new.google.token')return reply(200,issue(googleUser));
      if(body.id_token==='old.google.token')return reply(200,issue({...identities.get('polderhop@example.com').user,identities:[{provider:'google'},{provider:'email'}]}));
      return reply(400,{});
    }
    if (req.url === '/token?grant_type=password') {
      const match = identities.get(body.email);
      return match?.password === body.password ? reply(200, issue(match.user)) : reply(400,{});
    }
    if (req.url === '/token?grant_type=refresh_token') {
      const u = tokens.get(body.refresh_token);
      if (!u) return reply(400,{});
      tokens.delete(body.refresh_token);
      return reply(200,issue(u));
    }
    const token = req.headers.authorization?.replace('Bearer ','');
    if (!sessions.has(token)) return reply(401,{});
    if (req.url === '/user') {
      checks++;
      return reply(200,sessions.get(token));
    }
    if (req.url === '/logout?scope=local') { sessions.delete(token); return reply(204,null); }
    return reply(404,{});
  });
  await new Promise(resolve => fixture.listen(0,'127.0.0.1',resolve));
  const prior = process.env.POLDERHOP_AUTH_URL, nodeEnv = process.env.NODE_ENV;
  process.env.POLDERHOP_AUTH_URL = 'http://127.0.0.1:' + fixture.address().port;
  process.env.NODE_ENV = 'production';
  t.after(() => { fixture.close(); if(prior===undefined)delete process.env.POLDERHOP_AUTH_URL;else process.env.POLDERHOP_AUTH_URL=prior; if(nodeEnv===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=nodeEnv; });

  const defaultHeaders = {'content-type':'application/json','x-polderhop':'1','sec-fetch-site':'same-origin',origin:'https://www.jaymian-lee.nl',host:'www.jaymian-lee.nl'};
  function resMock() {
    return { headers:{}, code:200, body:undefined, setHeader(k,v){this.headers[k]=v;},getHeader(k){return this.headers[k];},status(n){this.code=n;return this;},json(v){this.body=v;return this;} };
  }
  function jar(res) { return (res.headers['Set-Cookie'] || []).map(x=>x.split(';')[0]).join('; '); }
  async function call(body, cookie='', headers={}) {
    const req = {method:'POST',headers:{...defaultHeaders,cookie,...headers},body,socket:{remoteAddress:'127.0.0.1'}};
    const res = resMock(); await account(req,res); return {res,req};
  }
  const guest = await call({action:'status'});
  assert.deepEqual(guest.res.body,{user:null});
  const input = {action:'register', username:'Piloot_27',email:'polderhop@example.com',password:'EenTestWachtwoord!27'};
  assert.equal((await call(input,'',{origin:'https://evil.example'})).res.code,403);
  assert.equal((await call({...input,password:'kort'})).res.code,400);
  const a = await call(input);
  assert.equal(a.res.code,200);
  assert.deepEqual(a.res.body,{user:{username:'Piloot_27',email:'polderhop@example.com'}});
  assert.ok(a.res.headers['Set-Cookie'].every(c=>['Secure','HttpOnly','SameSite=Strict','Path=/api/polderhop'].every(flag=>c.includes(flag))));
  assert.ok(!JSON.stringify(a.res.body).includes('token'));
  assert.ok(!jar(a.res).includes(input.password));
  assert.equal((await call(input)).res.code,409);
  assert.equal((await call({...input,email:'duplicate@example.org',username:'piloot_27'})).res.code,409);
  assert.equal((await call({...input,email:'nfkc@example.org',username:'Ｐｉｌｏｏｔ_２７'})).res.code,409);
  const race=await Promise.all([call({...input,email:'race1@example.org',username:'RacePiloot'}),call({...input,email:'race2@example.org',username:'racepiloot'})]);
  assert.deepEqual(race.map(r=>r.res.code).sort(),[200,409]);
  assert.equal((await call({action:'login',email:input.email,password:'incorrect'})).res.code,400);
  const b = await call({action:'login',email:input.email,password:input.password});
  assert.equal(b.res.code,200);
  const aa = await call({action:'status'},jar(a.res));
  const bb = await call({action:'status'},jar(b.res));
  assert.deepEqual(aa.res.body,bb.res.body);
  const before = checks;
  const [hint, submit] = await Promise.all([
    account.resolveSession(aa.req,resMock(),true),
    account.resolveSession(aa.req,resMock()),
    account.resolveSession(bb.req,resMock()),
  ]);
  assert.equal(checks, before + 2);
  assert.equal(hint.user.id, submit.user.id);
  const aIdentity = await account.resolveSession(aa.req,resMock());
  assert.equal(checks, before + 3);
  const bIdentity = await account.resolveSession(bb.req,resMock());
  assert.equal(account.playerId(aIdentity.user.id),account.playerId(bIdentity.user.id));
  const stranger = await call({...input,email:'other@example.com',username:'AnderePiloot'});
  const c = await call({action:'status'},jar(stranger.res));
  const cIdentity = await account.resolveSession(c.req,resMock());
  assert.notEqual(account.playerId(aIdentity.user.id),account.playerId(cIdentity.user.id));
  assert.equal((await call({action:'status'},'ph_access=forged-token')).res.body.user,null);
  assert.equal((await call({action:'status'},jar(a.res),'')).res.code,200);
  const refreshCookie = jar(a.res).split('; ').find(x=>x.startsWith('ph_refresh='));
  const rotated = await call({action:'status'},refreshCookie);
  assert.equal(rotated.res.code,200);
  assert.equal(rotated.res.body.user.username,'Piloot_27');
  assert.ok(jar(rotated.res).includes('ph_access='));
  const logout = await call({action:'logout'},jar(rotated.res));
  assert.equal(logout.res.code,200);
  assert.deepEqual(logout.res.body,{user:null});
  assert.ok(logout.res.headers['Set-Cookie'].every(c=>c.includes('Max-Age=0')));
  assert.equal((await call({action:'status'},jar(b.res))).res.body.user.username,'Piloot_27');

  await t.test('Google login binds a single-use nonce, keeps names private and rejects invalid grants',async()=>{
    const start=(await call({action:'googleStart'})).res;
    expectedNonce=start.body.nonce;
    assert.ok(!jar(start).includes(expectedNonce));
    const data={action:'google',credential:'new.google.token'};
    assert.equal((await call(data)).res.code,400);
    assert.equal((await call(data,jar(start),{origin:'https://example.net'})).res.code,403);
    const ok=(await call(data,jar(start))).res;
    assert.equal(ok.code,200);
    assert.equal(ok.body.user.username,null);
    assert.doesNotMatch(JSON.stringify(ok.body),/Private Name|token/);
    const identity=await account.resolveSession({headers:{cookie:jar(ok)}},resMock());
    assert.equal(identity.user.id,googleUser.id);
    assert.equal((await call({action:'pilotName',username:'PILOOT_27'},jar(ok))).res.code,409);
    records.set('polderhop:name:'+require('../backend/polderhop/names').nameKey('LegacyPiloot'),'polderhop:profile:'+'f'.repeat(64));
    assert.equal((await call({action:'pilotName',username:'LegacyPiloot'},jar(ok))).res.code,409);
    assert.equal((await call({action:'pilotName',username:'Sky Rider'},jar(ok))).res.code,200);
    assert.equal((await call({...input,email:'duplicate-google@example.org',username:'SKY RIDER'})).res.code,409);
    assert.equal((await call({action:'status'},jar(ok))).res.body.user.username,'Sky Rider');
    assert.equal((await call({action:'pilotName',username:'Overwrite'},jar(ok))).res.code,409);
    assert.equal((await call(data,jar(start))).res.code,400);
    const other=(await call({action:'googleStart'})).res;
    assert.equal((await call(data,jar(other))).res.code,400);
  });
  await t.test('Existing auto-confirmed email needs both Google and matching password once',async()=>{
    const begin=async()=>{
      const start=(await call({action:'googleStart'})).res;
      expectedNonce=start.body.nonce;
      return (await call({action:'google',credential:'old.google.token'},jar(start))).res;
    };
    const pending=await begin();
    assert.equal(pending.body.confirmPassword,true);
    assert.doesNotMatch(jar(pending),/ph_access=/);
    const approve={action:'googleLink',email:input.email,password:input.password};
    assert.equal((await call({...approve,email:'other@example.com'},jar(pending))).res.code,400);
    assert.equal((await call(approve,jar(pending))).res.code,400);
    const challenge=await begin();
    assert.equal((await call({...approve,password:'wrong'},jar(challenge))).res.code,400);
    const approved=(await call(approve,jar(challenge))).res;
    assert.equal(approved.body.user.username,input.username);
    const again=await begin();
    assert.equal(again.body.user.username,input.username);
    assert.equal((await account.resolveSession({headers:{cookie:jar(again)}},resMock())).user.id,aIdentity.user.id);
  });
});
