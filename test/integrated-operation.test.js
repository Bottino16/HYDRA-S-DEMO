'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const fixture=require('./fixtures/integrated-profile'),{validateIntegrated,profileHash}=require('../src/services/integrated-hardware');
const {DeviceLink}=require('../src/device-link'),{encode,decode}=require('../src/protocol');
test('perfil integrado exige proteções reais, calibração e aprovação; fixture virtual nunca é liberada',()=>{
 const p=fixture();assert.throws(()=>require('../src/services/operational-hardware').validateProfile(p),/virtual/);
 for(const mutate of [p=>p.approved=false,p=>p.sourceB01Protection=null,p=>p.bootResetReviewed=false,p=>p.ultrasonicDisconnectReviewed=false,p=>p.reservoirs.caixa.fullMm=null,p=>p.reservoirs.poco.minimumPercent=0,p=>p.soil.wetRaw=p.soil.dryRaw,p=>p.pinMap.relays[2]=9,p=>p.sourceB01Protection.pin=9,p=>p.sourceB01Protection.activeLevel=1,p=>p.sourceB01Protection.openCircuitBlocks=false]){const p=fixture();mutate(p);assert.throws(()=>validateIntegrated(p,{test:true}));}
 const disabled=fixture();disabled.pumpOutputs[0]=false;disabled.sourceB01Protection=null;assert.equal(validateIntegrated(disabled,{test:true}).pumpOutputs[0],false);
 const ascending=fixture();ascending.soil={dryRaw:200,wetRaw:800,reviewed:true};assert.ok(validateIntegrated(ascending,{test:true}));
});
test('gerador compartilha hash, saídas e calibração sem aprovar montagem nem abrir serial',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-build-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const p=fixture(),r=require('../scripts/prepare-operational-firmware').prepare(p,dir,{test:true}),header=fs.readFileSync(r.header,'utf8');
 assert.equal(r.hash,profileHash(p));assert.match(header,/#define HYDRA_PROFILE_TEST_ONLY 1/);assert.match(header,/#define HYDRA_B03_PIN 11/);assert.match(header,/#define HYDRA_ENABLE_B1 1/);assert.match(header,/#define HYDRA_RES_0_LOW 10/);assert.match(header,/#define HYDRA_SOIL_DRY 800/);
});
test('janela de aquisição após heartbeat não duplica comandos e conserva prioridade OFF',async t=>{
 const sent=[],link=new DeviceLink(line=>sent.push(decode(line,{command:true})),{heartbeatQuietMs:30});t.after(()=>link.close());
 const hb=link.command({cmd:'heartbeat'});link.receive(encode(0,{type:'boot',manualSafe:true}));await assert.rejects(hb); // reset descarta o que estava em voo
 const next=link.command({cmd:'heartbeat'});link.receive(encode(1,{type:'ack',cmd:sent.at(-1).seq,ok:true,code:0,pumps:[false,false,false],modo:'MANUAL'}));await next;
 const count=sent.length,on=link.command({cmd:'pump',id:1,on:true}),cancelled=assert.rejects(on);link.cancelWaiting(x=>x.cmd==='pump'&&x.on);const off=link.command({cmd:'pump',id:1,on:false},{priority:true});assert.equal(sent.length,count);
 await new Promise(r=>setTimeout(r,45));assert.equal(sent.length,count+1);assert.equal(sent.at(-1).data.on,false);link.receive(encode(2,{type:'ack',cmd:sent.at(-1).seq,ok:true,code:0,pumps:[false,false,false],modo:'MANUAL'}));await off;await cancelled;
});
test('backend integrado: identidade/hash, três comandos, sensores, %/L e perda de conexão',async t=>{
 const {createDeviceService}=require('../src/services/device-service'),{SimulatedBoard}=require('../src/simulated-board'),{ReservoirMonitoring}=require('../src/services/reservoir-monitoring'),{emptyCalibration}=require('../src/monitoring/reservoir-model');
 const monitor=new ReservoirMonitoring(),c=monitor.get();
 for(const [id,capacityL]of [['poco',25],['caixa',6]])c.reservoirs[id]={...emptyCalibration(),sensorId:id,model:'FICTICIO-TESTE',orientation:'above_down',fullMm:30,emptyMm:200,minMm:20,maxMm:220,usefulHeightMm:170,capacityL,geometry:'constant'};
 monitor.save(c);const p=fixture();p.testOnly=false;p.reservoirConfigSha256=crypto.createHash('sha256').update(JSON.stringify(monitor.get())).digest('hex');
 const events=[],writes=[];let board,now=0,receive;
 const store={users:[],profiles:[],schedules:[],recoverActions:()=>Promise.resolve(),event:async e=>(events.push(e),e),startAction:async()=>1,finishAction:async()=>{},reading:async()=>{},status:()=>({})};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-integrated-'));
 const device=createDeviceService({emit(){}},store,{simulate:false,settingsFile:path.join(dir,'settings.json'),reservoirMonitorMode:'off',serialPath:'COM888',dataStaleMs:5000,saveSeconds:10},{hardwareProfile:p,reservoirMonitor:monitor,transportFactory:cb=>{
  receive=cb;board=new SimulatedBoard(line=>{const f=decode(line);if(f.data.type==='boot')return;const data=f.data.type==='state'?{...f.data,poco_mm:115,caixa_mm:115}:f.data;cb(encode(f.seq,data));},{clock:()=>now,automatic:false});return {write:line=>{writes.push(decode(line,{command:true}).data);board.write(line);},close:()=>board.close()};
 }});
 t.after(async()=>{await device.close();fs.rmSync(dir,{recursive:true,force:true});});await device.ready;
 const boot=(hash,testOnly=false)=>{board.seq=0;receive(encode(board.seq++,{type:'boot',manualSafe:true,profile:p.build,physicalFloatCount:2,baud:9600,configHash:hash,testOnly}));board.telemetry();};
 boot('f'.repeat(64));assert.equal(device.snapshot().connected,false);assert.equal(writes.length,0);
 boot(profileHash(p),true);assert.equal(device.snapshot().connected,false);assert.equal(writes.length,0);
 boot(profileHash(p));assert.equal(device.snapshot().connected,true);await device.tick();
 for(const id of [1,2,3]){now+=31000;board.river=80;board.well=50;board.box=60;board.soil=10;board.control.heartbeat(now);board.tick();board.telemetry();const on=await device.pumpId(id,true,4000);assert.equal(on.pumps[id-1],true);const off=await device.pumpId(id,false);assert.equal(off.pumps[id-1],false);assert.equal(device.snapshot().modo,'MANUAL');}
 const s=device.snapshot(),levels=monitor.snapshot(s);assert.equal(s.temperatura,29.5);assert.equal(s.rio,null);assert.deepEqual(s.boiasMax,[false,false]);assert.equal(levels.reservoirs.poco.percent,50);assert.equal(levels.reservoirs.poco.litres,12.5);assert.equal(levels.reservoirs.caixa.litres,3);
 const changed=monitor.get();changed.reservoirs.caixa.maxMm=221;monitor.save(changed);const count=writes.length;assert.equal(device.snapshot().connected,true);await assert.rejects(device.pumpId(2,true,1000));assert.ok(writes.slice(count).every(x=>x.cmd==='setMode'&&x.mode==='MANUAL'));now+=31000;board.control.heartbeat(now);board.telemetry();assert.equal((await device.pumpId(1,true,1000)).pumps[0],true);await device.pumpId(1,false);const stopped=await device.emergencyStop();assert.equal(stopped.modo,'MANUAL');assert.ok(stopped.pumps.every(x=>!x));
 const before=writes.length;device.link.reset('Cabo removido virtualmente');assert.deepEqual(device.snapshot().pumps,[null,null,null]);await assert.rejects(device.pumpId(1,true,1000));assert.equal(writes.length,before);
 assert.ok(events.some(e=>e.tipo==='comando_manual'));assert.ok(events.some(e=>e.tipo==='bomba_ligada'));
});
test('limites do RX/TX do firmware integrado comportam estados extremos e comandos',()=>{
 for(const value of [null,false,true]){
  const data={type:'state',solo:null,solo_bruto:1023,temperatura:60,umidade_ar:100,caixa:null,boias:Array(5).fill(value),pumps:[false,false,false],modo:'MANUAL',alertas:511,caixa_mm:4000,poco_mm:4000,boias_max:[value,value]};
  assert.ok(JSON.stringify(data).length+4+44<320);assert.ok(encode(0xffffffff,data).length<320);
 }
 for(const cmd of [{cmd:'pump',id:3,on:false,ms:120000},{cmd:'calibrate',dry:1023,wet:1023},{cmd:'setMode',mode:'MANUAL'}])assert.ok(encode(0xffffffff,cmd).length<112);
});
test('B02 independe de solo e origem B01; B03 independe da calibracao do Poco',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hydra-independent-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const b2=fixture();b2.pumpOutputs=[false,true,false];b2.sourceB01Protection=null;b2.soil=null;assert.ok(validateIntegrated(b2,{test:true}));const r=require('../scripts/prepare-operational-firmware').prepare(b2,dir,{test:true});assert.match(fs.readFileSync(r.header,'utf8'),/#define HYDRA_SOIL_DRY 0/);
 const b3=fixture();b3.pumpOutputs=[false,false,true];b3.sourceB01Protection=null;b3.reservoirs.poco=null;assert.ok(validateIntegrated(b3,{test:true}));
 b3.soil=null;assert.throws(()=>validateIntegrated(b3,{test:true}),/B03/);
});
