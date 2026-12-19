import assert from 'node:assert/strict';
import '../migration/sia-outbox.js';

const marker='barraca-sia-outbox-v1',mime='application/vnd.google-apps.spreadsheet';
const model={privateNote:'não exportar',sales:[{name:'pessoa fictícia'}]};
const base={id:'snapshot1',hash:'a'.repeat(64)},file='private-sheet';
let fileReady=false,privateFile=true,confirmed=false,failReceipt=false;
let token='drive-test',user='admin-test',writes=[];
const privateMeta=()=>({id:file,mimeType:mime,ownedByMe:true,shared:!privateFile,appProperties:{siaOutbox:marker}});
const mk=(x,status=200)=>Response.json(x,{status});
const api=BarracaSiaOutbox.create({
 getAccount:()=>user,getToken:()=>token,
 snapshot:()=>({days:[{day:'2026-12-19',sales:2300,labor:100,expenses:40}]}),
 now:()=>Date.parse('2026-12-19T14:00:00Z'),
 revision:async ({state,base:arg})=>{
  assert.equal(state,model);assert.equal(arg,base);
  if(!confirmed)throw Error('versão não confirmada');
  return {...base,sequence:7};
 },
 fetcher:async (target,init)=>{
  const url=new URL(target);
  assert.ok(['https://www.googleapis.com','https://sheets.googleapis.com'].includes(url.origin));
  assert.equal(init.headers.Authorization,'Bearer drive-test');
  const path=decodeURIComponent(url.pathname);
  if(path==='/drive/v3/files')return mk({files:fileReady?[privateMeta()]:[]});
  if(path==='/v4/spreadsheets'&&init.method==='POST'){
   assert.equal(JSON.parse(init.body).sheets[0].properties.title,'Fila');return mk({spreadsheetId:file});
  }
  if(path==='/drive/v3/files/'+file&&init.method==='GET')return mk(privateMeta());
  if(path==='/drive/v3/files/'+file&&init.method==='PATCH'){
   fileReady=true;return mk(privateMeta());
  }
  if(path.endsWith('/values/Fila!A1:F1')&&init.method==='PUT'){
   assert.equal(JSON.parse(init.body).values[0].length,6);return mk({updatedRows:1});
  }
  assert.ok(path.endsWith('/values/Fila!A:F:append'));
  assert.equal(url.searchParams.get('valueInputOption'),'RAW');
  const row=JSON.parse(init.body).values[0];
  assert.equal(row[0],'sia-outbox-row-v1');
  assert.deepEqual(row.slice(1,4),[7,base.id,base.hash]);
  assert.deepEqual(JSON.parse(row[5]),[{day:'2026-12-19',sales:2300,labor:100,expenses:40}]);
  assert.doesNotMatch(init.body,/pessoa|exportar|drive-test/);
  writes.push(row);
  return mk({spreadsheetId:file,updates:{updatedRows:1,updatedData:{values:[failReceipt?['not-confirmed']:row]}}});
 }
});
assert.deepEqual(await api.deliver(model,base),{state:'unconfigured'});assert.equal(writes.length,0);
assert.equal(await api.provision(),file);assert.equal(await api.provision(),file);
privateFile=false;await assert.rejects(()=>api.deliver(model,base),/privado/);
privateFile=true;await assert.rejects(()=>api.deliver(model,base),/não confirmada/);assert.equal(writes.length,0);
confirmed=true;failReceipt=true;await assert.rejects(()=>api.deliver(model,base),/não confirmou/);
failReceipt=false;assert.deepEqual(await api.deliver(model,base),{state:'queued'});
assert.deepEqual(await api.deliver(model,base),{state:'queued'});
assert.equal(writes.length,2,'somente reenvio de tentativa não confirmada');
assert.deepEqual(writes[0],writes[1]);
token='';await assert.rejects(()=>api.deliver(model,base),/não conectada/);
console.log('Fila privada: sem escrita antes do Drive confirmar; reenvio verificável, sem dados detalhados ou ampliação de escopo.');
