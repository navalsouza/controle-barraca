/* App-owned private Google Sheet containing only the confirmed financial projection. */
(function(root){'use strict';
const tag='barraca-sia-outbox-v1',format='sia-outbox-row-v1';
const mime='application/vnd.google-apps.spreadsheet',name='SIA Barraca — fila privada de totais';
const drive='https://www.googleapis.com/drive/v3/files',sheets='https://sheets.googleapis.com/v4/spreadsheets';
const header=['formato','versao','arquivo','digest','gerado_em','totais_por_dia'];
const uri=encodeURIComponent,id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
function create({getToken,getAccount,revision,snapshot,fetcher=(...a)=>fetch(...a),now=Date.now}){
 let last=null,active=null,provisioning=false;
 const ctx=()=>{const account=getAccount(),token=getToken();check(account&&token,'Conta Google da Barraca não conectada.');return {account,token};};
 const still=c=>getAccount()===c.account&&getToken()===c.token;
 async function request(url,c,{method='GET',json}={}){
  check(still(c),'A conta Google mudou.');
  const r=await fetcher(url,{method,redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+c.token,...(json?{'Content-Type':'application/json'}:{})},...(json?{body:JSON.stringify(json)}:{})});
  check(still(c),'A conta Google mudou durante a operação.');
  check(r.ok,'Fila privada indisponível no Google (HTTP '+r.status+').');
  return await r.json();
 }
 async function discover(c){
  const query=new URLSearchParams({q:"trashed = false and mimeType = '"+mime+"' and appProperties has { key='siaOutbox' and value='"+tag+"' }",fields:'nextPageToken,files(id,mimeType,ownedByMe,shared,appProperties)',pageSize:'100'});
  const result=await request(drive+'?'+query,c);
  check(Array.isArray(result.files)&&!result.nextPageToken&&result.files.length<=1,'A fila privada não tem uma identificação única.');
  const file=result.files[0];
  if(!file)return null;
  check(id(file.id)&&file.mimeType===mime&&file.ownedByMe===true&&file.shared===false&&file.appProperties?.siaOutbox===tag,'O arquivo da fila deve ser privado e pertencer à conta vinculada.');
  return file.id;
 }
 async function provision(){
  if(provisioning||active)throw Error('Aguarde a operação atual da fila.');
  provisioning=true;
  try{
   const c=ctx(),known=await discover(c);if(known)return known;
   const made=await request(sheets,c,{method:'POST',json:{properties:{title:name,locale:'pt_BR',timeZone:'America/Sao_Paulo'},sheets:[{properties:{title:'Fila',gridProperties:{rowCount:1000,columnCount:6,frozenRowCount:1}}}]}});
   const file=made.spreadsheetId;check(id(file),'Criação da planilha privada não confirmada.');
   const before=await request(drive+'/'+uri(file)+'?fields=id,mimeType,ownedByMe,shared',c);
   check(before.id===file&&before.mimeType===mime&&before.ownedByMe===true&&before.shared===false,'A fila recém-criada não é privada.');
   await request(sheets+'/'+uri(file)+'/values/'+uri('Fila!A1:F1')+'?valueInputOption=RAW',c,{method:'PUT',json:{values:[header]}});
   await request(drive+'/'+uri(file)+'?fields=id,appProperties',c,{method:'PATCH',json:{appProperties:{siaOutbox:tag}}});
   check(await discover(c)===file,'A fila não pôde ser identificada. Não crie uma segunda cópia.');
   return file;
  }finally{provisioning=false;}
 }
 async function deliverOne(model,base,c){
  if(last?.account===c.account&&last.id===base?.id&&last.hash===base?.hash)return {state:'queued'};
   const file=await discover(c);
   if(!file)return {state:'unconfigured'};
   const version=await revision({state:model,base});
   check(id(version?.id)&&Number.isSafeInteger(version?.sequence)&&version.sequence>0&&version.sequence<=10000&&/^[a-f0-9]{64}$/.test(version.hash),'Versão da Barraca não confirmada.');
   check(still(c),'A conta Google mudou.');
   const moment=now(),days=snapshot(model,moment).days;
   check(Array.isArray(days)&&days.length<=63&&days.every(r=>Object.keys(r).length===4&&typeof r.day==='string'&&/^20\d\d-\d\d-\d\d$/.test(r.day)&&[r.sales,r.labor,r.expenses].every((v,i)=>i===0&&v===null||Number.isSafeInteger(v)&&v>=0&&v<=1e12)),'A fila aceita somente totais válidos de cada dia.');
   const row=[format,version.sequence,version.id,version.hash,new Date(moment).toISOString(),JSON.stringify(days)];
   const path=sheets+'/'+uri(file)+'/values/'+uri('Fila!A:F')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS&includeValuesInResponse=true&responseValueRenderOption=UNFORMATTED_VALUE';
   const receipt=await request(path,c,{method:'POST',json:{values:[row]}});
   check(receipt.spreadsheetId===file&&receipt.updates?.updatedRows===1&&JSON.stringify(receipt.updates.updatedData?.values?.[0])===JSON.stringify(row),'O Drive não confirmou a gravação dos totais.');
   last={account:c.account,id:version.id,hash:version.hash};
   return {state:'queued'};
 }
 async function deliver(model,base,c=ctx()){
  if(provisioning)return {state:'deferred'};
  if(active){try{await active}catch{}check(still(c),'A conta Google mudou.');return deliver(model,base,c);}
  const job=deliverOne(model,base,c);active=job;
  try{return await job;}finally{if(active===job)active=null;}
 }
 return {provision,deliver,discover:()=>discover(ctx())};
}
root.BarracaSiaOutbox={create};
})(globalThis);
