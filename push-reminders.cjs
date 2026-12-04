'use strict';
const crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const now=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Athens',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return {date:p.year+'-'+p.month+'-'+p.day,hour:Number(p.hour)}};
function due(r,d){if(r.date>d)return false;if(!r.monthly)return r.date===d;const y=Number(d.slice(0,4)),m=Number(d.slice(5,7)),last=new Date(Date.UTC(y,m,0)).getUTCDate();return Number(d.slice(8))===Math.min(Number(r.date.slice(8)),last)}
function validDate(d){return typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d}
function subscription(s){if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2048||!s.keys)return false;try{const u=new URL(s.endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(u.hostname.endsWith('.push.apple.com')||u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com')&&/^[-_A-Za-z0-9]{87}$/.test(s.keys.p256dh)&&/^[-_A-Za-z0-9]{22}$/.test(s.keys.auth)}catch{return false}}
function schedule(rs){if(!Array.isArray(rs)||rs.length>500)return false;return rs.every(r=>r&&typeof r.name==='string'&&r.name.trim().length>0&&r.name.length<=120&&validDate(r.date)&&typeof r.monthly==='boolean')}

let jwksCache=null,jwksAt=0;
async function schedulerAuthorized(req){
 const m=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.authorization||'');if(!m||m[1].length>10000)return false;
 try{
  const [a,b,s]=m[1].split('.'),h=JSON.parse(Buffer.from(a,'base64url')),p=JSON.parse(Buffer.from(b,'base64url')),ts=Math.floor(Date.now()/1000);
  if(h.alg!=='RS256'||typeof h.kid!=='string'||p.iss!=='https://token.actions.githubusercontent.com'||p.aud!=='tameio-payment-reminders'||p.repository!=='dexter18453-cyber/-'||p.ref!=='refs/heads/main'||p.workflow_ref!=='dexter18453-cyber/-/.github/workflows/payment-reminders.yml@refs/heads/main'||!['schedule','workflow_dispatch'].includes(p.event_name)||!Number.isFinite(p.exp)||p.exp<ts||!Number.isFinite(p.iat)||p.iat>ts+60||p.iat<ts-1200||p.nbf>ts+60)return false;
  if(!jwksCache||Date.now()-jwksAt>3600000||!jwksCache.some(k=>k.kid===h.kid)){const r=await fetch('https://token.actions.githubusercontent.com/.well-known/jwks',{signal:AbortSignal.timeout(6000)});if(!r.ok)return false;jwksCache=(await r.json()).keys;jwksAt=Date.now()}
  const k=jwksCache.find(k=>k.kid===h.kid&&k.kty==='RSA');return !!k&&crypto.verify('RSA-SHA256',Buffer.from(a+'.'+b),crypto.createPublicKey({key:k,format:'jwk'}),Buffer.from(s,'base64url'))
 }catch{return false}
}

module.exports=function({pool,read,reply,throttle,origin}){
 let wp,publicKey,key;
 try{const raw=Buffer.from(process.env.PUSH_PRIVATE_KEY||'','base64url');if(raw.length!==32)throw Error();const e=crypto.createECDH('prime256v1');e.setPrivateKey(raw);publicKey=e.getPublicKey().toString('base64url');key=crypto.createHash('sha256').update('tameio-push-storage-v1').update(raw).digest();wp=require('web-push');wp.setVapidDetails(origin,publicKey,raw.toString('base64url'))}catch{wp=null}
 function seal(x){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv),data=Buffer.concat([c.update(JSON.stringify(x),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),data]).toString('base64')}
 function unseal(x){const b=Buffer.from(x,'base64'),c=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));c.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([c.update(b.subarray(28)),c.final()]).toString('utf8'))}
 async function send(s,title,body){return wp.sendNotification(s,JSON.stringify({title,body,url:origin+'/'}),{TTL:43200,urgency:'normal',timeout:8000})}
 async function auth(req){const m=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'');if(!m)return null;const id=hash(m[1]);const db=await pool.connect();try{await db.query('BEGIN');await db.query("SELECT set_config('app.vault_id',$1,true)",[id]);const r=await db.query('SELECT 1 FROM private_sync.vaults WHERE vault_id=$1',[id]);await db.query('COMMIT');return r.rowCount?id:null}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e}finally{db.release()}}
 let lastDispatch=0;
 async function dispatch(){
  const {date,hour}=now();if(hour<9||Date.now()-lastDispatch<60000)return;lastDispatch=Date.now();
  const db=await pool.connect();try{
   await db.query('BEGIN');const lock=await db.query('SELECT pg_try_advisory_xact_lock(761309188) AS ok');if(!lock.rows[0].ok){await db.query('COMMIT');return}
   const r=await db.query('SELECT device_id,payload,last_sent::text FROM private_sync.push_devices WHERE last_checked IS NULL OR last_checked<$1::date ORDER BY updated_at LIMIT 50 FOR UPDATE SKIP LOCKED',[date]);
   await Promise.all(r.rows.map(async row=>{
    let x;try{x=unseal(row.payload)}catch{return}
    const names=[...new Set(x.reminders.filter(v=>due(v,date)).map(v=>v.name))];
    if(!names.length||row.last_sent===date){await db.query('UPDATE private_sync.push_devices SET last_checked=$2::date WHERE device_id=$1',[row.device_id,date]);return}
    try{await send(x.subscription,'Το Ταμείο μου · Πληρωμές σήμερα',names.length===1?'Σήμερα: '+names[0]:'Σήμερα: '+names.slice(0,3).join(', ')+(names.length>3?' και άλλες υποχρεώσεις':''));await db.query('UPDATE private_sync.push_devices SET last_checked=$2::date,last_sent=$2::date WHERE device_id=$1',[row.device_id,date])}
    catch(e){if(e.statusCode===404||e.statusCode===410)await db.query('DELETE FROM private_sync.push_devices WHERE device_id=$1',[row.device_id]);else console.warn('Push delivery failed',e.statusCode||'network')}
   }));
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK').catch(()=>{});lastDispatch=0;throw e}finally{db.release()}
 }
 return async function(req,res){
  if(!wp)return reply(res,503,{error:'push unavailable'});
  try{
   if(req.url==='/push/key'&&req.method==='GET')return reply(res,200,{publicKey});
   if(req.url==='/push/dispatch'&&req.method==='POST'&&!req.headers.origin){if(!await schedulerAuthorized(req))return reply(res,401,{error:'unauthorized scheduler'});await dispatch();return reply(res,200,{ok:true})}
   const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').pop().trim();if(!throttle('push-ip:'+ip,100))return reply(res,429,{error:'rate'});
   const id=await auth(req);if(!id)return reply(res,401,{error:'sign in'});
   if(!throttle('push-vault:'+id,80))return reply(res,429,{error:'rate'});
   if(req.method!=='POST'&&req.method!=='PUT')return reply(res,405,{error:'method'});
   const x=await read(req,200000);if(!x||!subscription(x.subscription))return reply(res,400,{error:'invalid subscription'});
   const device=hash(id+':'+x.subscription.endpoint);
   if(req.url==='/push/device'&&req.method==='PUT'){
    if(!schedule(x.reminders))return reply(res,400,{error:'invalid reminders'});
    const payload=seal({subscription:x.subscription,reminders:x.reminders});
    const result=await pool.query("INSERT INTO private_sync.push_devices(device_id,vault_id,payload) SELECT $1,$2,$3 WHERE (SELECT count(*) FROM private_sync.push_devices WHERE vault_id=$2)<10 OR EXISTS(SELECT 1 FROM private_sync.push_devices WHERE device_id=$1) ON CONFLICT(device_id) DO UPDATE SET payload=EXCLUDED.payload,last_checked=NULL,updated_at=now() WHERE private_sync.push_devices.vault_id=$2",[device,id,payload]);return result.rowCount?reply(res,200,{ok:true}):reply(res,409,{error:'device limit'});
   }
   if(req.url==='/push/disable'&&req.method==='POST'){await pool.query('DELETE FROM private_sync.push_devices WHERE device_id=$1 AND vault_id=$2',[device,id]);return reply(res,200,{ok:true})}
   if(req.url==='/push/test'&&req.method==='POST'){
    if(!throttle('push-test:'+device,3))return reply(res,429,{error:'rate'});
    const r=await pool.query('SELECT payload FROM private_sync.push_devices WHERE device_id=$1 AND vault_id=$2',[device,id]);if(!r.rowCount)return reply(res,404,{error:'enable first'});
    await send(unseal(r.rows[0].payload).subscription,'Το Ταμείο μου','Οι ειδοποιήσεις πληρωμών λειτουργούν.');return reply(res,200,{ok:true})
   }
   return reply(res,404,{error:'not found'});
  }catch(e){return reply(res,e.status||503,{error:'push unavailable'})}
 }
};
module.exports.due=due;module.exports.validDate=validDate;module.exports.subscription=subscription;module.exports.schedule=schedule;
