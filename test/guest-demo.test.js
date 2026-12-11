'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('crypto');
let base;
const request={agent(){let cookie='';const agent={};for(const method of ['GET','POST'])agent[method.toLowerCase()]=url=>{const headers={},job={set(k,v){headers[k]=v;return job;},send(body){job.payload=body;return job;},then(resolve,reject){return (async()=>{const r=await fetch(base+url,{method,redirect:'manual',headers:{...headers,Cookie:cookie,...(job.payload?{'Content-Type':'application/json'}:{})},body:job.payload?JSON.stringify(job.payload):undefined});const c=r.headers.getSetCookie();if(c.length)cookie=c.map(x=>x.split(';')[0]).join('; ');return {status:r.status,body:r.headers.get('content-type')?.includes('json')?await r.json():await r.text(),headers:{'set-cookie':c}};})().then(resolve,reject);}};return job;};return agent;}};
test('visitantes: CSRF, seis comandos, isolamento de MASTER/outro visitante, administração negada',async t=>{
 process.env.ADMIN_USER='master_demo';process.env.ADMIN_PASSWORD=crypto.randomBytes(20).toString('hex')+'Aa9!';process.env.HYDRA_NGROK='false';
 const {SerialPort}=require('serialport'),open=SerialPort.prototype.open;let ports=0;SerialPort.prototype.open=function(){ports++;throw Error('COM proibida');};
 const cfg=require('../src/config').config(),app=await require('../server').createApplication({config:cfg});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+app.server.address().port;t.after(async()=>{await app.close();SerialPort.prototype.open=open;});
 async function guest(){const a=request.agent(app.app),csrf=(await a.get('/api/auth/csrf')).body.csrfToken;const entered=await a.post('/api/visitante').set('Origin',cfg.origin).set('X-CSRF-Token',csrf).send({});assert.equal(entered.status,200);return {a,csrf:entered.body.csrfToken,cookie:entered.headers['set-cookie'][0].split(';')[0]};}
 const anon=request.agent(app.app);assert.equal((await anon.post('/api/visitante').send({})).status,403);
 const g=await guest(),other=await guest();const send=(path,body)=>g.a.post(path).set('Origin',cfg.origin).set('X-CSRF-Token',g.csrf).send(body);
 assert.equal((await g.a.get('/api/me')).body.usuario.nivel,'visitante');assert.equal((await g.a.get('/painel-adm.html')).status,403);
 for(const id of [1,2,3])assert.equal((await send('/api/bombas/'+id,{on:true})).status,200);
 assert.deepEqual((await g.a.get('/api/estado')).body.pumps,[true,true,true]);assert.deepEqual((await other.a.get('/api/estado')).body.pumps,[false,false,false]);assert.deepEqual(app.device.snapshot().pumps,[false,false,false]);
 for(const id of [1,2,3])assert.equal((await send('/api/bombas/'+id,{on:false})).status,200);
 assert.equal((await send('/api/modo',{mode:'AUTO'})).status,200);assert.equal((await send('/api/modo',{mode:'MANUAL'})).status,200);
 for(const route of ['/api/usuarios','/api/usuarios/1/senha','/api/senha','/api/reservatorios/conexao'])assert.equal((await send(route,{})).status,403);
 assert.equal((await g.a.get('/api/usuarios')).status,403);assert.equal((await g.a.post('/api/bombas/1').send({on:true})).status,403);
 assert.equal((await g.a.get('/api/chat/status')).body.hourly,3);
 assert.ok((await g.a.get('/api/eventos')).body.eventos.length>0);assert.ok((await other.a.get('/api/eventos')).body.eventos.every(e=>!e.mensagem.includes('Saída da bomba')));
 const master=request.agent(app.app),c=(await master.get('/api/auth/csrf')).body.csrfToken;assert.equal((await master.post('/api/login').set('X-CSRF-Token',c).send({user:process.env.ADMIN_USER,pass:process.env.ADMIN_PASSWORD})).status,200);assert.equal((await master.get('/api/usuarios')).status,200);
 assert.equal(ports,0);
});
