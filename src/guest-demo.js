'use strict';
const crypto=require('node:crypto');
const {Router}=require('express');
const {rateLimit}=require('express-rate-limit');
const {Store,publicUser}=require('./store');
const {simulation}=require('./simulation');
const {ReservoirMonitoring}=require('./services/reservoir-monitoring');
const {SettingsService}=require('./services/settings');
const {monitoringRoutes}=require('./routes/monitoring-routes');
const {AssistantService}=require('./assistant/service');
const {assistantRoutes}=require('./assistant/routes');
function guestDemo({cfg,io,sessionMiddleware,sessionStore,monitor,weather,assistant}){
 if(!cfg.simulate||cfg.physicalDiagnostic)throw Error('Visitantes exigem DEMO simulada.');
 const guests=new Map(),ns=io.of('/visitante');ns.use((socket,next)=>sessionMiddleware(socket.request,{},next));
 const deny=(req,res)=>res.status(403).json({mensagem:'Ação indisponível para visitantes.'});
 const limiter=rateLimit({windowMs:60000,limit:120,keyGenerator:req=>req.sessionID});
 const aiLimiter=rateLimit({windowMs:3600000,limit:20,message:{mensagem:'Limite de uso do Assistente na apresentação atingido.'}});
 const get=req=>{const g=guests.get(req.session?.guestId);return g&&g.expiresAt>Date.now()?g:null;};
 async function drop(key){const g=guests.get(key);if(!g)return;guests.delete(key);ns.in(g.room).disconnectSockets(true);g.assistant.close();await g.device.close();}
 async function enter(req,res,next){try{
  if(req.session.userId&&!req.session.guestId)return res.status(409).json({mensagem:'Encerre sua sessão atual antes de entrar como visitante.'});
  if(guests.size>=50)return res.status(429).json({mensagem:'Demonstração lotada. Tente novamente em alguns minutos.'});
  if(req.session.guestId)await drop(req.session.guestId);
  await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
  const key=crypto.randomUUID(),user={id:crypto.randomInt(100000,2000000000),usuario:'visitante_'+key.slice(0,8),nome:'Visitante',nivel:'visitante',plano:'basico',ativo:true};
  const expiresAt=Date.now()+30*60000,room='guest:'+req.sessionID;
  const store=new Store({...cfg,dbMode:'memory'});store.users=[user];
  const ownMonitor=new ReservoirMonitoring();ownMonitor.save(monitor.get());
  const device=simulation({emit:(event,data)=>ns.to(room).emit(event,data)},store,{...cfg,settingsFile:null,simulate:true,physicalDiagnostic:false,reservoirMonitorMode:'off'},{reservoirMonitor:ownMonitor,settings:new SettingsService()});await device.ready;
  const ownAssistant=new AssistantService({store,device,weather,config:{...cfg.assistant,hourly:3,daily:6},simulate:true});ownAssistant.active=assistant.active;
  const router=Router();router.use(limiter);
  router.get('/me',(q,s)=>s.json({usuario:publicUser(user),visitor:true,csrfToken:q.session.csrf,simulate:true,mode:'memory',warning:'Sua simulação é independente e temporária (30 minutos).'}));
  router.post('/logout',async(q,s,n)=>{try{await drop(key);await new Promise((resolve,reject)=>q.session.destroy(e=>e?reject(e):resolve()));s.clearCookie('hydras_demo.sid',{httpOnly:true,sameSite:'strict',secure:cfg.secure});s.json({sucesso:true});}catch(e){n(e);}});
  router.get('/reservatorios',(q,s)=>s.json(ownMonitor.snapshot(device.snapshot())));
  router.get('/reservatorios/configuracao',(q,s)=>s.json(ownMonitor.get()));
  router.get('/perfis',(q,s)=>s.json([]));router.get('/agendamentos',(q,s)=>s.json([]));router.get('/agendamento',(q,s)=>s.json({hora:'18:00',duracao:1,ativo:false,diasMes:[]}));
  router.use((q,s,n)=>{
   if(q.path==='/chat'&&q.method==='POST')return aiLimiter(q,s,n);
   if(q.method==='GET'||q.path.startsWith('/conversas'))return n();
   if(q.method==='POST'&&(/^\/bombas\/[123]$/.test(q.path)||['/modo','/rega','/parada-emergencia','/simulacao'].includes(q.path))||q.method==='DELETE'&&q.path==='/rega')return n();
   return deny(q,s);
  });
  router.use(assistantRoutes(ownAssistant));router.use(monitoringRoutes({store,device,weather},(q,s,n)=>n()));router.use(deny);
  guests.set(key,{user,device,assistant:ownAssistant,router,expiresAt,room});
  req.session.guestId=key;req.session.userId=user.id;req.session.expiresAt=expiresAt;req.session.cookie.maxAge=30*60000;req.session.csrf=crypto.randomBytes(32).toString('hex');
  await new Promise((resolve,reject)=>req.session.save(e=>e?reject(e):resolve()));res.json({sucesso:true,visitor:true,csrfToken:req.session.csrf});
 }catch(e){next(e);}}
 function dispatch(req,res,next){if(!req.session.guestId)return next();const g=get(req);if(!g)return res.status(401).json({mensagem:'Visita encerrada. Entre novamente.'});req.user=g.user;g.router(req,res,next);}
 ns.use((socket,next)=>{const g=get(socket.request),s=socket.request.session;if(!g||socket.handshake.auth.csrfToken!==s.csrf)return next(Error('Sessão de visitante inválida.'));socket.guest=g;next();});
 ns.on('connection',socket=>{socket.join(socket.guest.room);socket.guest.device.initial(socket,socket.guest.user.id);});
 const timer=setInterval(()=>{for(const [key,g]of guests)if(g.expiresAt<=Date.now())void drop(key);},30000);timer.unref();
 return {enter,get,dispatch,creationLimit:rateLimit({windowMs:60000,limit:60}),async close(){clearInterval(timer);await Promise.all([...guests.keys()].map(drop));}};
}
module.exports={guestDemo};
