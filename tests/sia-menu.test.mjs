import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../pilot/index.html',import.meta.url),'utf8');
const js=readFileSync(new URL('../pilot/app.js',import.meta.url),'utf8');
const config=readFileSync(new URL('../pilot/config.js',import.meta.url),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length);
for(const [,id] of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),'Controle ausente: '+id);
const targets=[...html.matchAll(/data-open-action="([^"]+)"/g)].map(m=>m[1]);
assert.deepEqual(targets,['expenseAction','employeeSection','reportAction','settingsAction']);assert.equal(new Set(targets).size,4);
for(const id of targets.filter(id=>id!=='saleAction'))assert.match(html,new RegExp('<section id="'+id+'" class="actionForm" hidden>'));
assert.match(html,/<div id="actionView" hidden>/);
assert.doesNotMatch(html,/<details class="actionDetails">/);
assert.match(html,/<section id="employeeSection" class="actionForm" hidden>[\s\S]*?id="homeEmployees"[\s\S]*?id="employees"[\s\S]*?<\/section>/);
assert.match(html,/<section id="settingsAction" class="actionForm" hidden>[\s\S]*?id="archiveImport"[\s\S]*?<\/section>/);
assert.match(html,/<section id="reportAction" class="actionForm" hidden>[\s\S]*?id="businessKpis"[\s\S]*?id="historyRows"[\s\S]*?<\/section>/);
assert.match(html,/<div id="homeView">/);
for(const id of ["capitalAction","paymentAction","presenceAction","rateAction","archiveAction","manualSync","localBackup"])assert.match(html,new RegExp('<details id="'+id+'" class="subSection">'));
assert.match(html,/<dialog id="saleAction" aria-labelledby="closingChatTitle"/);
assert.match(html,/id="closingChatOpen"[^>]*aria-haspopup="dialog"/);
assert.match(html,/<details id="barracaActions">/);
assert.equal([...html.matchAll(/<details\b/g)].length,[...html.matchAll(/<\/details>/g)].length);
assert.match(config,/reviewOnly:false/);
const code=js.slice(js.indexOf('function showAction(id)'),js.indexOf("$('actionBack').onclick"));
assert.ok(code.includes('function closeAction'));
const calls=[],forms=targets.filter(id=>id!=='saleAction').map(id=>({id,hidden:true,classList:{contains:c=>c==='actionForm'},querySelector(){return{focus(){}}},querySelectorAll(){return[]}}));
const menu={open:true,scrollIntoView(){calls.push('scroll')},querySelector(){return{focus(){}}}};
const view={hidden:true,querySelectorAll(){return forms}};
const home={hidden:false},connection={hidden:false};const ctx={reportHomeMonth:'2026-12',model:{archive:{}},$:id=>id==='barracaActions'?menu:id==='actionView'?view:id==='homeView'?home:id==='homeConnection'?connection:id==='homeMonth'?{value:'2026-12'}:forms.find(x=>x.id===id),openClosingChat(){menu.open=false;calls.push('saleAction')}};
vm.runInNewContext(code,ctx);
for(const id of targets){
 menu.open=true;ctx.showAction(id);assert.equal(menu.open,false);
 if(id!=='saleAction'){
  assert.equal(view.hidden,false);assert.equal(home.hidden,true);assert.deepEqual(forms.filter(x=>!x.hidden).map(x=>x.id),[id]);
  ctx.closeAction();assert.equal(view.hidden,true);assert.equal(home.hidden,false);assert.equal(menu.open,true);assert.ok(forms.every(x=>x.hidden));
 }
}
ctx.showAction('unknown');assert.equal(view.hidden,true);
console.log('Menu SIA: quatro módulos, apenas um visível, retorno ao painel e controles preservados.');

assert.match(html,/id="archiveFeedback"[^>]*role="status"/);
assert.ok(html.indexOf('id="archiveImport"')<html.indexOf('id="archiveFeedback"'));
assert.match(js,/\},'archiveFeedback'\);/);
assert.match(js,/make\('span',displayDate\(x.date\)\)/);
assert.match(js,/row\('historyRows',\[displayMonth\(m\)/);
for(const id of ['businessRows','payments','shifts'])assert.match(js,new RegExp("row\\('"+id+"',\\[displayDate\\("));
{
 const formats=js.slice(js.indexOf('function displayDate('),js.indexOf('function persist('));
 const handler=js.slice(js.indexOf('async function withUi('),js.indexOf("$('archiveImport').onclick"));
 const fields=new Map();const get=id=>{if(!fields.has(id))fields.set(id,{textContent:'',dataset:{}});return fields.get(id)};
 const ctx={$:get,locked:false,cloudBusy:false,session:null,refreshCloud(){},render(){}};
 vm.runInNewContext(formats+'\n'+handler,ctx);
 assert.equal(ctx.displayDate('2026-12-17'),'17/12/2026');
 assert.equal(ctx.displayMonth('2026-12'),'12/2026');
 assert.equal(ctx.displayDates('Até 2026-12-16 e 2026-12-17'),'Até 16/12/2026 e 17/12/2026');
 await ctx.withUi(async()=>{assert.equal(get('archiveFeedback').dataset.state,'busy');return 'Histórico atualizado: 196 lançamentos.'},'archiveFeedback');
 assert.equal(get('archiveFeedback').dataset.state,'success');
 assert.match(get('archiveFeedback').textContent,/196 lançamentos/);
 await ctx.withUi(async()=>{throw Error('Histórico anterior alterado em 2026-08-27.')},'archiveFeedback');
 assert.equal(get('archiveFeedback').dataset.state,'error');assert.match(get('archiveFeedback').textContent,/27\/08\/2026/);
 await ctx.withUi(async()=>{},'archiveFeedback');
 assert.equal(get('archiveFeedback').dataset.state,'notice');
 ctx.locked=true;await ctx.withUi(async()=>{throw Error('não deveria executar')},'archiveFeedback');
 assert.equal(get('archiveFeedback').dataset.state,'error');assert.match(get('archiveFeedback').textContent,/Operação bloqueada/);
}
console.log('SIA: datas brasileiras e retorno local da importação em processamento, sucesso, cancelamento, erro e bloqueio aprovados.');

assert.match(html,/id="operationStatus"[^>]*role="status"/);
assert.match(html,/id="closingFeedback"[^>]*role="status"/);
assert.match(js,/await saveOperation\(draft.state,/);
assert.match(js,/await saveOperation\(B.apply\(model,c\)\)/);
{
 const source=js.slice(js.indexOf('function operationBase('),js.indexOf('function run('));
 const base={id:'base1',hash:'fictional-hash'},initial={archive:{},sales:[]};
 let raw=JSON.stringify(initial),writes=0,sends=0,checks=0,active=true,remoteMatches=true,sendFails=false,afterCheck=null;
 const ctx={BarracaConfig:{reviewOnly:false},locked:false,key:'test',persisted:raw,model:initial,navigator:{onLine:true},
 localStorage:{getItem:()=>raw},
 session:{state:()=>({auto:active}),base:()=>base,async send(automatic){assert.equal(automatic,true);sends++;if(sendFails)throw Error('Falha de rede')}},
 protocol:{async canAuto(input){checks++;assert.equal(input.state,ctx.model);assert.equal(input.base,base);if(afterCheck)afterCheck();return remoteMatches}},
 persist(next){writes++;ctx.model=next;raw=JSON.stringify(next);ctx.persisted=raw;}};
 vm.runInNewContext(source,ctx);
 const next={archive:{},sales:[{id:'fictional-sale'}]};
 ctx.BarracaConfig.reviewOnly=true;await assert.rejects(()=>ctx.saveOperation(next),/conferência/);
 ctx.BarracaConfig.reviewOnly=false;active=false;await assert.rejects(()=>ctx.saveOperation(next),/automático/);active=true;
 ctx.navigator.onLine=false;await assert.rejects(()=>ctx.saveOperation(next),/Sem internet/);ctx.navigator.onLine=true;
 ctx.model={archive:null};await assert.rejects(()=>ctx.saveOperation(next),/histórico/);ctx.model=initial;
 remoteMatches=false;await assert.rejects(()=>ctx.saveOperation(next),/não corresponde/);remoteMatches=true;
 afterCheck=()=>{ctx.locked=true};await assert.rejects(()=>ctx.saveOperation(next),/bloqueados/);ctx.locked=false;afterCheck=null;
 assert.equal(writes,0);assert.equal(sends,0);
 let callback=0;
 assert.match(await ctx.saveOperation(next,()=>callback++),/salvo e sincronizado/);
 assert.equal(writes,1);assert.equal(sends,1);assert.equal(callback,1);
 sendFails=true;const subsequent={...next,sales:[...next.sales,{id:'other-fictional-sale'}]};
 assert.match(await ctx.saveOperation(subsequent),/salvo no aparelho, mas envio não confirmado. Não repita/);
 assert.equal(writes,2);assert.equal(sends,2);assert.equal(ctx.model,subsequent);
 assert.ok(checks>=4);
}
console.log('Operação protegida: histórico, autorização automática, conexão, versão remota, alterações locais, gravação única e falha de envio com dados preservados.');
