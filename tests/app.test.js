const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const folder = fs.mkdtempSync(path.join(os.tmpdir(),'pawmatch-test-'));
process.env.DATA_DIR=folder;
process.env.NODE_ENV='test';
const server=require('../server');
const {questions,matchBreeds,validateAnswers}=require('../matching');
const breeds=require('../data/breeds.json');
let base;
before(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));base='http://127.0.0.1:'+server.address().port;});
after(async()=>{await new Promise(resolve=>server.close(resolve));fs.rmSync(folder,{recursive:true,force:true});});
async function req(route,method='GET',data,cookie,header=true){const headers={};if(header)headers['X-PawMatch-Request']='1';if(data!==undefined)headers['Content-Type']='application/json';if(cookie)headers.Cookie=cookie;const r=await fetch(base+route,{method,headers,body:data===undefined?undefined:JSON.stringify(data),redirect:'manual'});return {status:r.status,headers:r.headers,data:await r.json()};}
function cookie(r){return r.headers.get('set-cookie').split(';')[0];}
const alice={name:'Alice',email:'alice@example.test',password:'test-password-123'};
const bob={name:'Bob',email:'bob@example.test',password:'test-password-456'};
test('public catalogue and server validation',async()=>{assert.equal((await req('/api/breeds')).data.length,20);assert.equal((await req('/api/questions')).data.length,9);assert.equal((await req('/api/match','POST',{})).status,400);const a=Object.fromEntries(questions.map(q=>[q.key,0]));assert.ok(validateAnswers(a));assert.equal(validateAnswers({...a,home:'0'}),false);const r=await req('/api/match','POST',a);assert.equal(r.status,200);assert.equal(r.data.length,20);assert.ok(r.data.every(x=>x.score>=0&&x.score<=100));assert.ok(r.data.every((x,i)=>i===0||r.data[i-1].score>=x.score));assert.deepEqual(r.data,matchBreeds(breeds,a));});
test('auth, CRUD, ownership, XSS text and session revocation',async()=>{assert.equal((await req('/api/saved')).status,401);assert.equal((await fetch(base+'/dashboard',{redirect:'manual'})).status,302);assert.equal((await req('/api/register','POST',{})).status,400);assert.equal((await req('/api/register','POST',alice,undefined,false)).status,403);const a=await req('/api/register','POST',alice);assert.equal(a.status,201);assert.match(a.headers.get('set-cookie'),/HttpOnly/);assert.match(a.headers.get('set-cookie'),/SameSite=Strict/);const ac=cookie(a);assert.equal((await req('/api/register','POST',alice)).status,409);const b=await req('/api/register','POST',bob);assert.equal(b.status,201);const bc=cookie(b);assert.equal((await req('/api/saved','POST',{breedId:'missing'},ac)).status,400);const saved=await req('/api/saved','POST',{breedId:'beagle',userId:'fake'},ac);assert.equal(saved.status,201);const id=saved.data.id;assert.equal((await req('/api/saved','POST',{breedId:'beagle'},ac)).status,409);assert.deepEqual((await req('/api/saved','GET',undefined,bc)).data,[]);assert.equal((await req('/api/saved/'+id,'PATCH',{note:'stolen',status:'Researching'},bc)).status,404);assert.equal((await req('/api/saved/'+id,'DELETE',undefined,bc)).status,404);assert.equal((await req('/api/saved/'+id,'PATCH',{note:'a'.repeat(501),status:'Researching'},ac)).status,400);const payload='<img src=x onerror=alert(1)>';assert.equal((await req('/api/saved/'+id,'PATCH',{note:payload,status:'Researching'},ac)).status,200);assert.equal((await req('/api/saved','GET',undefined,ac)).data[0].note,payload);assert.equal((await req('/api/saved','GET',undefined,ac+'x')).status,401);const raw=fs.readFileSync(path.join(folder,'users.json'),'utf8');assert.ok(!raw.includes(alice.password));assert.match(JSON.parse(raw)[0].passwordHash,/^[a-f0-9]{32}:[a-f0-9]{128}$/);assert.equal((await req('/api/logout','POST',undefined,ac)).status,200);assert.equal((await req('/api/saved','GET',undefined,ac)).status,401);assert.equal((await req('/api/login','POST',{email:alice.email,password:'wrong-password'})).status,401);const login=await req('/api/login','POST',alice);assert.equal(login.status,200);const newCookie=cookie(login);assert.equal((await req('/api/saved','GET',undefined,newCookie)).data[0].note,payload);assert.equal((await req('/api/saved/'+id,'DELETE',undefined,newCookie)).status,200);assert.deepEqual((await req('/api/saved','GET',undefined,newCookie)).data,[]);assert.equal((await fetch(base+'/data/users.json')).status,404);assert.equal((await fetch(base+'/server.js')).status,404);});

test('preserves UTF-8 characters split across HTTP chunks', async () => {
  const http = require('node:http');
  const name = 'Jos\u00e9';

  const payload = Buffer.from(JSON.stringify({
    name,
    email: 'unicode@example.test',
    password: 'test-password-789'
  }), 'utf8');

  const split = payload.indexOf(Buffer.from(name, 'utf8')) + 4;

  const result = await new Promise((resolve, reject) => {
    const request = http.request(base + '/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-PawMatch-Request': '1'
      }
    }, response => {
      const chunks = [];

      response.on('data', chunk => chunks.push(chunk));

      response.on('end', () => resolve({
        status: response.statusCode,
        data: JSON.parse(Buffer.concat(chunks).toString('utf8'))
      }));

      response.on('error', reject);
    });

    request.on('error', reject);
    request.setNoDelay(true);
    request.write(payload.subarray(0, split));

    setTimeout(() => request.end(payload.subarray(split)), 50);
  });

  assert.equal(result.status, 201);
  assert.equal(result.data.name, name);
});

test('validates JSON content types correctly', async () => {
  const sendRequest = (contentType) => fetch(base + '/api/match', {
    method: 'POST',
    headers: {
      'Content-Type': contentType,
      'X-PawMatch-Request': '1'
    },
    body: JSON.stringify({})
  });

  const invalid = await sendRequest('application/json-invalid');
  assert.equal(invalid.status, 415);

  const html = await sendRequest('text/html');
  assert.equal(html.status, 415);

  const valid = await sendRequest('application/json');
  assert.equal(valid.status, 400);

  const charset = await sendRequest('application/json; charset=utf-8');
  assert.equal(charset.status, 400);

  const uppercase = await sendRequest('Application/JSON');
  assert.equal(uppercase.status, 400);
});
