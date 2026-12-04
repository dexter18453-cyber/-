'use strict';
// Image processing and recognition stay in the sandboxed frame. No photo is uploaded.
(()=>{
const send=(type,data={})=>parent.postMessage({routeOCR:true,type,...data},'*');
const failures={
 engine:'Δεν φορτώθηκε η τοπική αναγνώριση. Έλεγξε τη σύνδεση και ξαναδιάλεξε τη φωτογραφία.',
 image:'Η συσκευή δεν μπόρεσε να ανοίξει τη φωτογραφία. Δοκίμασε νέα φωτογραφία ή στιγμιότυπο οθόνης, σε JPEG ή PNG.',
 recognize:'Δεν διαβάστηκε το χαρτί. Δοκίμασε φωτογραφία από πάνω, κοντά και χωρίς σκιές, ή επικόλλησε κείμενο από τις Φωτογραφίες.'
};
let running=false;
async function decodeRoutePhoto(file){
 // Some iPhone browsers display HEIC or camera images in <img> but not in createImageBitmap.
 if(typeof createImageBitmap==='function'){
  try{const img=await createImageBitmap(file);if(img.width&&img.height)return {img,width:img.width,height:img.height,dispose:()=>img.close?.()};img.close?.()}catch{}
 }
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
  if(!img.naturalWidth||!img.naturalHeight)throw Error('empty image');
  return {img,width:img.naturalWidth,height:img.naturalHeight,dispose:()=>URL.revokeObjectURL(url)};
 }catch(e){URL.revokeObjectURL(url);throw e}
}
function normalizePhoto(decoded){
 const original=document.createElement('canvas'),shrink=Math.min(1,2700/Math.max(decoded.width,decoded.height));
 original.width=Math.max(1,Math.round(decoded.width*shrink));original.height=Math.max(1,Math.round(decoded.height*shrink));
 const base=original.getContext('2d',{willReadFrequently:true});base.fillStyle='#fff';base.fillRect(0,0,original.width,original.height);base.drawImage(decoded.img,0,0,original.width,original.height);
 return original;
}
function contrastPhoto(original){
 const crop=routeCropPaper(original),scale=Math.min(2,Math.max(1,2500/crop.width),3000/Math.max(crop.width,crop.height)),c=document.createElement('canvas');
 c.width=Math.max(1,Math.round(crop.width*scale));c.height=Math.max(1,Math.round(crop.height*scale));
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(crop,0,0,c.width,c.height);
 if(crop!==original)crop.width=crop.height=1;
 const pixels=ctx.getImageData(0,0,c.width,c.height);
 for(let i=0;i<pixels.data.length;i+=4){const g=.299*pixels.data[i]+.587*pixels.data[i+1]+.114*pixels.data[i+2],v=Math.max(0,Math.min(255,(g-155)*1.55+150));pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=v;}
 ctx.putImageData(pixels,0,0);return c;
}
async function startWorker(){
 let timeout,abandoned=false;
 const startup=Tesseract.createWorker('ell+eng',1,{
   workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
   corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
   langPath:'https://tessdata.projectnaptha.com/4.0.0',
   cacheMethod:'none',
   logger:m=>send('progress',{message:m.status,progress:m.progress}),
   errorHandler:()=>{}
 }).then(w=>{if(abandoned){void w.terminate().catch(()=>{});throw Error('late OCR worker')}return w});
 try{return await Promise.race([startup,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('OCR engine timeout')),45000)})]);}
 finally{abandoned=true;clearTimeout(timeout)}
}
addEventListener('message',async e=>{
 if(e.source!==parent||!e.data?.routeOCR||e.data.type!=='read'||running)return;
 if(!(e.data.file instanceof Blob)||e.data.file.size===0||e.data.file.size>18000000)return send('error',{message:'Μη έγκυρη φωτογραφία.'});
 running=true;let worker,decoded,original,contrast,phase='image';
 try{
  decoded=await decodeRoutePhoto(e.data.file);
  original=normalizePhoto(decoded);decoded.dispose();decoded=null;
  try{contrast=contrastPhoto(original)}catch{contrast=original}
  phase='engine';
  if(!window.Tesseract)throw Error('OCR library missing');
  worker=await startWorker();
  phase='recognize';
  const expected=Math.max(1,Math.min(500,Number(e.data.expected)||100)),passes=[];
  const modes=[['6',()=>contrast],['11',()=>routeRemoveGrid(contrast)],['3',()=>original]];
  for(let i=0;i<modes.length;i++){
   const [mode,makeImage]=modes[i];let image;
   send('stage',{stage:i+1,total:modes.length});
   try{
    image=makeImage();
    await worker.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'});
    const {data}=await worker.recognize(image,{}, {text:true,blocks:true,hocr:false,tsv:false});
    const words=Array.isArray(data.words)?data.words:[];let rows=[];
    try{rows=routeTableWords(words,expected);}catch{}
    passes.push({text:data.text||'',rows,confidence:Number(data.confidence)||0,wordCount:words.length});
   }catch{}
   finally{if(image&&image!==contrast&&image!==original)image.width=image.height=1}
  }
  if(!passes.length)throw Error('OCR did not return results');
  send('result',{passes});
 }catch{send('error',{message:failures[phase]})}
 finally{
  if(decoded)decoded.dispose();
  if(contrast&&contrast!==original)contrast.width=contrast.height=1;
  if(original)original.width=original.height=1;
  if(worker)await worker.terminate().catch(()=>{});
  running=false;
 }
});
send('ready');
})();
