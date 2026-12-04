'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {due,validDate,subscription,schedule}=require('../push-reminders.cjs');
test('one-time reminders only fire on their exact date',()=>{const r={date:'2026-12-16',monthly:false};assert.equal(due(r,'2026-12-15'),false);assert.equal(due(r,'2026-12-16'),true);assert.equal(due(r,'2027-01-16'),false)});
test('monthly reminders do not fire before the start and repeat across years',()=>{const r={date:'2026-12-16',monthly:true};assert.equal(due(r,'2026-11-16'),false);assert.equal(due(r,'2026-12-16'),true);assert.equal(due(r,'2027-01-16'),true);assert.equal(due(r,'2027-01-15'),false)});
test('month-end dates clamp to the final day, including leap years',()=>{const r={date:'2026-12-31',monthly:true};assert.equal(due(r,'2027-02-28'),true);assert.equal(due(r,'2028-02-29'),true);assert.equal(due(r,'2027-04-30'),true);assert.equal(due(r,'2027-04-29'),false)});
test('reject invalid dates and empty names',()=>{assert.equal(validDate('2026-02-29'),false);assert.equal(validDate('2028-02-29'),true);assert.equal(schedule([{name:'',date:'2026-12-16',monthly:false}]),false);assert.equal(schedule([{name:'Ενοίκιο',date:'2026-12-16',monthly:true}]),true)});
test('allow known push providers and reject private addresses and lookalikes',()=>{const keys={p256dh:'A'.repeat(87),auth:'A'.repeat(22)};for(const endpoint of ['https://web.push.apple.com/x','https://fcm.googleapis.com/fcm/send/x','https://updates.push.services.mozilla.com/wpush/v2/x'])assert.equal(subscription({endpoint,keys}),true);for(const endpoint of ['http://web.push.apple.com/x','https://127.0.0.1/x','https://web.push.apple.com.evil.example/x','https://web.push.apple.com:8080/x','https://someone@web.push.apple.com/x'])assert.equal(subscription({endpoint,keys}),false)});

// Exercise the real front-end click handlers with synthetic device and network fixtures.
const {test}=require('node:test');
const fs=require('node:fs');
const {webcrypto}=require('node:crypto');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../public/reminders.js'),'utf8');
const DATE='2026-12-04';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function waitFor(fn){
 for(let i=0;i<200;i++){if(fn())return;await flush()}
 assert.ok(fn(),'expected UI/network state was not reached');
}
function launch({enabled=false,withVault=true,failRegistration=false,permission='granted'}={}){
 const nodes=new Map();
 function $(id){
  if(!nodes.has(id))nodes.set(id,{textContent:'',disabled:false,replaceChildren(){},append(){}});
  return nodes.get(id);
 }
 const cfg=new Map([['tameio_reminders_device_v1',JSON.stringify({enabled,custom:[]})]]);
 if(withVault)cfg.set('tameio_vault_v1',JSON.stringify({key:'a'.repeat(64)}));
 const requests=[],subscription={endpoint:'https://web.push.apple.com/synthetic',toJSON(){return {endpoint:this.endpoint}},unsubscribe:async()=>true};
 const pushManager={getSubscription:async()=>enabled?subscription:null,subscribe:async()=>subscription};
 const ctx={
  $,state:{bills:[{name:'Ενοίκιο',date:DATE,left:1},{name:'Εξοφλημένο',date:DATE,left:0},{name:'Παλιό',date:'2026-12-03',left:1}]},
  today:()=>DATE,billLeft:b=>b.left,validDate:()=>true,render(){},Notification:{permission},crypto:webcrypto,
  window:{PushManager:{},Notification:{permission},crypto:webcrypto,addEventListener(){}},
  navigator:{serviceWorker:{ready:Promise.resolve({pushManager}),addEventListener(){}}},
  location:{search:''},document:{addEventListener(){},createElement(){return {append(){}}}},
  localStorage:{getItem:k=>cfg.get(k)??null,setItem:(k,v)=>cfg.set(k,v)},
  fetch:async(url,opt={})=>{
   const route=new URL(url).pathname;
   requests.push({route,method:opt.method??'GET',body:opt.body?JSON.parse(opt.body):undefined,authorization:opt.headers?.Authorization});
   if(route==='/push/key')return {ok:true,json:async()=>({publicKey:'AQID'})};
   if(route==='/push/device'&&failRegistration)return {ok:false,status:503};
   return {ok:true,json:async()=>({ok:true})};
  },
  setTimeout,clearTimeout,AbortSignal,URLSearchParams,TextEncoder,Uint8Array,atob
 };
 vm.runInNewContext(source,ctx,{filename:'public/reminders.js'});
 return {$,requests,cfg};
}
test('enable from real button registers unpaid due dates before offering a working test',async()=>{
 const {$,requests}=launch();
 await waitFor(()=>$('pushStatus').textContent.includes('Πάτησε'));
 $('pushEnable').onclick();
 await waitFor(()=>$('pushStatus').textContent.includes('Ενεργές')&&!$('pushTest').disabled);
 const registration=requests.find(r=>r.route==='/push/device');
 assert.equal(registration.method,'PUT');
 assert.match(registration.authorization,/^Bearer [a-f0-9]{64}$/);
 assert.deepEqual(registration.body.reminders,[{name:'Ενοίκιο',date:DATE,monthly:false}]);
 await $('pushTest').onclick();
 assert.deepEqual(requests.map(r=>r.route),['/push/key','/push/device','/push/test']);
 assert.match($('pushStatus').textContent,/εστάλη στην υπηρεσία της συσκευής/);
});
test('existing enabled installation retries server registration on open',async()=>{
 const {$,requests}=launch({enabled:true});
 await waitFor(()=>$('pushStatus').textContent.includes('Ενεργές'));
 assert.deepEqual(requests.map(r=>r.route),['/push/key','/push/device']);
});
test('a session without a vault does not claim successful registration or send a test',async()=>{
 const {$,requests}=launch({enabled:true,withVault:false});
 await waitFor(()=>$('pushStatus').textContent.includes('Συνδέσου'));
 await $('pushTest').onclick();
 assert.deepEqual(requests.map(r=>r.route),['/push/key']);
 assert.match($('pushStatus').textContent,/Συνδέσου πρώτα/);
});
test('a failed device PUT reports the failure and never claims the test was sent',async()=>{
 const {$,requests}=launch({enabled:true,failRegistration:true});
 await waitFor(()=>$('pushStatus').textContent.includes('Δεν ολοκληρώθηκε')&&!$('pushTest').disabled);
 await $('pushTest').onclick();
 assert.deepEqual(requests.map(r=>r.route),['/push/key','/push/device','/push/device']);
 assert.match($('pushStatus').textContent,/Δεν ολοκληρώθηκε/);
});
test('revoked OS notification permission prevents registration and test',async()=>{
 const {$,requests}=launch({enabled:true,permission:'denied'});
 await waitFor(()=>$('pushStatus').textContent.includes('έχουν αποκλειστεί'));
 await $('pushTest').onclick();
 assert.deepEqual(requests.map(r=>r.route),['/push/key']);
 assert.match($('pushStatus').textContent,/έχουν αποκλειστεί/);
});
