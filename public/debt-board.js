'use strict';
/* Χρέη 3 μηνών: μικρή κάρτα στην Αρχική και στις Οφειλές. Ξεχωριστή καταγραφή (state.debtBoard) στο ίδιο αποθηκευμένο/συγχρονισμένο Ταμείο. Η πληρωμή μειώνει μόνο το υπόλοιπο: δεν δημιουργεί έξοδο, έσοδο ή Υποχρέωση, ώστε τα 750 € να μην διπλομετριούνται. Τα ποσά εδώ είναι σε ευρώ (όχι λεπτά). */
(function(){
if(window.__debtBoardLoaded)return;window.__debtBoardLoaded=true;
try{
const PEOPLE=[{id:'mother',name:'Μαμά',total:150},{id:'dionysis',name:'κ. Διονύσης',total:600}];
const MONTHS=3;
const round=v=>Math.round(Number(v||0)*100)/100;
const fmt=new Intl.NumberFormat('el-GR',{style:'currency',currency:'EUR'});
const money=v=>fmt.format(round(v));
const todayISO=()=>{const t=(typeof today==='function'?today():'');return /^\d{4}-\d{2}-\d{2}$/.test(t)?t:new Date().toISOString().slice(0,10);};
const escHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function seed(){return{version:1,months:MONTHS,started:todayISO(),items:PEOPLE.map(p=>({id:p.id,name:p.name,total:p.total,paid:0})),payments:[]};}
function normalize(b){
if(!b||typeof b!=='object'||!Array.isArray(b.items))return null;
const items=PEOPLE.map(p=>{const f=b.items.find(x=>x&&x.id===p.id)||{};return{id:p.id,name:p.name,total:p.total,paid:Math.min(p.total,Math.max(0,round(f.paid)))};});
const payments=Array.isArray(b.payments)?b.payments.filter(x=>x&&PEOPLE.some(p=>p.id===x.personId)&&Number(x.amount)>0).map(x=>({id:String(x.id||''),personId:x.personId,amount:round(x.amount),date:String(x.date||'')})):[];
return{version:1,months:MONTHS,started:/^\d{4}-\d{2}-\d{2}$/.test(b.started||'')?b.started:todayISO(),items,payments};
}
function ensure(){const n=normalize(state.debtBoard);state.debtBoard=n||seed();return state.debtBoard;}
function totals(b){const total=round(b.items.reduce((s,x)=>s+x.total,0));const paid=round(b.items.reduce((s,x)=>s+x.paid,0));return{total,paid,left:round(total-paid)};}
function dueText(b){const d=new Date(b.started+'T12:00:00');if(isNaN(d))return'';d.setMonth(d.getMonth()+MONTHS);return d.toLocaleDateString('el-GR');}
if(typeof valid==='function'){const oldValid=valid;valid=function(x){return oldValid(x)&&(!x||x.debtBoard===undefined||!!normalize(x.debtBoard));};}
if(typeof mergedBackup==='function'){const oldMerge=mergedBackup;mergedBackup=function(a,b){const r=oldMerge(a,b);const x=normalize(a&&a.debtBoard);const y=normalize(b&&b.debtBoard);let board;if(x&&y){const byId=new Map();[...x.payments,...y.payments].forEach(p=>byId.set(p.id||(p.personId+p.date+p.amount),p));const payments=[...byId.values()];if(payments.length){board={...x,payments};board.items=PEOPLE.map(p=>({id:p.id,name:p.name,total:p.total,paid:Math.min(p.total,round(payments.filter(q=>q.personId===p.id).reduce((s,q)=>s+q.amount,0)))}));}else board=totals(y).paid>totals(x).paid?y:x;}else board=x||y||seed();if(r&&r.next)r.next.debtBoard=board;return r;};}
let openForm=false;
function style(){if(document.getElementById('debtBoardStyle'))return;const s=document.createElement('style');s.id='debtBoardStyle';s.textContent='.debt-board{margin:14px 0}.debt-board-head{width:100%;display:flex;justify-content:space-between;align-items:center;gap:12px;background:none;border:0;padding:0;text-align:left;cursor:pointer;color:inherit;font:inherit}.debt-board-head strong{font-size:1.05rem}.debt-board-head small{display:block;opacity:.75;margin-top:2px}.debt-board-left{text-align:right}.debt-board-left strong{font-size:1.45rem}.debt-board-rows{display:grid;gap:6px;margin:12px 0 8px}.debt-board-rows>div{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.debt-board-rows small{opacity:.75}.debt-board-bar{height:8px;border-radius:99px;background:rgba(127,127,127,.25);overflow:hidden}.debt-board-bar i{display:block;height:100%;background:#c0392b;border-radius:99px}.debt-board-note{margin:8px 0 0;font-size:.86rem;opacity:.85}.debt-board-form{display:grid;gap:10px;margin-top:12px}.debt-board-form label{display:grid;gap:4px;font-size:.9rem}';document.head.appendChild(s);}
function cardHTML(b){
const t=totals(b);const pct=t.total?Math.min(100,t.paid/t.total*100):0;const due=dueText(b);
return '<button type="button" class="debt-board-head" data-debt-toggle aria-expanded="'+openForm+'"><span><strong>💳 Χρέη 3 μηνών</strong><small>Πάτα για καταχώριση πληρωμής</small></span><span class="debt-board-left"><small>Υπόλοιπο</small><strong>'+money(t.left)+'</strong></span></button>'
+'<div class="debt-board-rows">'+b.items.map(x=>'<div><span>'+escHtml(x.name)+' <small>'+money(x.total/MONTHS)+'/μήνα</small></span><span><strong>'+money(round(x.total-x.paid))+'</strong> <small>από '+money(x.total)+'</small></span></div>').join('')+'</div>'
+'<div class="debt-board-bar"><i style="width:'+pct+'%"></i></div>'
+'<p class="debt-board-note">Σύνολο '+money(t.total)+' · '+money(t.total/MONTHS)+'/μήνα για '+MONTHS+' μήνες'+(due?' · έως '+due:'')+' · Πληρωμένα '+money(t.paid)+'. Δεν προστίθεται στα έξοδα/έσοδα ούτε στις Υποχρεώσεις.</p>'
+(openForm?'<form class="debt-board-form" data-debt-form><label>Σε ποιον<select name="person">'+b.items.map(x=>'<option value="'+x.id+'"'+(x.paid>=x.total?' disabled':'')+'>'+escHtml(x.name)+' — υπόλοιπο '+money(round(x.total-x.paid))+'</option>').join('')+'</select></label><label>Ποσό πληρωμής (€)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required placeholder="π.χ. 50"></label><button class="primary" type="submit">Αφαίρεση από το υπόλοιπο</button>'+(b.payments.length?'<button type="button" data-debt-undo>Αναίρεση τελευταίας πληρωμής</button>':'')+'</form>':'');
}
function mount(id,parent,before){let el=document.getElementById(id);if(!el&&parent){el=document.createElement('section');el.id=id;el.className='card debt-board';if(before&&before.parentNode===parent)parent.insertBefore(el,before);else parent.appendChild(el);}return el;}
function draw(){
style();const b=ensure();const cards=[];
const home=document.getElementById('home');if(home)cards.push(mount('debtBoardHome',home,home.querySelector('.dashboard-links')));
const bills=document.getElementById('bills');if(bills){const head=bills.querySelector('.page-head');cards.push(mount('debtBoardBills',bills,head?head.nextSibling:bills.firstChild));}
if(!cards.length&&document.body)cards.push(mount('debtBoardHome',document.body,null));
cards.filter(Boolean).forEach(el=>{el.innerHTML=cardHTML(b);});
}
document.addEventListener('click',e=>{
if(e.target.closest('[data-debt-toggle]')){openForm=!openForm;draw();return;}
if(e.target.closest('[data-debt-undo]')){const b=ensure();const last=b.payments.pop();if(!last)return;const item=b.items.find(x=>x.id===last.personId);if(item)item.paid=round(Math.max(0,item.paid-last.amount));save();}
});
document.addEventListener('submit',e=>{
const f=e.target.closest('[data-debt-form]');if(!f)return;e.preventDefault();
const b=ensure();const item=b.items.find(x=>x.id===f.person.value);const amount=round(String(f.amount.value).replace(',','.'));
if(!item||!(amount>0))return;
const left=round(item.total-item.paid);
if(amount>left){alert('Το ποσό είναι μεγαλύτερο από το υπόλοιπο για '+item.name+' ('+money(left)+').');return;}
item.paid=round(item.paid+amount);
b.payments.push({id:'debt-'+Date.now().toString(36),personId:item.id,amount,date:todayISO()});
openForm=false;save();
});
if(typeof render==='function'){const oldRender=render;render=function(){const r=oldRender.apply(this,arguments);try{draw();}catch(err){console.warn('debt-board',err);}return r;};}
ensure();draw();
}catch(e){console.error('debt-board',e);const d=document.createElement('div');d.className='card debt-board';d.textContent='💳 Χρέη 3 μηνών: σφάλμα φόρτωσης ('+e.message+')';(document.getElementById('home')||document.body).appendChild(d);}
})();
