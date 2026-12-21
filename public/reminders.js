'use strict';
(()=>{
const card=$('pushCard');if(!card)return;
const API='https://to-tameio-mou-sync.onrender.com/push',STORE='tameio_reminders_device_v1',META='tameio_vault_v1';
let cfg={enabled:false,custom:[]},reg=null,sub=null,publicKey=null,last='',timer=0,queue=Promise.resolve(),pending=false;
try{const x=JSON.parse(localStorage.getItem(STORE));if(x&&Array.isArray(x.custom))cfg={enabled:!!x.enabled,custom:x.custom.filter(r=>r&&typeof r.id==='string'&&typeof r.name==='string'&&r.name.length<=120&&validDate(r.date)&&typeof r.monthly==='boolean').slice(0,100)}}catch{}
function persist(){localStorage.setItem(STORE,JSON.stringify(cfg))}
const status=s=>$('pushStatus').textContent=s;
function supported(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&!!window.crypto?.subtle}
function root(){try{const m=JSON.parse(localStorage.getItem(META));return /^[a-f0-9]{64}$/.test(m?.key||'')?m.key:null}catch{return null}}
async function token(key){if(!key)throw Error('Συνδέσου πρώτα στο online Ταμείο από τις Ρυθμίσεις.');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('tameio-auth-v1:'+key)))].map(b=>b.toString(16).padStart(2,'0')).join('')}
async function call(path,method,data,key=root()){const t=await token(key);const r=await fetch(API+path,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify(data),cache:'no-store',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(90000):undefined});if(!r.ok)throw Error(r.status===401?'Σύνδεσε και συγχρόνισε πρώτα το online Ταμείο.':r.status===429?'Περίμενε λίγα λεπτά και δοκίμασε ξανά.':'Δεν ολοκληρώθηκε η ενημέρωση ειδοποιήσεων.');return r.json()}
function reminders(){return [...state.bills.filter(b=>billLeft(b)>0&&b.date>=today()).map(b=>({name:String(b.name).slice(0,120),date:b.date,monthly:false})),...cfg.custom.filter(r=>r.monthly||r.date>=today()).map(({name,date,monthly})=>({name,date,monthly}))].filter(x=>x.name.trim()).slice(0,500)}
function paint(){const count=state.bills.filter(b=>billLeft(b)>0&&b.date>=today()).length;$('pushBillCount').textContent=count+' ανεξόφλητες υποχρεώσεις με σημερινή ή μελλοντική προθεσμία.';$('pushCustomList').replaceChildren();for(const r of cfg.custom){const row=document.createElement('div');row.className='row';const text=document.createElement('p');text.textContent=r.name+' · '+prettyDate(r.date)+(r.monthly?' · Κάθε μήνα':' · Μία φορά');const b=document.createElement('button');b.type='button';b.textContent='Αφαίρεση υπενθύμισης';b.className='danger';b.onclick=()=>{cfg.custom=cfg.custom.filter(x=>x.id!==r.id);persist();paint();scheduleSync()};row.append(text,b);$('pushCustomList').append(row)}$('pushEnable').disabled=pending||!reg||!publicKey;$('pushEnable').textContent=cfg.enabled?'Επανασύνδεση ειδοποιήσεων':'Ενεργοποίηση ειδοποιήσεων';$('pushTest').disabled=pending||!cfg.enabled||!sub;$('pushDisable').disabled=pending||!cfg.enabled}
function update(force=false){queue=queue.catch(()=>{}).then(async()=>{if(!cfg.enabled||!sub)return false;if(Notification.permission==='denied'){last='';status('Οι ειδοποιήσεις έχουν αποκλειστεί. Ενεργοποίησέ τες στις ρυθμίσεις της συσκευής.');return false}const key=root();if(!key){status('Συνδέσου πρώτα στο online Ταμείο από τις Ρυθμίσεις.');return false}const rs=reminders(),sig=JSON.stringify([sub.endpoint,rs,key]);if(!force&&sig===last)return true;try{await call('/device','PUT',{subscription:sub.toJSON(),reminders:rs},key);last=sig;status('Ενεργές ειδοποιήσεις · ενημερώθηκαν '+rs.length+' προθεσμίες.');return true}catch(e){status(e.message);throw e}});return queue}
function scheduleSync(){clearTimeout(timer);timer=setTimeout(()=>update().catch(()=>{}),500)}
function bytes(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
async function init(){if(!supported()){status('Στο iPhone άνοιξε το Ταμείο από το εικονίδιο της αρχικής οθόνης (Safari → Κοινή χρήση → Προσθήκη στην οθόνη Αφετηρίας).');return}try{const [r,k]=await Promise.all([navigator.serviceWorker.ready,fetch(API+'/key',{cache:'no-store',signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(90000):undefined}).then(r=>{if(!r.ok)throw Error('Η υπηρεσία ειδοποιήσεων δεν είναι ακόμη διαθέσιμη.');return r.json()})]);reg=r;publicKey=bytes(k.publicKey);sub=await reg.pushManager.getSubscription();if(cfg.enabled&&sub){status('Ελέγχονται οι ειδοποιήσεις…');await update(true).catch(()=>{})}else{if(cfg.enabled){cfg.enabled=false;persist()}status(Notification.permission==='denied'?'Οι ειδοποιήσεις έχουν αποκλειστεί. Ενεργοποίησέ τες στις ρυθμίσεις της συσκευής.':'Πάτησε Ενεργοποίηση για να επιτρέψεις ειδοποιήσεις.')}paint()}catch(e){status(e.message||'Δεν είναι διαθέσιμη η υπηρεσία. Άνοιξε ξανά την εφαρμογή.');paint()}}
$('pushEnable').onclick=()=>{
 if(!root())return status('Συνδέσου πρώτα στο online Ταμείο από τις Ρυθμίσεις.');
 if(!reg||!publicKey||pending)return;
 pending=true;paint();
 // Call subscribe directly inside the tap, before any asynchronous network operation.
 let p;try{p=sub?Promise.resolve(sub):reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey})}catch(e){pending=false;paint();status('Δεν επιτράπηκαν οι ειδοποιήσεις.');return}
 p.then(async s=>{sub=s;cfg.enabled=true;persist();await update(true)}).catch(e=>status(e.message||'Δεν επιτράπηκαν οι ειδοποιήσεις.')).finally(()=>{pending=false;paint()})
};
$('pushTest').onclick=async()=>{if(!sub||pending)return;pending=true;paint();try{if(!await update())return;await call('/test','POST',{subscription:sub.toJSON()});status('Η δοκιμαστική ειδοποίηση εστάλη στην υπηρεσία της συσκευής. Έλεγξε το κέντρο ειδοποιήσεων.')}catch(e){status(e.message)}finally{pending=false;paint()}};
async function disable(key=root()){clearTimeout(timer);cfg.enabled=false;try{persist()}catch{}const old=sub;sub=null;last='';if(old){const data={subscription:old.toJSON()};try{await old.unsubscribe()}catch{}try{await queue.catch(()=>{});if(key)await call('/disable','POST',data,key)}catch{}}status('Οι ειδοποιήσεις απενεργοποιήθηκαν στη συσκευή.');paint()}
$('pushDisable').onclick=()=>disable();
window.tameioPushLogout=()=>{const key=root();disable(key).catch(()=>{})};
$('pushForm').onsubmit=e=>{e.preventDefault();const name=$('pushName').value.trim(),date=$('pushDate').value,monthly=$('pushMonthly').checked;if(!name||name.length>120||!validDate(date)||date<today()||cfg.custom.length>=100){status('Έλεγξε την περιγραφή, τη μελλοντική ημερομηνία και το όριο υπενθυμίσεων.');return}if(cfg.custom.some(r=>r.name===name&&r.date===date&&r.monthly===monthly)){status('Αυτή η υπενθύμιση υπάρχει ήδη.');return}cfg.custom.push({id:uid(),name,date,monthly});persist();$('pushForm').reset();$('pushDate').value=today();paint();scheduleSync();if(!cfg.enabled)status('Η υπενθύμιση αποθηκεύτηκε στη συσκευή. Ενεργοποίησε τις ειδοποιήσεις για αποστολή.')};
const previousRender=render;render=function(){previousRender();paint();scheduleSync()};
window.addEventListener('online',()=>{if(!reg||!publicKey)init();else update(true).catch(()=>{})});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!reg||!publicKey)init();else scheduleSync()}});
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='payment-reminder')go('bills')});
if(new URLSearchParams(location.search).has('paymentReminder'))go('bills');
$('pushDate').value=today();paint();init();
})();
/* Έκδοση 5.41: φόρτωση κάρτας Χρέη 3 μηνών (με προστασία διπλής φόρτωσης στο debt-board.js). */
(()=>{const s=document.createElement('script');s.src='./debt-board.js?v=542';s.defer=true;document.body?.appendChild(s);})();
(()=>{const fix=()=>{document.querySelectorAll?.('body *')?.forEach(el=>{if(el.children.length===0&&el.textContent.includes('5.40'))el.textContent=el.textContent.replace('5.40','5.41');});};fix();setTimeout(fix,1000);})();
