'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
test('bloqueio de login informa espera, aceita credenciais corretas apos expirar e limpa apenas cookie DEMO',async t=>{
 process.env.ADMIN_USER='master_demo';process.env.ADMIN_PASSWORD=crypto.randomBytes(24).toString('hex')+'Q!';process.env.HYDRA_NGROK='false';
 const cfg={...require('../src/config').config(),attempts:1,lockMs:200};const app=await require('../server').createApplication({config:cfg});t.after(()=>app.close());await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+app.server.address().port;let cookie='',csrf;
 const call=async(url,body)=>{const r=await fetch(base+url,{method:body?'POST':'GET',headers:{Cookie:cookie,...(body?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{})},body:body?JSON.stringify(body):undefined});const cookies=r.headers.getSetCookie();if(cookies.length)cookie=cookies.map(x=>x.split(';')[0]).join('; ');return {status:r.status,headers:r.headers,data:await r.json()};};
 csrf=(await call('/api/auth/csrf')).data.csrfToken;assert.equal((await call('/api/login',{user:'master_hydra',pass:'incorreta'})).status,401);
 const blocked=await call('/api/login',{user:'master_demo',pass:process.env.ADMIN_PASSWORD});assert.equal(blocked.status,429);assert.ok(Number(blocked.headers.get('retry-after'))>=1);
 await new Promise(resolve=>setTimeout(resolve,250));const login=await call('/api/login',{user:'master_demo',pass:process.env.ADMIN_PASSWORD});assert.equal(login.status,200);csrf=login.data.csrfToken;
 const logout=await call('/api/logout',{});assert.equal(logout.status,200);assert.ok(logout.headers.getSetCookie().every(c=>c.startsWith('hydras_demo.sid=')));
});
test('DEMO independente: login, seis comandos, simultaneidade, sensores, litros, historico e agendamento AUTO sem COM',async t=>{
 const {SerialPort}=require('serialport');let opened=0;const originalOpen=SerialPort.prototype.open;
 SerialPort.prototype.open=function(){opened++;throw Error('COM proibida no teste DEMO');};t.after(()=>SerialPort.prototype.open=originalOpen);
 process.env.ADMIN_USER='demo_check';process.env.ADMIN_PASSWORD=crypto.randomBytes(24).toString('hex')+'Q!';
 process.env.SIMULATE='false';process.env.DB_MODE='mysql';process.env.HYDRA_DIAGNOSTIC='true';process.env.HYDRA_NGROK='false';
 const cfg=require('../src/config').config();assert.equal(cfg.simulate,true);assert.equal(cfg.dbMode,'memory');assert.equal(cfg.physicalDiagnostic,false);assert.equal(cfg.port,3002);assert.match(cfg.settingsFile,/HYDRA-S-DEMO/);
 const dir=fs.mkdtempSync(path.join(path.resolve('.data')+path.sep,'validation-'));cfg.settingsFile=path.join(dir,'settings.json');cfg.scheduleJournalDir=path.join(dir,'journal');
 let now=0,board;const {SimulatedBoard}=require('../src/simulated-board');
 const instance=await require('../server').createApplication({config:cfg,deviceOptions:{transportFactory:receive=>(board=new SimulatedBoard(receive,{clock:()=>now,automatic:false}))}});
 t.after(async()=>{await instance.close();fs.rmSync(dir,{recursive:true,force:true});});
 await new Promise(resolve=>instance.server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+instance.server.address().port;let cookie='',csrf='';
 async function call(url,method='GET',body){const response=await fetch(base+url,{method,headers:{Cookie:cookie,Origin:cfg.origin,...(body?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},body:body?JSON.stringify(body):undefined,redirect:'manual'});const cookies=response.headers.getSetCookie();if(cookies.length)cookie=cookies.map(x=>x.split(';')[0]).join('; ');return {status:response.status,data:response.headers.get('content-type')?.includes('json')?await response.json():await response.text()};}
 assert.equal((await call('/api/estado')).status,401);csrf=(await call('/api/auth/csrf')).data.csrfToken;
 const login=await call('/api/login','POST',{user:process.env.ADMIN_USER,pass:process.env.ADMIN_PASSWORD});assert.equal(login.status,200);csrf=login.data.csrfToken;assert.match(cookie,/hydras_demo.sid=/);assert.equal((await call('/api/me')).data.usuario.nivel,'master');
 board.physicsPaused=true;board.river=0;board.well=100;board.box=100;board.soil=100;board.faults={soil:true,dht:true,ultra:true,validFloats:0};now=6000;board.tick();board.telemetry();
 for(const id of [1,2,3]){const on=await call('/api/bombas/'+id,'POST',{on:true});assert.equal(on.status,200);assert.equal(on.data.ack.pumps[id-1],true);const off=await call('/api/bombas/'+id,'POST',{on:false});assert.equal(off.status,200);assert.equal(off.data.ack.pumps[id-1],false);}
 for(const id of [1,2,3])assert.equal((await call('/api/bombas/'+id,'POST',{on:true})).status,200);
 now+=600000;board.tick();board.telemetry();assert.deepEqual((await call('/api/estado')).data.pumps,[true,true,true]);
 board.faults={};board.river=80;board.well=35;board.box=60;board.soil=10;board.physicsPaused=false;for(let i=0;i<4;i++){now+=1000;board.tick();}board.telemetry();const moving=(await call('/api/estado')).data;assert.ok(moving.rio<80);assert.ok(moving.poco>35);assert.ok(moving.caixa>60);assert.equal(moving.temperatura,29.5);assert.equal(moving.umidade_ar,68);assert.equal(moving.boias.length,5);
 const tanks=(await call('/api/reservatorios')).data;assert.equal(tanks.reservoirs.poco.litres,tanks.reservoirs.poco.percent/100*25);assert.equal(tanks.reservoirs.caixa.litres,tanks.reservoirs.caixa.percent/100*6);
 for(const id of [1,2,3])assert.equal((await call('/api/bombas/'+id,'POST',{on:false})).data.ack.pumps[id-1],false);
 board.physicsPaused=true;board.river=80;board.well=50;board.box=60;board.soil=30;board.telemetry();
 assert.equal((await call('/api/perfis','PUT',[{nome:'Cultivo DEMO',limite:25,selecionado:true}])).status,200);const profile=(await call('/api/perfis')).data[0];
 now+=31000;board.control.heartbeat(now);board.tick();board.telemetry();assert.equal((await call('/api/modo','POST',{mode:'AUTO'})).status,200);
 assert.equal((await call('/api/agendamento','PUT',{hora:'12:30',duracao:1,ativo:true,diasMes:[5],perfilPlantaId:Number(profile.id)})).status,200);
 board.soil=10;board.telemetry();await instance.device.scheduler.tick(new Date('2027-01-05T15:30:00Z'));assert.equal(board.control.pumps[2],true);assert.equal(board.control.manualSimulationFinite,true);
 now+=60000;board.soil=30;board.control.heartbeat(now);board.tick();board.telemetry();await instance.device.drain();await instance.device.tick();assert.equal(board.control.mode,'AUTO');assert.equal(board.control.pumps[2],false);
 await call('/api/modo','POST',{mode:'MANUAL'});const events=await call('/api/eventos'),actions=await call('/api/acionamentos');assert.equal(events.status,200);assert.ok(events.data.eventos.length>0);assert.ok(actions.data.acionamentos.length>=6);
 assert.equal((await call('/digital-twin.js')).status,200);assert.equal((await call('/arthur.html')).status,200);assert.equal(opened,0);
 console.log('VALIDADO: MASTER; B01/B02/B03 ON/OFF; simultaneas 10 min; sensores/agua; 25L/6L; AUTO agendado e retorno; eventos; zero COM.');
});
