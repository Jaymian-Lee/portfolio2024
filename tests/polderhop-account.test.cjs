'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const account = require('../backend/polderhop/account');
const { randomUUID } = require('node:crypto');

test('Polderhop account signup, two browser sessions, refresh, logout and denied cross-origin', async t => {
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
    if (req.url === '/user') return reply(200,sessions.get(token));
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
  assert.equal((await call(input)).res.code,400);
  assert.equal((await call({action:'login',email:input.email,password:'incorrect'})).res.code,400);
  const b = await call({action:'login',email:input.email,password:input.password});
  assert.equal(b.res.code,200);
  const aa = await call({action:'status'},jar(a.res));
  const bb = await call({action:'status'},jar(b.res));
  assert.deepEqual(aa.res.body,bb.res.body);
  const aIdentity = await account.resolveSession(aa.req,resMock());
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
});
