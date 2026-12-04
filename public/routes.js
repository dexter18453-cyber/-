'use strict';
(()=>{
const ROUTE_KEY='tameio_route_local_v1',states={pending:'Σε αναμονή',done:'Παραδόθηκε',failed:'Δεν παραδόθηκε',absent:'Απουσία πελάτη'};
const panel=$('routePage');if(!panel)return;
let route=null,frame=null,ocrFile=null,ocrTimeout=null,ocrExpected=0;
function validStop(s){return s&&typeof s.id==='string'&&Number.isInteger(s.no)&&s.no>0&&s.no<=9999&&typeof s.address==='string'&&s.address.length<=180&&typeof s.area==='string'&&s.area.length<=80&&typeof s.eta==='string'&&s.eta.length<=20&&Number.isInteger(s.parcels)&&s.parcels>=0&&s.parcels<=999&&Object.hasOwn(states,s.status)&&validMoney(s.tip)&&(!s.at||Number.isSafeInteger(s.at))}
function validRoute(x){return x&&typeof x.id==='string'&&validDate(x.date)&&x.date<=today()&&typeof x.number==='string'&&x.number.length<=30&&Array.isArray(x.stops)&&x.stops.length<=500&&x.stops.every(validStop)&&new Set(x.stops.map(s=>s.no)).size===x.stops.length}
function load(){try{const x=JSON.parse(localStorage.getItem(ROUTE_KEY));return validRoute(x)?x:null}catch{return null}}
route=load();
function newStop(no,address='',area='',eta='',parcels=0){return{id:uid(),no,address:address.slice(0,180),area:area.slice(0,80),eta:eta.slice(0,20),parcels,status:'pending',tip:0,at:null}}
function stats(x){const done=x.stops.filter(s=>s.status==='done'),failed=x.stops.filter(s=>s.status==='failed'),absent=x.stops.filter(s=>s.status==='absent');return{id:x.id,date:x.date,total:x.stops.length,done:done.length,failed:failed.length,absent:absent.length,pending:x.stops.length-done.length-failed.length-absent.length,parcels:sum(done,s=>s.parcels),tip:sum(done,s=>s.tip),closed:!!x.closed}}
function validReport(r){return r&&typeof r.id==='string'&&validDate(r.date)&&r.date<=today()&&['total','done','failed','absent','pending','parcels','tip'].every(k=>validMoney(r[k]))&&r.total===r.done+r.failed+r.absent+r.pending&&typeof r.closed==='boolean'}
const oldValid=valid;valid=function(x){return oldValid(x)&&(x.routeReports===undefined||Array.isArray(x.routeReports)&&x.routeReports.length<=10000&&x.routeReports.every(validReport)&&new Set(x.routeReports.map(r=>r.id)).size===x.routeReports.length)};
const oldMerge=mergedBackup;mergedBackup=function(local,other,use){const r=oldMerge(local,other,use),m=new Map((local.routeReports||[]).map(x=>[x.id,x]));for(const x of other.routeReports||[]){if(m.has(x.id)){if(JSON.stringify(m.get(x.id))!==JSON.stringify(x))r.conflicts++;continue}m.set(x.id,x)}r.next.routeReports=[...m.values()];return r};
function report(x){if(error)return;const r=stats(x),rows=state.routeReports||[],prev=rows.find(y=>y.id===r.id);if(prev&&JSON.stringify(prev)===JSON.stringify(r))return;state.routeReports=[...rows.filter(y=>y.id!==r.id),r];save()}
function persist(x){if(!validRoute(x)){alert('Έλεγξε τις στάσεις.');return false}try{localStorage.setItem(ROUTE_KEY,JSON.stringify(x));route=x;report(x);renderRoute();return true}catch{alert('Δεν αποθηκεύτηκε το δρομολόγιο.');return false}}
function escAttr(x){return esc(x)}
function maps(s){return 'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(s.address+(s.area?', '+s.area:'')+', Ελλάδα')+'&travelmode=driving'}
function renderRoute(){
 const rows=state.routeReports||[],history=$('routeReportHistory');
 history.innerHTML=rows.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>{const work=state.entries.filter(e=>e.kind==='income'&&e.source==='Πλαίσιο'&&e.date===r.date),hours=typeof hoursForDay==='function'?hoursForDay('Πλαίσιο',r.date,work):0;return '<div class="row"><div><b>'+prettyDate(r.date)+'</b><b>'+r.done+'/'+r.total+' παραδόσεις</b></div><small>Απουσία '+r.absent+' · Αποτυχία '+r.failed+' · Αναμονή '+r.pending+' · Δέματα '+r.parcels+'</small><small>Tips στάσεων '+money(r.tip)+' · Ώρες εργασίας '+(hours>0?hours.toFixed(2):'—')+' · Μεροκάματο '+money(sum(work,wageNet))+'</small></div>'}).join('')||'<p>Δεν υπάρχουν ακόμη αναφορές.</p>';
 $('routeCurrent').hidden=!route;$('routeClose').hidden=!route;
 if(!route){$('routeTitle').textContent='Δεν έχεις ενεργό δρομολόγιο';$('routeSummary').textContent='';$('routeStops').innerHTML='';return}
 const q=stats(route),filter=$('routeFilter').value||'all';$('routeTitle').textContent='Δρομολόγιο '+(route.number||'')+' · '+prettyDate(route.date);
 $('routeSummary').innerHTML='<div class="grid">'+[['Στάσεις',q.total],['Παραδόθηκαν',q.done],['Αποτυχίες / απουσίες',q.failed+q.absent],['Απομένουν',q.pending],['Δέματα παραδόθηκαν',q.parcels],['Tips στάσεων',money(q.tip)]].map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div><progress max="'+Math.max(1,q.total)+'" value="'+(q.total-q.pending)+'"></progress>';
 $('routeStops').innerHTML=route.stops.filter(s=>filter==='all'||filter===s.status).map(s=>'<div class="row"><div><b>#'+s.no+' · '+esc(s.address||'Χωρίς διεύθυνση')+'</b><b>'+states[s.status]+'</b></div><small>'+esc(s.area)+' · '+esc(s.eta||'Χωρίς ώρα')+' · '+s.parcels+' δέματα'+(s.at?' · '+new Date(s.at).toLocaleTimeString('el-GR',{hour:'2-digit',minute:'2-digit'}):'')+'</small>'+(addressOK(s.address,s.area,s.eta,s.parcels)?'<a href="'+escAttr(maps(s))+'" target="_blank" rel="noopener noreferrer" style="display:block;margin:10px 0;font-weight:700">Πλοήγηση με Google Maps</a>':'<small>Συμπλήρωσε πρώτα διεύθυνση.</small>')+'<div class="grid"><button data-route-id="'+esc(s.id)+'" data-route-action="done">Παραδόθηκε</button><button data-route-id="'+esc(s.id)+'" data-route-action="absent">Απουσία</button><button data-route-id="'+esc(s.id)+'" data-route-action="failed">Δεν παραδόθηκε</button><button data-route-id="'+esc(s.id)+'" data-route-action="pending">Αναμονή</button></div><button data-route-id="'+esc(s.id)+'" data-route-action="edit">Διόρθωση</button>'+(s.status==='done'?'<button data-route-id="'+esc(s.id)+'" data-route-action="tip">Tip '+money(s.tip)+'</button>':'')+'</div>').join('')||'<p>Καμία στάση σε αυτή την κατάσταση.</p>';
}
function addressOK(address,area,eta,parcels){
 return typeof address==='string'&&address.length>=4&&address.length<=180&&/\p{L}{2}/u.test(address)&&/\d{1,4}\s*[Α-ΩA-Zα-ωa-z]?\s*$/u.test(address)&&!/\d{5,}/.test(address)&&typeof area==='string'&&/\p{L}{3}/u.test(area)&&!/\d/.test(area)&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(eta)&&Number.isInteger(parcels)&&parcels>=1&&parcels<=999
}
function normalizeRouteTime(value){
 const m=String(value||'').trim().match(/^([01]?\d|2[0-3])\s*[:.]\s*([0-5]\d)$/);
 return m?m[1].padStart(2,'0')+':'+m[2]:''
}
function parseRows(raw,onDuplicate){
 const rows=[],seen=new Set();
 for(const line of raw.split(/\r?\n/)){
  const clean=line.trim().replace(/[|¦]/g,' ').replace(/\s+/g,' ');if(!clean)continue;
  const cols=line.split(';').map(v=>v.trim());
  let no,address='',area='',eta='',parcels=0;
  if(cols.length===5&&/^\d{1,3}$/.test(cols[0])){
   no=Number(cols[0]);address=cols[1];area=cols[2];eta=normalizeRouteTime(cols[3]);parcels=/^\d{1,3}$/.test(cols[4])?Number(cols[4]):0;
  }else{
   const first=clean.match(/^(?:#\s*)?(\d{1,3})[.)]?\s+(.+)$/);if(!first)continue;no=Number(first[1]);
   const tail=first[2].match(/^(.+?)\s+([01]?\d|2[0-3])\s*[:.]\s*([0-5]\d)\s+(?:\S+\s+)*?(\d{1,3})$/);if(!tail)continue;
   eta=normalizeRouteTime(tail[2]+':'+tail[3]);parcels=Number(tail[4]);
   let before=tail[1].trim();
   const post=before.match(/(?:^|\s)(?:\d{5}|\d{3}\s\d{2})\s+(.+)$/);
   if(post)before=post[1].trim();
   else if(!/^[\p{L}]/u.test(before))continue; // No readable postcode: do not infer an address from unrelated leading numeric fields.
   const split=before.match(/^(.+?\d{1,4}[Α-ΩA-Zα-ωa-z]?)\s+([\p{L}][\p{L}\s.'’\-]+)$/u);if(!split)continue;
   address=split[1].trim();area=split[2].trim();
  }
  if(!no||!addressOK(address,area,eta,parcels))continue;if(seen.has(no)){onDuplicate?.(no);continue}seen.add(no);rows.push(newStop(no,address,area,eta,parcels));
 }
 return rows.sort((a,b)=>a.no-b.no).slice(0,500)
}
function expectedCount(){const n=Number($('routeExpected').value);return Number.isInteger(n)&&n>0&&n<=500?n:0}
function completeRows(rows){const n=expectedCount();return n>0&&rows.length===n&&rows.every((s,i)=>s.no===i+1)}
function corroboratedOCR(passes,expected){
 if(!Number.isInteger(expected)||expected<1||expected>500||!Array.isArray(passes)||passes.length<2)return null;
 const chosen=new Map();
 const canon=s=>JSON.stringify([s.address,s.area].map(v=>v.normalize('NFC').replace(/\s+/g,' ')).concat(s.eta,s.parcels));
 for(const pass of passes){
  if(!pass||typeof pass!=='object')continue;
  const reading=new Map();let duplicate=false;
  const layout=Array.isArray(pass.rows)?pass.rows.filter(r=>Array.isArray(r)&&r.length===5).map(r=>r.join('; ')).join('\n'):'';
  // Text and layout from the same recognition pass are one reading, not two.
  for(const raw of [typeof pass.text==='string'?pass.text:'',layout]){
   const rows=parseRows(raw,()=>{duplicate=true});
   if(duplicate)return null;
   for(const row of rows){
    if(row.no<1||row.no>expected)return null;
    const key=canon(row),prev=reading.get(row.no);
    if(prev&&prev.key!==key)return null;
    if(!prev)reading.set(row.no,{row,key});
   }
  }
  for(const [no,entry] of reading){
   const prev=chosen.get(no);
   if(prev){if(prev.key!==entry.key)return null;prev.count++}
   else chosen.set(no,{...entry,count:1});
  }
 }
 if(chosen.size!==expected)return null;
 const rows=[];
 for(let no=1;no<=expected;no++){
  const entry=chosen.get(no);if(!entry||entry.count<2)return null;
  rows.push(entry.row);
 }
 return rows;
}
function clearOCR(){clearTimeout(ocrTimeout);if(frame)frame.remove();frame=null;ocrFile=null;ocrExpected=0;$('routePhoto').value=''}
$('routePhoto').onchange=()=>{
 const f=$('routePhoto').files[0];if(!f)return;
 const expected=expectedCount();
 if(!expected){clearOCR();$('routeOCRStatus').textContent='Γράψε πρώτα πόσες στάσεις έχει συνολικά το χαρτί και ξαναδιάλεξε τη φωτογραφία.';$('routeExpected').focus();return}
 if(!confirm('Έχεις άδεια χρήσης του δρομολογίου στην προσωπική εφαρμογή; Η φωτογραφία θα διαβαστεί τοπικά, χωρίς αποθήκευση.')){$('routePhoto').value='';return}
 clearTimeout(ocrTimeout);if(frame)frame.remove();frame=null;ocrFile=f;ocrExpected=expected;
 if(f.size>18000000){clearOCR();alert('Η φωτογραφία είναι πολύ μεγάλη.');return}
 $('routeOCRStatus').textContent='Φόρτωση τοπικής αναγνώρισης…';frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-scripts');frame.hidden=true;frame.src='./route-ocr.html?v=530';document.body.appendChild(frame);
 ocrTimeout=setTimeout(()=>{clearOCR();$('routeOCRStatus').textContent='Η ανάγνωση δεν ολοκληρώθηκε. Τράβηξε νέα φωτογραφία ή προχώρησε με χειροκίνητη εισαγωγή.'},360000);
};
window.addEventListener('message',e=>{
 if(!frame||e.source!==frame.contentWindow||!e.data?.routeOCR)return;
 const x=e.data,status=$('routeOCRStatus');
 if(x.type==='ready'&&ocrFile){frame.contentWindow.postMessage({routeOCR:true,type:'read',file:ocrFile,expected:ocrExpected},'*');ocrFile=null}
 else if(x.type==='stage')status.textContent='Ανάγνωση '+x.stage+' από '+x.total+'…';
 else if(x.type==='progress')status.textContent='Αναγνώριση · '+Math.round((Number(x.progress)||0)*100)+'%';
 else if(x.type==='result'){
  const field=$('routeText'),rows=ocrExpected===expectedCount()?corroboratedOCR(x.passes,ocrExpected):null;
  if(!rows)status.textContent='Οι αναγνώσεις δεν συμφώνησαν σε όλες τις στάσεις. Δεν προστέθηκε τίποτα. Τράβηξε νέα φωτογραφία, ίσια, κοντά και χωρίς σκιές.';
  else if(field.value.trim())status.textContent='Η φωτογραφία διαβάστηκε, αλλά διατηρήθηκε η λίστα που έχεις ήδη. Αν θέλεις να την αντικαταστήσεις, φύλαξε το κείμενό σου, άδειασε το πεδίο και ξαναδιάλεξε τη φωτογραφία.';
  else{
   field.value=rows.map(s=>[s.no,s.address,s.area,s.eta,s.parcels].join('; ')).join('\n');
   status.textContent='Δύο αναγνώσεις συμφώνησαν για κάθε στάση ('+rows.length+'/'+ocrExpected+'). Σύγκρινε τη λίστα με το χαρτί πριν την εισαγωγή.';
  }
  clearOCR();
 }else if(x.type==='error'){status.textContent=String(x.message||'Αποτυχία αναγνώρισης');clearOCR()}
});
$('routePasteList').onclick=async()=>{
 const field=$('routeText');
 try{const raw=await navigator.clipboard.readText();if(!raw.trim()||raw.length>100000)throw Error('empty');
 const rows=parseRows(raw);if(!rows.length){field.focus();toast('Επικόλλησε τη λίστα στο πεδίο.');return}
 field.value=raw;const count=expectedCount();$('routeOCRStatus').textContent='Έτοιμη λίστα: '+rows.length+' από '+(count||'?')+' έγκυρες στάσεις. Έλεγξε με το χαρτί και πάτησε Εισαγωγή ελεγμένων στάσεων.';
 field.scrollIntoView({block:'center'});
 }catch{field.focus();toast('Κράτησε πατημένο το πεδίο και επίλεξε Επικόλληση.')}
};
$('routeParse').onclick=()=>{
 const rows=parseRows($('routeText').value);if(!completeRows(rows)){alert('Η εισαγωγή δεν είναι πλήρης. Δήλωσε πόσες στάσεις έχει το χαρτί και συμπλήρωσε όλες τις γραμμές με σειρά, διεύθυνση, περιοχή, ώρα και δέματα. Αναγνωρίστηκαν '+rows.length+'.');return}
 if(route&&route.stops.length){if(route.stops.some(s=>s.status!=='pending'||s.tip)){alert('Υπάρχουν καταχωρισμένες παραδόσεις. Δεν γίνεται αντικατάσταση.');return}if(!confirm('Αντικατάσταση του λανθασμένου δρομολογίου χωρίς ολοκληρωμένες παραδόσεις;'))return}
 if(!confirm('Εισαγωγή '+rows.length+' στάσεων; Επιβεβαίωσε ότι οι διευθύνσεις και ο αριθμός τους είναι σωστά.'))return;
 if(persist({id:route?.id||uid(),number:$('routeNumber').value.trim().slice(0,30),date:today(),stops:rows,closed:false})){$('routeText').value='';$('routeOCRStatus').textContent='Εισαγωγή ολοκληρώθηκε.'}
};
$('routeManual').onclick=()=>{const no=route?Math.max(0,...route.stops.map(s=>s.no))+1:1,address=prompt('Διεύθυνση στάσης');if(address===null||!address.trim())return;const area=prompt('Περιοχή','');if(area===null)return;const eta=prompt('Προγραμματισμένη ώρα (προαιρετικά)','');if(eta===null)return;const raw=prompt('Αριθμός δεμάτων','1');if(raw===null||!/^\d{1,3}$/.test(raw.trim()))return;
 if(/\d{8,}/.test(address)||/\d{8,}/.test(area))return alert('Μην καταχωρίζεις τηλέφωνα ή ονόματα πελατών.');
 const x=route||{id:uid(),date:today(),number:$('routeNumber').value.trim().slice(0,30),stops:[],closed:false};persist({...x,stops:[...x.stops,newStop(no,address.trim(),area.trim(),eta,Number(raw))]})
};
$('routeFilter').onchange=renderRoute;
$('routeImportText').onchange=async()=>{const f=$('routeImportText').files[0];if(!f||f.size>100000)return;try{$('routeText').value=await f.text();$('routeOCRStatus').textContent='Ελέγξτε το εισαγόμενο κείμενο και τον αριθμό στάσεων.'}catch{alert('Δεν διαβάστηκε το αρχείο.')}finally{$('routeImportText').value=''}};
panel.addEventListener('click',e=>{const b=e.target.closest('button[data-route-action]');if(!b||!route)return;const s=route.stops.find(x=>x.id===b.dataset.routeId);if(!s)return;let next={...s},act=b.dataset.routeAction;
 if(act==='edit'){const address=prompt('Διεύθυνση',s.address);if(address===null)return;const area=prompt('Περιοχή',s.area);if(area===null)return;const eta=prompt('Ώρα',s.eta);if(eta===null)return;const n=prompt('Δέματα',String(s.parcels));if(n===null||!/^\d{1,3}$/.test(n.trim())||/\d{8,}/.test(address)||/\d{8,}/.test(area))return;next={...next,address:address.slice(0,180),area:area.slice(0,80),eta:eta.slice(0,20),parcels:Number(n)}}
 else if(act==='tip'){const raw=prompt('Φιλοδώρημα αυτής της στάσης (ευρώ)',euro(s.tip));if(raw===null||!/^\d+(?:[.,]\d{1,2})?$/.test(raw.trim())||!validMoney(cents(raw)))return;next.tip=cents(raw)}
 else if(Object.hasOwn(states,act)){if(s.status===act)return;next.status=act;next.at=act==='pending'?null:Date.now();if(act!=='done'&&s.tip&&!confirm('Η αλλαγή κατάστασης θα μηδενίσει το tip αυτής της στάσης.'))return;if(act!=='done')next.tip=0}
 persist({...route,stops:route.stops.map(x=>x.id===next.id?next:x)})
});
$('routeClose').onclick=()=>{if(!route)return;const q=stats(route);if(!confirm('Κλείσιμο δρομολογίου; '+q.pending+' στάσεις σε αναμονή. Θα διαγραφούν οι διευθύνσεις από τη συσκευή και θα παραμείνουν μόνο τα στατιστικά. Το χρονόμετρο δεν θα σταματήσει.'))return;
 if(error)return alert('Πρόβλημα αποθήκευσης. Μην κλείσεις ακόμη.');report({...route,closed:true});if(error)return;localStorage.removeItem(ROUTE_KEY);route=null;$('routeText').value='';clearOCR();renderRoute();toast('Το δρομολόγιο έκλεισε. Τα στατιστικά διατηρήθηκαν.')
};

// Move only the active route between browser storage containers. Never copy a vault key or ledger.
function routeTransferCopy(){
 if(!route){alert('Δεν υπάρχει ενεργό δρομολόγιο για μεταφορά.');return}
 const payload={v:1,route:{id:route.id,date:route.date,number:route.number,closed:false,stops:route.stops.map(s=>({id:s.id,no:s.no,address:s.address,area:s.area,eta:s.eta,parcels:s.parcels,status:s.status,tip:s.tip,at:s.at||null}))}};
 const raw=JSON.stringify(payload);$('routeTransferText').value=raw;$('routeTransferPanel').open=true;
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(raw).then(()=>toast('Αντιγράφηκε μόνο το δρομολόγιο. Άνοιξε την υπάρχουσα εφαρμογή.')).catch(()=>{$('routeTransferText').focus();$('routeTransferText').select();alert('Αντέγραψε το επιλεγμένο κείμενο.')});
 else{$('routeTransferText').focus();$('routeTransferText').select();alert('Αντέγραψε το επιλεγμένο κείμενο.')}
}
function routeTransferImport(raw){
 if(error)return alert('Υπάρχει πρόβλημα στο Ταμείο. Δεν έγινε μεταφορά.');
 try{
  if(typeof raw!=='string'||raw.length>500000)throw Error('size');
  const p=JSON.parse(raw),x=p.route;
  if(p.v!==1||!validRoute(x)||x.closed||!x.stops.length||new Set(x.stops.map(s=>s.id)).size!==x.stops.length||x.stops.some(s=>!addressOK(s.address,s.area,s.eta,s.parcels)))throw Error('data');
  // Whitelist fields so no unexpected personal data can be carried into storage.
  let incoming={id:x.id,date:x.date,number:x.number,closed:false,stops:x.stops.map(s=>({id:s.id,no:s.no,address:s.address,area:s.area,eta:s.eta,parcels:s.parcels,status:s.status,tip:s.tip,at:s.at||null}))};
  if((state.routeReports||[]).some(r=>r.id===incoming.id&&r.closed))return alert('Το δρομολόγιο έχει ήδη κλείσει σε αυτό το Ταμείο.');
  if(route){
   const same=route.date===incoming.date&&route.number===incoming.number&&route.stops.length===incoming.stops.length&&route.stops.every(s=>incoming.stops.some(t=>t.no===s.no&&t.address===s.address&&t.area===s.area&&t.parcels===s.parcels));
   if(same){
    const combined=[];for(const s of route.stops){const t=incoming.stops.find(z=>z.no===s.no);if(s.status!=='pending'&&t.status!=='pending'&&(s.status!==t.status||s.tip!==t.tip)){return alert('Υπάρχει διαφορετική καταχώριση στη στάση '+s.no+'. Δεν άλλαξε τίποτα.')}
     combined.push(s.status!=='pending'?s:{...t,id:s.id});
    }incoming={...incoming,id:route.id,stops:combined};
   }else if(route.stops.some(s=>s.status!=='pending'||s.tip))return alert('Υπάρχει άλλο δρομολόγιο με πρόοδο. Δεν αντικαταστάθηκε.');
   else incoming.id=route.id;
  }
  const q=stats(incoming);
  if(!confirm('Μεταφορά '+q.total+' στάσεων, '+q.done+' ολοκληρωμένων και '+q.pending+' σε αναμονή στο Ταμείο που έχεις ανοιχτό; Επιβεβαίωσε την άδεια χρήσης των διευθύνσεων. Οι ώρες, τα μεροκάματα και οι οικονομικές κινήσεις δεν αντικαθίστανται.'))return;
  if(persist(incoming)){$('routeTransferText').value='';$('routeTransferPanel').open=false;toast('Το δρομολόγιο μεταφέρθηκε με την πρόοδό του.')}
 }catch{alert('Δεν είναι έγκυρο αντίγραφο δρομολογίου. Δεν άλλαξε τίποτα.')}
}
$('routeTransferCopy').onclick=routeTransferCopy;
$('routeTransferPaste').onclick=async()=>{if(navigator.clipboard?.readText){try{const raw=await navigator.clipboard.readText();routeTransferImport(raw);return}catch{}}$('routeTransferPanel').open=true;$('routeTransferText').focus();toast('Επικόλλησε το αντίγραφο στο πεδίο και πάτησε Μεταφορά.')};
$('routeTransferApply').onclick=()=>routeTransferImport($('routeTransferText').value);

const previousRender=render;render=function(){previousRender();renderRoute()};renderRoute();
// Private one-tap route import: URL fragment is not sent to the HTTP server.
function importPrivateRoute(){
 const hash=location.hash||'';if(!hash.startsWith('#route='))return;
 try{
  const enc=hash.slice(7);if(enc.length>60000||!/^[A-Za-z0-9_-]+$/.test(enc))throw Error('format');
  const data=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(enc.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));
  if(!data||!validDate(data.date)||data.date!==today()||typeof data.number!=='string'||data.number.length>30||!Array.isArray(data.areas)||!Array.isArray(data.rows)||data.rows.length<1||data.rows.length>500)throw Error('date or data');
  const rows=data.rows.map((r,i)=>{if(!Array.isArray(r)||r.length!==4||!Number.isInteger(r[1])||!addressOK(r[0],data.areas[r[1]],r[2],r[3]))throw Error('row');return newStop(i+1,r[0],data.areas[r[1]],r[2],r[3])});
  // Never overwrite a route that has completed or attempted deliveries.
  const same=route&&route.date===data.date&&route.number===data.number&&route.stops.length===rows.length&&route.stops.every((s,i)=>s.no===rows[i].no&&s.address===rows[i].address&&s.area===rows[i].area&&s.eta===rows[i].eta&&s.parcels===rows[i].parcels);
  go('routePage');
  if(same){toast('Το δρομολόγιο υπάρχει ήδη. Η πρόοδος διατηρήθηκε.');return}
  if(route&&route.stops.some(s=>s.status!=='pending'||s.tip)){alert('Υπάρχουν ήδη καταχωρισμένες παραδόσεις. Δεν αντικαταστάθηκαν.');return}
  if(!confirm('Εισαγωγή '+rows.length+' στάσεων του δρομολογίου '+data.number+'; Επιβεβαίωσε ότι έχεις άδεια χρήσης και έλεγξε τις διευθύνσεις στο χαρτί. '+(route?'Το προηγούμενο δρομολόγιο χωρίς παραδόσεις θα αντικατασταθεί. ':'')+'Η ενεργή βάρδια δεν επηρεάζεται.'))return;
  if(persist({id:route?.id||uid(),date:data.date,number:data.number,stops:rows,closed:false})){$('routeExpected').value=rows.length;$('routeNumber').value=data.number;$('routeText').value='';toast('Εισήχθησαν '+rows.length+' στάσεις')}
 }catch{alert('Ο σύνδεσμος δρομολογίου δεν είναι έγκυρος ή αφορά άλλη ημέρα.')}
 finally{history.replaceState(null,'',location.pathname+location.search)}
}
importPrivateRoute();window.addEventListener('hashchange',importPrivateRoute);

})();
