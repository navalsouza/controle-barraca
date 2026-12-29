(()=>{'use strict';const D=globalThis.BarracaDiarias,B=globalThis.BarracaBusiness,$=id=>document.getElementById(id),key='barraca.pilot.real.v1';let model=B.empty(),s=model.labor,locked=false,persisted=null,session=null,auth=null,protocol=null,cloudBusy=false,syncDraft=false;
const emptySnapshot=JSON.stringify(model),resumePreference=key+'.cloudReconnect';
document.addEventListener('input',event=>{if(event.target.matches('input,select,textarea')&&!['homeMonth','from','to'].includes(event.target.id))syncDraft=true;});
function validateLocal(x){B.verify(x);if(!x.archive&&(x.sales.length||x.expenses.length||x.investments.length||x.labor.employees.length||x.labor.shifts.length||x.labor.payments.length))throw Error('Histórico obrigatório antes de novos registros.');return x}
try{persisted=localStorage.getItem(key);if(persisted!==null){model=validateLocal(JSON.parse(persisted));s=model.labor;if(JSON.stringify(model)!==persisted)throw Error('Formato local não canônico; exporte para revisão.')}else{persisted=JSON.stringify(model);localStorage.setItem(key,persisted)}}catch(e){locked=true;$('msg').textContent='Dados locais não carregados: '+e.message}
const now=new Date(),today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');for(const id of ['saleDate','expenseDate','investmentDate','rateDate','shiftDate','payDate','allocateDate','cutover','to'])$(id).value=today;$('from').value=today.slice(0,7)+'-01';
const uid=()=>crypto.randomUUID(),money=n=>(n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),val=id=>$(id).value,number=id=>{if(val(id)==='')throw Error('Informe o valor.');return Math.round(Number(val(id))*100)},emp=id=>s.employees.find(e=>e.id===id)?.name||'';
function displayDate(value){return typeof value==='string'?value.replace(/^(\d{4})-(\d{2})-(\d{2})$/,'$3/$2/$1'):value}
function displayMonth(value){return typeof value==='string'?value.replace(/^(\d{4})-(\d{2})$/,'$2/$1'):value}
function displayDates(value){return String(value).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,'$3/$2/$1')}
function suppressDuplicateFeedback(){const m=$('msg'),f=$('operationFeedback');m.hidden=!!m.textContent&&m.textContent===f.textContent;}
function message(t){$('msg').textContent=displayDates(t);suppressDuplicateFeedback()}
function persist(next){if(locked||localStorage.getItem(key)!==persisted)throw Error('Dados locais bloqueados ou alterados em outra aba.');validateLocal(next);const raw=JSON.stringify(next);localStorage.setItem(key,raw);if(localStorage.getItem(key)!==raw)throw Error('Salvamento não confirmado.');persisted=raw;model=next;s=model.labor;syncDraft=false;render()}
function operationBase(){
 if(globalThis.BarracaConfig?.reviewOnly!==false)throw Error('Operação em conferência; novos registros bloqueados.');
 if(locked||localStorage.getItem(key)!==persisted)throw Error('Dados locais bloqueados ou alterados em outra aba.');
 if(!model.archive)throw Error('Importe ou restaure o histórico antes de registrar.');
 if(navigator.onLine===false)throw Error('Sem internet. Conecte-se antes de registrar.');
 if(!session?.state().auto||!session.base()||!protocol)throw Error('Conecte ao Google e confira a sincronização antes de registrar. O envio automático precisa estar ativo.');
 return session.base();
}
async function saveOperation(next,onSaved=()=>{}){
 const base=operationBase(),before=persisted;
 if(!await protocol.canAuto({state:model,base}))throw Error('A cópia local não corresponde à versão atual do Drive. Confira a sincronização antes de registrar.');
 const again=operationBase();
 if(before!==persisted||again.id!==base.id||again.hash!==base.hash)throw Error('A versão local ou remota mudou. Confira antes de registrar.');
 persist(next);onSaved();
 try{await session.send(true);if(globalThis.BarracaConfig?.siaDailyEnabled===true)queueSiaDaily();return 'Registro salvo e sincronizado com o Drive.';}
 catch(e){return 'Registro salvo no aparelho, mas envio não confirmado. Não repita o lançamento. Confira a sincronização: '+e.message;}
}
function business(c){return withUi(async()=>{operationBase();const result=await saveOperation(B.apply(model,c));message(result);return result;},'operationFeedback')}
function run(c){business({type:'labor',command:c})}
function options(id,items){const e=$(id),old=e.value;e.replaceChildren();for(const [v,t] of items){const o=document.createElement('option');o.value=v;o.textContent=t;e.append(o)}if(items.some(x=>x[0]===old))e.value=old}
function row(target,values){const tr=document.createElement('tr');for(const v of values){const td=document.createElement('td');if(typeof v==='object')td.append(v);else td.textContent=v;tr.append(td)}$(target).append(tr)}
function refreshShifts(){options('payShift',[['','Sem vínculo (adiantamento)'],...s.shifts.filter(x=>x.employeeId===val('payEmployee')&&balance(x)>0).map(x=>[x.id,displayDate(x.date)+' — '+money(balance(x))])])}
function balance(x){return D.shiftBalance(s,x)}
function refreshCredits(){options('credit',s.payments.filter(p=>D.creditBalance(s,p)>0).map(p=>[p.id,emp(p.employeeId)+' — '+displayDate(p.date)+' — '+money(D.creditBalance(s,p))]));refreshAllocate()}
function refreshAllocate(){const p=s.payments.find(p=>p.id===val('credit'));options('allocateShift',p?s.shifts.filter(x=>x.employeeId===p.employeeId&&balance(x)>0).map(x=>[x.id,displayDate(x.date)+' — '+money(balance(x))]):[])}
function renderReport(){try{const b=B.report(model,val('from'),val('to')),r=b.labor;$('businessKpis').replaceChildren();$('cashKpis').replaceChildren();for(const [label,value] of [['Caixa operacional (novo)',b.newOperatingCash],['Caixa após capital (novo)',b.newNetCash]]){const box=make('div',label,'kpi');box.append(make('strong',money(value)));$('cashKpis').append(box)}for(const [label,value] of [['Faturamento',b.sales],['Funcionários',b.laborAccrued],['Despesas',b.operatingExpense],['Resultado operacional (sem CMV)',b.operatingResult]]){const box=document.createElement('div');box.className='kpi';box.textContent=label;const strong=document.createElement('strong');strong.textContent=money(value);box.append(strong);$('businessKpis').append(box)}$('kpis').replaceChildren();for(const [label,value] of [['Custo das jornadas',r.expenseAccrued],['Saída de caixa',r.cashPaid],['Jornadas em aberto',r.outstanding],['Sem vínculo',r.unallocated]]){const box=document.createElement('div');box.className='kpi';box.textContent=label;const b=document.createElement('strong');b.textContent=money(value);box.append(b);$('kpis').append(box)}$('summary').replaceChildren();for(const x of r.employees)row('summary',[x.name,String(x.days),money(x.earned),money(x.paid),money(x.outstanding),money(x.unallocated)])}catch(e){message(e.message)}}
function render(){
 $('archiveStatus').textContent=model.archive?model.archive.history.length+' lançamentos preservados. Transição: '+displayDate(model.cutover)+'.'+(model.archive.warnings.length?' '+model.archive.warnings.length+' divergências históricas preservadas; saldos antigos não foram convertidos em obrigações.':''):'Nenhum histórico importado. Novos registros bloqueados até a conferência.';
 $('archiveImport').disabled=locked||cloudBusy||!!session?.state().busy||(!!model.archive&&globalThis.BarracaConfig?.reviewOnly!==true);
 $('archiveImport').textContent=model.archive?'Conferir e atualizar histórico':'Conferir e importar histórico';
 $('exportArchiveBefore').hidden=!localStorage.getItem(key+'.beforeArchiveUpdate');
 $('historyRows').replaceChildren();for(const [m,r] of Object.entries(model.archive?.byMonth||{}).sort((a,b)=>b[0].localeCompare(a[0])))row('historyRows',[displayMonth(m),String(r.days),money(r.sales),money(r.labor),money(r.expense),money(r.result)]);
 $('businessRows').replaceChildren();const kinds={contribution:'Aporte',withdrawal:'Retirada de capital',asset:'Compra de ativo'};const entries=[...model.sales.map(x=>({...x,type:'Venda',description:x.note||'Fechamento'})),...model.expenses.map(x=>({...x,type:'Despesa — '+x.category})),...model.investments.map(x=>({...x,type:kinds[x.kind]}))].sort((a,b)=>b.date.localeCompare(a.date));for(const x of entries)row('businessRows',[displayDate(x.date),x.type,x.description,money(x.amount)]);for(const id of ['rateEmployee','shiftEmployee','payEmployee'])options(id,s.employees.filter(x=>id==='payEmployee'||x.active).map(x=>[x.id,x.name]));refreshShifts();refreshCredits();$('payments').replaceChildren();for(const p of s.payments)row('payments',[displayDate(p.date),emp(p.employeeId),p.kind==='advance'?'Adiantamento':'Pagamento',money(p.amount),money(D.creditBalance(s,p))]);$('employees').replaceChildren();for(const e of s.employees){const b=document.createElement('button');b.className='secondary';b.textContent=e.active?'Inativar':'Reativar';b.onclick=()=>run({type:'status',employeeId:e.id,active:!e.active});const actions=make('div',undefined,'employeeTableActions'),edit=make('button','Editar','secondary');edit.type='button';edit.onclick=()=>openEmployeeEditor(e.id);actions.append(edit,b);row('employees',[e.name,e.active?'Ativo':'Inativo',actions])}$('shifts').replaceChildren();for(const x of [...s.shifts].sort((a,b)=>b.date.localeCompare(a.date)))row('shifts',[displayDate(x.date),emp(x.employeeId),money(x.rate),money(x.extra),money(x.discount),money(balance(x))]);renderReport();renderHome();closingEmployees()}
function bind(id,f){$(id).onclick=()=>{try{f()}catch(e){message(e.message)}}}
let closingEmployeeDay=null;
function closingEmployees(){
 const box=$('closingEmployees'),day=val('saleDate');
 const selected=closingEmployeeDay===day?new Set([...box.querySelectorAll('input:checked:not(:disabled)')].map(x=>x.value)):new Set();
 closingEmployeeDay=day;box.replaceChildren();
 for(const e of s.employees.filter(e=>e.active)){
  const already=s.shifts.find(x=>x.employeeId===e.id&&x.date===day);
  const rate=s.rates.filter(x=>x.employeeId===e.id&&x.from<=day).sort((a,b)=>b.from.localeCompare(a.from))[0];
  const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=e.id;input.disabled=!!already||!rate;input.checked=!!already||(!input.disabled&&selected.has(e.id));
  label.append(input,document.createTextNode(e.name+' — '+(already?'presença registrada':rate?money(rate.rate):'diária não definida')));box.append(label);
 }
 if(!box.children.length)box.textContent='Nenhum funcionário ativo cadastrado.';
}
$('saleDate').onchange=closingEmployees;
$('saleSave').onclick=()=>withUi(async()=>{
 operationBase();
 const shifts=[...$('closingEmployees').querySelectorAll('input:checked:not(:disabled)')].map(x=>({id:uid(),employeeId:x.value}));
 const amount=val('closingExpenseAmount'),category=val('closingExpenseCategory'),description=val('closingExpenseDescription');
 const expenses=amount===''?[]:[{id:uid(),amount:number('closingExpenseAmount'),category,description}];
 if(amount===''&&(category.trim()||description.trim()))throw Error('Informe o valor da despesa.');
 const draft=B.closeDay(model,{id:uid(),date:val('saleDate'),amount:number('saleAmount'),note:val('saleNote'),shifts,expenses});
 const r=draft.report;
 if(!confirm('Confirmar fechamento de '+displayDate(val('saleDate'))+'?\nVendas: '+money(r.sales)+'\nFuncionários: '+money(r.laborAccrued)+'\nDespesas: '+money(r.operatingExpense)+'\nResultado sem CMV: '+money(r.operatingResult)+'\nPresenças novas: '+shifts.length+' · Despesas novas: '+expenses.length+'\nPagamentos de funcionários não serão registrados automaticamente.'))return;
 const result=await saveOperation(draft.state,()=>{for(const id of ['saleAmount','saleNote','closingExpenseAmount','closingExpenseCategory','closingExpenseDescription'])$(id).value='';closingEmployees()});
 message(result);return result;
},'closingFeedback');bind('expenseSave',()=>business({type:'expense',id:uid(),date:val('expenseDate'),amount:number('expenseAmount'),category:val('expenseCategory'),description:val('expenseDescription')}));bind('investmentSave',()=>business({type:'investment',id:uid(),date:val('investmentDate'),amount:number('investmentAmount'),kind:val('investmentKind'),description:val('investmentDescription')}));bind('saveRate',()=>run({type:'rate',id:uid(),employeeId:val('rateEmployee'),from:val('rateDate'),rate:number('rate')}));bind('saveShift',()=>run({type:'shift',id:uid(),employeeId:val('shiftEmployee'),date:val('shiftDate'),extra:number('extra'),discount:number('discount')}));bind('pay',()=>{if(!val('payShift')&&val('payKind')!=='advance')throw Error('Selecione uma jornada para o pagamento.');run({type:'payment',id:uid(),employeeId:val('payEmployee'),date:val('payDate'),shiftId:val('payShift')||null,amount:number('payAmount'),kind:val('payKind')})});$('payEmployee').onchange=refreshShifts;$('credit').onchange=refreshAllocate;bind('allocate',()=>run({type:'allocate',id:uid(),paymentId:val('credit'),shiftId:val('allocateShift'),date:val('allocateDate'),amount:number('allocateAmount')}));bind('report',renderReport);function download(raw,name){const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
bind('export',()=>{const raw=localStorage.getItem(key);if(!raw)throw Error('Nenhuma cópia local disponível.');download(JSON.stringify({format:'barraca-pilot-v1',data:JSON.parse(raw)},null,2),'barraca-backup-local.json')});
bind('exportArchiveBefore',()=>{const raw=localStorage.getItem(key+'.beforeArchiveUpdate');if(!raw)throw Error('Nenhuma cópia anterior disponível.');download(JSON.stringify({format:'barraca-pilot-v1',data:JSON.parse(raw)},null,2),'barraca-antes-atualizacao-historico.json')});
bind('exportBefore',()=>{const raw=localStorage.getItem(key+'.beforeRestore')??localStorage.getItem(key+'.beforeAutoReceive');if(!raw)throw Error('Nenhuma cópia anterior disponível.');download(JSON.stringify({format:'barraca-pilot-v1',data:JSON.parse(raw)},null,2),'barraca-antes-restauracao.json')});
function fileJson(id){const f=$(id).files[0];if(!f)throw Error('Selecione um arquivo JSON.');if(f.size>5*1024*1024)throw Error('Arquivo grande demais.');return f.text().then(t=>JSON.parse(t.replace(/^\uFEFF/,'').trim()))}
async function withUi(fn,feedbackId=null){
 const feedback=(value,kind)=>{if(!feedbackId)return;const el=$(feedbackId);el.textContent=displayDates(value);el.dataset.state=kind;if(feedbackId==='operationFeedback')suppressDuplicateFeedback();};
 if(locked||cloudBusy||session?.state().busy){const t='Operação bloqueada. Confira os dados locais ou aguarde a sincronização.';message(t);feedback(t,'error');return}
 cloudBusy=true;feedback(feedbackId==='archiveFeedback'?'Conferindo o arquivo e os registros existentes…':'Conferindo e processando a operação…','busy');refreshCloud();
 try{const result=await fn();if(feedbackId)feedback(result||'Operação cancelada. Nenhuma alteração realizada.',result&&!result.includes('envio não confirmado')?'success':'notice')}
 catch(e){message(e.message);$('cloudStatus').textContent=displayDates(e.message);feedback(e.message,'error')}
 finally{cloudBusy=false;render();refreshCloud()}
}
$('archiveImport').onclick=()=>withUi(async()=>{if(!auth?.getAccount())throw Error('Conecte a conta administrativa antes de importar.');const updating=!!model.archive;if(updating&&globalThis.BarracaConfig?.reviewOnly!==true)throw Error('Atualização histórica disponível somente na conferência.');const tables=await fileJson('archiveFile'),cutover=val('cutover');const archive=globalThis.BarracaLegacy.importArchive(tables);
 if(!archive.history.length)throw Error('Histórico sem lançamentos.');
 if(archive.warnings.some(w=>w.type!=='saldo-comissao-divergente'))throw Error('Fechamentos divergentes. Confira a origem antes de importar.');
 if(cutover<=archive.lastDate)throw Error('Início do novo período deve ser posterior a '+archive.lastDate+'.');
 const count=archive.warnings.length;
 if(updating){
  const plan=B.archiveChanges(model.archive,archive);
  const next=B.apply(model,{type:'extendArchive',tables,cutover,acceptHistoricalCommission:count>0,acceptReconciledHistory:true});
  const summary='Atualizar histórico de '+model.archive.history.length+' para '+next.archive.history.length+' lançamentos?\n'+
   'Novos registros: '+plan.added.length+'\n'+
   'Ajustes reconhecidos de piso de R$ 50,00: '+plan.changes.length+'; aumento do custo histórico: '+money(plan.laborDelta)+'; redução correspondente do resultado.\n'+
   'Registros explicitamente marcados TESTE V4 ausentes na planilha: '+plan.excluded.length+'\n'+
   plan.excluded.map(x=>displayDate(x.date)+' — vendas '+money(x.sales)+'; funcionários '+money(x.labor)).join('\n')+
   '\nTransição: '+displayDate(cutover)+'.\n'+count+' divergências de comissão serão preservadas sem criar obrigações.\nCadastros e registros novos permanecem intactos. Uma cópia local integral anterior será preservada.\nConfirme somente se a planilha atual deve ser a referência para esses ajustes.';
  if(!confirm(summary))return;
  session?.stop('Automático pausado para atualização histórica.');
  const backupKey=key+'.beforeArchiveUpdate',old=localStorage.getItem(backupKey);
  if(old!==null&&old!==persisted)throw Error('Já existe uma cópia anterior de atualização. Preserve-a e solicite conferência antes de nova atualização.');
  if(locked||localStorage.getItem(key)!==persisted)throw Error('Dados locais alterados.');
  localStorage.setItem(backupKey,persisted);if(localStorage.getItem(backupKey)!==persisted)throw Error('Cópia anterior não confirmada.');
  persist(next);const result='Histórico atualizado: '+next.archive.history.length+' lançamentos. Confira antes de enviar ao Drive.';message(result);$('archiveFile').value='';return result;
 }
 let next=B.apply(model,{type:'archive',tables,cutover,acceptHistoricalCommission:count>0});const rows=tables['Funcionários'].slice(3);const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();const names=new Set();for(const r of rows){if(!r[0]||!['comissao','diaria'].includes(norm(r[1])))break;const n=norm(r[0]);if(names.has(n))throw Error('Funcionário duplicado na origem.');names.add(n);const employeeId=uid();next=B.apply(next,{type:'labor',command:{type:'employee',id:employeeId,name:String(r[0]).trim()}});if(norm(r[1])==='comissao'||norm(r[3])!=='sim'){next=B.apply(next,{type:'labor',command:{type:'status',employeeId,active:false}})}else{if(typeof r[2]!=='number'||r[2]<0)throw Error('Diária de origem inválida.');next=B.apply(next,{type:'labor',command:{type:'rate',id:uid(),employeeId,from:cutover,rate:Math.round(r[2]*100)}})}}if(!next.archive.history.length)throw Error('Histórico sem lançamentos.');if(!confirm('Importar '+next.archive.history.length+' lançamentos preservados, até '+displayDate(archive.lastDate)+', e iniciar novo período em '+displayDate(cutover)+'?\n'+
 'Funcionários ativos no novo regime de diárias: '+next.labor.employees.filter(e=>e.active).length+'. Cadastros de comissão ficam inativos; histórico preservado.\n'+
 (count?'ATENÇÃO: '+count+' divergências históricas de saldo de comissão serão preservadas exatamente como registradas, sem gerar dívidas, créditos ou pagamentos novos. Confirme somente se deseja manter esses valores para conferência.\n':'')+
 'A planilha original não será alterada.'))return;persist(next);const result='Histórico importado localmente: '+next.archive.history.length+' lançamentos. Confira os valores antes de usar.';message(result);$('archiveFile').value='';return result;},'archiveFeedback');
$('import').onchange=()=>withUi(async()=>{try{const backup=await fileJson('import');if(globalThis.BarracaConfig?.reviewOnly===true)throw Error('Importação de backup local bloqueada na conferência.');if(backup.format!=='barraca-pilot-v1')throw Error('Formato de backup incompatível.');validateLocal(backup.data);if(!backup.data.archive)throw Error('Backup sem histórico.');if(!confirm('Restaurar este backup local? A versão atual será preservada.'))return;session?.stop('Automático pausado após importação.');localStorage.setItem(key+'.beforeRestore',persisted);if(localStorage.getItem(key+'.beforeRestore')!==persisted)throw Error('Cópia anterior não confirmada.');persist(backup.data);message('Backup local restaurado. Confira a versão do Drive antes de enviar.')}finally{$('import').value=''}});
function refreshCloud(info){
 const connected=!!auth?.getAccount()&&localStorage.getItem(key+'.cloudAccount')===auth.getAccount()&&!locked&&navigator.onLine!==false;
 const active=connected&&!!session?.state().auto;const busy=cloudBusy||!!session?.state().busy||!!auth?.status().busy;
 for(const id of ['googleHome','googleSettings']){const e=$(id);e.textContent=connected?'Conectado ao Google':'Conectar ao Google';e.className='secondary '+(connected?'statusOn':'statusOff');e.disabled=!auth||!window.google?.accounts?.oauth2||busy||locked||navigator.onLine===false;}
 $('cloudAuto').className='secondary '+(active?'statusOn':'statusOff');$('cloudAuto').textContent=active?'Sincronização automática ativa':'Ativar sincronização automática';
 for(const id of ['cloudSend','cloudRestore','cloudHistory','cloudAuto'])$(id).disabled=!connected||busy;
 $('cloudSend').disabled=$('cloudSend').disabled||!model.archive;
 $('cloudAuto').disabled=$('cloudAuto').disabled||!model.archive;
 $('cloudDisconnect').disabled=!auth?.getToken()||busy;
 if(globalThis.BarracaConfig?.reviewOnly===true){$('cloudAuto').disabled=true;$('cloudRestore').disabled=$('cloudRestore').disabled||!!model.archive&&!session?.base();}
 if(info?.msg)$('cloudStatus').textContent=info.msg;
 const ready=globalThis.BarracaConfig?.reviewOnly===false&&!!model.archive&&active;
 const status=$('operationStatus');
 status.textContent=globalThis.BarracaConfig?.reviewOnly!==false?'Modo conferência.':locked?'Dados locais bloqueados ou alterados em outra aba. Confira antes de registrar.':navigator.onLine===false?'Sem internet. Dados locais preservados; conecte-se antes de registrar.':!model.archive?'Restaure ou importe o histórico antes de registrar.':active?'Sincronização automática ativa. Os registros são conferidos com o Drive antes de salvar.':'Para registrar, conecte ao Google e ative o envio automático após conferir a versão local.';
 status.hidden=ready;
 $('syncHelpStatus').hidden=!ready;
}
let siaIdentity=null,siaDaily=null,siaUiReady=false;
function queueSiaDaily(){if(siaDaily&&!locked&&model.archive)siaDaily.remember(model);}
function initSiaDaily(){
 if(siaUiReady||globalThis.BarracaConfig?.siaDailyEnabled!==true||!window.google?.accounts?.id||!globalThis.BarracaSiaDaily)return;
 const id=google.accounts.id,box=$('siaDailySignIn'),status=$('siaDailyStatus');
 if(!box||!status)return;
 siaUiReady=true;$('siaDailyPanel').hidden=false;
 const paint=()=>{box.hidden=!!siaIdentity;if(!siaIdentity&&!box.firstChild)id.renderButton(box,{theme:'outline',size:'medium'});};
 siaDaily=BarracaSiaDaily.publisher({getToken:()=>siaIdentity,notify:(message,expired)=>{
  if(expired)siaIdentity=null;
  status.textContent=message;paint();
 }});
 id.initialize({client_id:BarracaConfig.clientId,callback:async response=>{
  if(!response?.credential)return;
  siaIdentity=response.credential;siaDaily.reset();paint();
  try{
   const base=session?.base();
   // A sign-in cannot publish a local-only or restored old backup.
   if(base&&model.archive&&!locked&&await protocol.canAuto({state:model,base}))queueSiaDaily();
   else status.textContent='O canal recebe os próximos registros assim que estiverem sincronizados com o Drive.';
  }catch{status.textContent='Aguardando a próxima operação sincronizada com o Drive.';}
 }});
 status.textContent='A integração utiliza a mesma conta administrativa do Estoque.';paint();
 setInterval(()=>{if(navigator.onLine!==false)void siaDaily.flush();},30000);
}
function initCloud(){
 const cfg=globalThis.BarracaConfig;if(!cfg?.clientId||!cfg?.origin){$('cloudStatus').textContent='Google Drive aguardando configuração da origem e do cliente OAuth. Dados permanecem locais.';refreshCloud();return}
 try{
  const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),x=>x.toString(16).padStart(2,'0')).join('');
  auth=BarracaGoogleAuth.create({clientId:cfg.clientId,origin:cfg.origin,notify:()=>refreshCloud()});
  const remote=BarracaDrive.create({getToken:()=>auth.getToken(),getAccount:()=>auth.getAccount()});
  protocol=BarracaSync.create({remote,hash,validate:x=>{validateLocal(x);if(!x.archive)throw Error('Backup remoto sem histórico.');return x}});
  session=BarracaCloudSession.create({storage:localStorage,key,readState:()=>model,replaceState:persist,validate:validateLocal,protocol,hash,getAccount:()=>auth.getAccount(),confirmAction:async t=>confirm(t),notify:refreshCloud});
  let linking=false,quietTried=false;
  async function connect(quiet=false){
   if(linking||locked||session.state().busy||navigator.onLine===false)return;
   linking=true;quietTried=true;session.stop();
   try{
    await auth.connect({quiet,identify:remote.identify,approve:async a=>{
     const pin=localStorage.getItem(key+'.cloudAccount');
     if(pin&&pin!==a.id)throw Error('Conta diferente da vinculada.');
     return !!pin||(!quiet&&confirm('Vincular a conta '+a.email+'?'));
    }});
    await session.bind();quietTried=false;
    if(!quiet)localStorage.setItem(resumePreference,'on');
    if(cfg.reviewOnly!==true&&session.wantsAuto())await receiveCloud(true);
    else $('cloudStatus').textContent='Conta conectada. A sincronização automática está desativada.';
   }catch(e){session.stop();if(quiet)$('cloudStatus').textContent='Conecte ao Google se a sessão não puder ser retomada automaticamente.';else throw e}
   finally{linking=false;refreshCloud()}
  }
  function resumeDrive(){
   if(document.hidden||locked||linking||cloudBusy||session.state().busy||navigator.onLine===false)return;
   if(auth.getAccount()){void receiveCloud();return;}
   if(!quietTried&&window.google?.accounts?.oauth2&&localStorage.getItem(key+'.cloudAccount')&&localStorage.getItem(resumePreference)!=='off')void connect(true);
  }
  window.addEventListener('focus',resumeDrive);
  window.addEventListener('pageshow',resumeDrive);
  window.addEventListener('online',resumeDrive);
  document.addEventListener('visibilitychange',resumeDrive);
  for(const id of ['googleHome','googleSettings'])$(id).onclick=()=>auth.getAccount()?showAction('settingsAction'):withUi(()=>connect());
  $('cloudSend').onclick=()=>withUi(async()=>{if(!model.archive)throw Error('Importe o histórico primeiro.');await session.send();if(globalThis.BarracaConfig?.reviewOnly!==true&&session.wantsAuto())await session.enable()});
  $('cloudRestore').onclick=()=>withUi(async()=>{await session.restore({requireClean:!!model.archive});if(globalThis.BarracaConfig?.reviewOnly!==true&&session.wantsAuto())await session.enable()});
  $('cloudHistory').onclick=()=>withUi(async()=>{await session.inspect()});
  $('cloudAuto').onclick=()=>withUi(async()=>{if(globalThis.BarracaConfig?.reviewOnly===true)throw Error('Envio automático bloqueado na conferência.');if(session.state().auto)session.disable();else await session.enable()});
  $('cloudDisconnect').onclick=()=>{localStorage.setItem(resumePreference,'off');session.stop('Conexão encerrada.');auth.disconnect();siaIdentity=null;siaDaily?.reset();refreshCloud()};
  $('cloudStatus').textContent='Carregando autorização Google...';
  const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
  script.onload=()=>{$('cloudStatus').textContent='Conecte a conta Google para sincronizar.';refreshCloud();initSiaDaily();resumeDrive()};
  script.onerror=()=>{$('cloudStatus').textContent='Não foi possível carregar a autorização Google. Recarregue a página.';refreshCloud()};
  document.head.append(script);
  setInterval(()=>{if(!auth.getAccount()&&session.state().auto)session.stop('Autorização expirada. Reconecte ao Google.');refreshCloud()},10000);
 }catch(e){auth=null;session=null;protocol=null;$('cloudStatus').textContent=e.message}refreshCloud();
}
async function receiveCloud(initial=false){
 if(globalThis.BarracaConfig?.reviewOnly!==false||!auth?.getAccount()||!session?.wantsAuto()||locked||(!initial&&cloudBusy)||session.state().busy||navigator.onLine===false||document.hidden)return;
 try{
  const result=await session.receive({isEmpty:raw=>raw===emptySnapshot,canReplace:()=>!syncDraft});
  if((result.state==='received'||result.state==='current')&&model.archive&&globalThis.BarracaConfig.siaDailyEnabled===true)queueSiaDaily();
 }catch(e){$('cloudStatus').textContent='Sincronização protegida: '+e.message;refreshCloud()}
}
setInterval(()=>void receiveCloud(),60000);
window.addEventListener('storage',e=>{if(e.key===null||e.key===key||e.key===key+'.cloudBase'||e.key===key+'.cloudAccount'){locked=true;session?.invalidate();message('Outra aba alterou os dados. Recarregue antes de continuar.');refreshCloud()}});
window.addEventListener('offline',()=>{session?.stop('Sem internet. Dados locais preservados.');refreshCloud()});
window.addEventListener('online',refreshCloud.bind(null,undefined));

function bounds(m){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))throw Error('Mês inválido.');const [y,n]=m.split('-').map(Number),last=new Date(Date.UTC(y,n,0)).getUTCDate();return [m+'-01',m+'-'+String(last).padStart(2,'0')]}
function make(tag,t,cls){const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(cls)e.className=cls;return e}
function allSales(){const old=(model.archive?.history||[]).map(x=>({...x,legacy:true}));const fresh=model.sales.map(x=>({id:x.id,date:x.date,sales:x.amount,labor:s.shifts.filter(j=>j.date===x.date).reduce((n,j)=>n+j.rate+j.extra-j.discount,0),expense:model.expenses.filter(e=>e.date===x.date).reduce((n,e)=>n+e.amount,0),note:x.note,legacy:false}));return old.concat(fresh).sort((a,b)=>b.date.localeCompare(a.date))}
function saleCard(x){const d=make('details'),title=make('summary');title.append(make('span',displayDate(x.date)),make('span',money(x.sales)));d.append(title,make('p','Funcionários: '+money(x.labor)+' · Despesas: '+money(x.expense)),make('p','Resultado da Barraca: '+money(x.legacy?x.result:x.sales-x.labor-x.expense)),make('small',x.legacy?'Histórico preservado — somente leitura':'Novo lançamento'));if(x.legacy)d.append(make('p','Comissão histórica: '+money(x.commission)+' · Extra: '+money(x.extra)+' · Adiantamento: '+money(x.advance)+' · Saldo registrado: '+money(x.commissionBalance)));if(x.note)d.append(make('p',x.note));if(!x.legacy&&globalThis.BarracaConfig?.reviewOnly===false){const edit=make('button','Editar dia','secondary editDayButton');edit.type='button';edit.setAttribute('aria-label','Editar dia '+displayDate(x.date));edit.onclick=()=>openDayEditor(x.id);const remove=make('button','Excluir dia','secondary dangerSecondary');remove.type='button';remove.setAttribute('aria-label','Excluir dia '+displayDate(x.date));remove.onclick=()=>openDeleteDay(x.id);const actions=make('div',undefined,'dayCardActions');actions.append(edit,remove);d.append(actions)}return d}
function renderHome(){
 const [from,to]=bounds($('homeMonth').value||today.slice(0,7)),r=B.report(model,from,to),k=$('homeKpis');k.replaceChildren();
 for(const [label,value] of [['Faturamento',r.legacyDays+r.newDays?money(r.sales):'Sem lançamentos'],['Funcionários',money(r.laborAccrued)],['Despesas',money(r.operatingExpense)],['Resultado da Barraca (sem CMV)',r.legacyDays+r.newDays?money(r.operatingResult):'Não apurado']]){const c=make('div',label,'kpi');c.append(make('strong',value));k.append(c)}
 $('homeCoverage').textContent=(r.legacyDays+r.newDays)+' dia(s) com vendas registradas. Resultado sem CMV; consulte a Central Financeira para consolidação.';
 $('employeeMonth').textContent='Mês: '+displayMonth(from.slice(0,7));
 const e=$('homeEmployees'),activeEmployees=s.employees.filter(emp=>emp.active);e.replaceChildren();for(const emp of activeEmployees){const summary=r.labor.employees.find(x=>x.employeeId===emp.id),rate=s.rates.filter(x=>x.employeeId===emp.id&&x.from<=to).sort((a,b)=>b.from.localeCompare(a.from))[0];const c=make('article',undefined,'employeeCard');c.append(make('strong',emp.name),make('small','Ativo · '+(rate?'Diária '+money(rate.rate):'Diária não definida')));const g=make('div',undefined,'employeeStats');for(const [l,v] of [['Dias',String(summary.days)],['Pago',money(summary.paid)],['Em aberto',money(summary.outstanding)]]){const a=make('div',l);a.append(make('b',v));g.append(a)}const edit=make('button','Editar','secondary employeeEditButton');edit.type='button';edit.setAttribute('aria-label','Editar '+emp.name);edit.onclick=()=>openEmployeeEditor(emp.id);c.append(g,edit);e.append(c)}if(!activeEmployees.length)e.append(make('p','Nenhum funcionário ativo.'));
 const entries=allSales();$('recentSales').replaceChildren();for(const x of entries.slice(0,3))$('recentSales').append(saleCard(x));if(!entries.length)$('recentSales').append(make('p','Nenhum lançamento registrado.'));
 $('dailyHistory').replaceChildren();const filtered=entries.filter(x=>x.date>=from&&x.date<=to);for(const x of filtered)$('dailyHistory').append(saleCard(x));if(!filtered.length)$('dailyHistory').append(make('p','Nenhum lançamento no mês selecionado.'));
}
function changeMonth(delta){const [y,m]=$('homeMonth').value.split('-').map(Number),d=new Date(Date.UTC(y,m-1+delta,1));$('homeMonth').value=d.toISOString().slice(0,7);renderHome()}
$('homeMonth').value=today.slice(0,7);$('homeMonth').onchange=renderHome;$('prevMonth').onclick=()=>changeMonth(-1);$('nextMonth').onclick=()=>changeMonth(1);
$('showHistory').onclick=()=>{const e=$('dailyHistory'),button=$('showHistory');e.hidden=!e.hidden;$('recentSales').hidden=!e.hidden;button.textContent=e.hidden?'Ver lançamentos do mês':'Voltar aos últimos lançamentos';button.setAttribute('aria-expanded',String(!e.hidden));$('historyHeading').textContent=e.hidden?'Últimos lançamentos':'Lançamentos do mês'};
let deletingDay=null,deleteDayBase=null,deleteDayPrevDraft=false,deleteDaySaved=false,deleteDayBusy=false;
function openDeleteDay(id){
 const sale=model.sales.find(x=>x.id===id),editor=$('deleteDayEditor');if(!sale||editor.open||cloudBusy)return;
 deletingDay=id;deleteDayBase=persisted;deleteDayPrevDraft=syncDraft;deleteDaySaved=false;syncDraft=true;
 const shifts=s.shifts.filter(x=>x.date===sale.date),protectedShifts=shifts.filter(x=>s.payments.some(p=>p.shiftId===x.id)||(s.allocations||[]).some(a=>a.shiftId===x.id));
 const expenses=model.expenses.filter(x=>x.date===sale.date),unpaid=shifts.length-protectedShifts.length;
 $('deleteDaySummary').textContent='Fechamento de '+displayDate(sale.date)+' · Vendas: '+money(sale.amount);
 $('deleteDayExpensesText').textContent='Excluir também '+expenses.length+' despesa(s) do dia ('+money(expenses.reduce((n,x)=>n+x.amount,0))+')';
 $('deleteDayShiftsText').textContent='Excluir também '+unpaid+' presença(s) sem pagamento vinculado';
 $('deleteDayProtected').textContent=protectedShifts.length?protectedShifts.length+' presença(s) com pagamento ou adiantamento vinculado serão preservadas.':'';
 $('deleteDayExpenses').checked=false;$('deleteDayExpenses').disabled=!expenses.length;
 $('deleteDayShifts').checked=false;$('deleteDayShifts').disabled=!unpaid;
 $('deleteDayFeedback').textContent='';$('deleteDayFeedback').removeAttribute('data-state');
 editor.showModal();$('deleteDayCancel').focus();
}
function cancelDeleteDay(){if(!deleteDayBusy)$('deleteDayEditor').close()}
$('deleteDayClose').onclick=cancelDeleteDay;$('deleteDayCancel').onclick=cancelDeleteDay;
$('deleteDayEditor').addEventListener('cancel',e=>{if(deleteDayBusy)e.preventDefault()});
$('deleteDayEditor').addEventListener('close',()=>{if(!deleteDaySaved&&persisted===deleteDayBase)syncDraft=deleteDayPrevDraft;deletingDay=null});
$('deleteDayConfirm').onclick=()=>withUi(async()=>{
 operationBase();if(deleteDayBase!==persisted)throw Error('Os dados mudaram. Feche a exclusão e confira a versão atual.');
 const sale=model.sales.find(x=>x.id===deletingDay);if(!sale)throw Error('Fechamento não encontrado.');
 const draft=B.deleteDay(model,{id:sale.id,date:sale.date,removeExpenses:$('deleteDayExpenses').checked,removeUnpaidShifts:$('deleteDayShifts').checked});
 deleteDayBusy=true;
 const ids=['deleteDayConfirm','deleteDayClose','deleteDayCancel'];for(const id of ids)$(id).disabled=true;
 const body=$('deleteDayEditor').querySelector('.employeeEditorBody');body.inert=true;
 try{
  const result=await saveOperation(draft.state,()=>{deleteDaySaved=true;deleteDayBase=persisted});
  const t='Fechamento excluído. '+result;message(t);$('deleteDayEditor').close();return t;
 }finally{deleteDayBusy=false;body.inert=false;for(const id of ids)$(id).disabled=false}
},'deleteDayFeedback');
let dayEditing=null,dayEditorBase=null,dayEditorPrevDraft=false,dayEditorSaved=false,dayEditorBusy=false;
function dayInput(label,value,cls,type='number'){
 const l=make('label',label),input=make('input');input.className=cls;input.type=type;input.value=value;
 if(type==='number'){input.inputMode='decimal';input.min='0';input.step='.01'}else input.maxLength=120;
 l.append(input);return l;
}
function dayCents(input){
 if(input.value===''||!input.validity.valid||!Number.isFinite(input.valueAsNumber))throw Error('Confira os valores informados.');
 return Math.round(input.valueAsNumber*100);
}
function addDayExpense(expense=null){
 const card=make('div',undefined,'dayExpense');card.dataset.id=expense?.id||uid();
 const row=make('div',undefined,'row');
 row.append(dayInput('Categoria',expense?.category||'','editCategory','text'),dayInput('Descrição',expense?.description||'','editDescription','text'),dayInput('Valor (R$)',expense?(expense.amount/100).toFixed(2):'','editAmount'));
 card.append(row);
 const remove=make('button','Remover despesa','secondary');remove.type='button';remove.onclick=()=>{
  const removed=card.classList.toggle('dayRemoved');for(const i of row.querySelectorAll('input'))i.disabled=removed;remove.textContent=removed?'Desfazer remoção':'Remover despesa';
 };card.append(remove);$('dayEditorExpenses').append(card);
}
function openDayEditor(id){
 const sale=model.sales.find(x=>x.id===id),editor=$('dayEditor');if(!sale||editor.open||cloudBusy)return;
 dayEditing=id;dayEditorBase=persisted;dayEditorPrevDraft=syncDraft;dayEditorSaved=false;syncDraft=true;
 $('dayEditorDate').textContent='Fechamento de '+displayDate(sale.date);
 $('dayEditorSales').value=(sale.amount/100).toFixed(2);$('dayEditorNote').value=sale.note;
 $('dayEditorFeedback').textContent='';$('dayEditorFeedback').removeAttribute('data-state');
 const people=$('dayEditorPeople');people.replaceChildren();
 for(const e of s.employees){
  const old=s.shifts.find(x=>x.employeeId===e.id&&x.date===sale.date);
  if(!old&&!e.active)continue;
  const rate=old||s.rates.filter(x=>x.employeeId===e.id&&x.from<=sale.date).sort((a,b)=>b.from.localeCompare(a.from))[0];
  const paid=old&&(s.payments.some(p=>p.shiftId===old.id)||(s.allocations||[]).some(a=>a.shiftId===old.id));
  const card=make('div',undefined,'dayPresence');card.dataset.id=old?.id||uid();card.dataset.employeeId=e.id;
  const l=make('label',undefined,'dayCheck'),check=make('input');check.type='checkbox';check.checked=!!old;check.disabled=!!paid||!rate;check.className='editPresence';
  l.append(check,make('span',e.name+' — '+(rate?money(rate.rate):'diária não definida')+(paid?' · pagamento vinculado':'')));card.append(l);
  const row=make('div',undefined,'row');row.append(dayInput('Extra (R$)',((old?.extra||0)/100).toFixed(2),'editExtra'),dayInput('Desconto (R$)',((old?.discount||0)/100).toFixed(2),'editDiscount'));
  card.append(row);const toggle=()=>{row.hidden=!check.checked};check.onchange=toggle;toggle();people.append(card);
 }
 if(!people.children.length)people.append(make('p','Nenhum funcionário disponível.'));
 $('dayEditorExpenses').replaceChildren();for(const e of model.expenses.filter(x=>x.date===sale.date))addDayExpense(e);
 editor.showModal();$('dayEditorSales').focus();
}
$('dayEditorAddExpense').onclick=()=>{if(!dayEditorBusy)addDayExpense()};
$('dayEditorClose').onclick=()=>{if(!dayEditorBusy)$('dayEditor').close()};
$('dayEditor').addEventListener('cancel',e=>{if(dayEditorBusy)e.preventDefault()});
$('dayEditor').addEventListener('close',()=>{if(!dayEditorSaved&&persisted===dayEditorBase)syncDraft=dayEditorPrevDraft;dayEditing=null});
$('dayEditorSave').onclick=()=>withUi(async()=>{
 operationBase();if(dayEditorBase!==persisted)throw Error('Os dados mudaram. Feche a edição e confira a versão atual.');
 const sale=model.sales.find(x=>x.id===dayEditing);if(!sale)throw Error('Fechamento não encontrado.');
 const shifts=[...$('dayEditorPeople').querySelectorAll('.dayPresence')].filter(x=>x.querySelector('.editPresence').checked).map(x=>({id:x.dataset.id,employeeId:x.dataset.employeeId,extra:dayCents(x.querySelector('.editExtra')),discount:dayCents(x.querySelector('.editDiscount'))}));
 const expenses=[...$('dayEditorExpenses').querySelectorAll('.dayExpense:not(.dayRemoved)')].map(x=>({id:x.dataset.id,category:x.querySelector('.editCategory').value,description:x.querySelector('.editDescription').value,amount:dayCents(x.querySelector('.editAmount'))}));
 const draft=B.editDay(model,{id:sale.id,date:sale.date,amount:dayCents($('dayEditorSales')),note:val('dayEditorNote'),shifts,expenses});
 if(JSON.stringify(draft.state)===persisted)return 'Nenhuma alteração necessária.';
 const before=B.report(model,sale.date,sale.date),after=draft.report;
 const removedShifts=model.labor.shifts.filter(x=>x.date===sale.date&&!shifts.some(j=>j.id===x.id));
 const removedExpenses=model.expenses.filter(x=>x.date===sale.date&&!expenses.some(j=>j.id===x.id));
 if(!confirm('Confirmar correção de '+displayDate(sale.date)+'?\nVendas: '+money(before.sales)+' → '+money(after.sales)+'\nFuncionários: '+money(before.laborAccrued)+' → '+money(after.laborAccrued)+'\nDespesas: '+money(before.operatingExpense)+' → '+money(after.operatingExpense)+'\nResultado sem CMV: '+money(after.operatingResult)+'\nPresenças retiradas: '+removedShifts.length+' · Despesas retiradas: '+removedExpenses.length+'\nPagamentos preservados. A versão anterior fica no histórico do Drive.'))return;
 dayEditorBusy=true;$('dayEditorSave').disabled=true;$('dayEditorClose').disabled=true;
 const body=$('dayEditor').querySelector('.employeeEditorBody');body.inert=true;
 try{
  const result=await saveOperation(draft.state,()=>{dayEditorSaved=true;dayEditorBase=persisted});
  const t='Dia atualizado. '+result;message(t);$('dayEditor').close();return t;
 }finally{dayEditorBusy=false;body.inert=false;$('dayEditorSave').disabled=false;$('dayEditorClose').disabled=false}
},'dayEditorFeedback');
let editingEmployee=null,employeeEditorBase=null;
function openEmployeeEditor(employeeId=null){
 const e=employeeId?s.employees.find(x=>x.id===employeeId):null;
 if(employeeId&&!e)return;
 const editor=$('employeeEditor');if(editor.open)return;
 editingEmployee=employeeId;employeeEditorBase=persisted;
 $('employeeEditorTitle').textContent=e?'Editar funcionário':'Novo funcionário';
 $('employeeEditorName').value=e?.name||'';
 $('employeeEditorRate').value='';$('employeeEditorFrom').value=today;
 $('employeeEditorRateLabel').firstChild.textContent=e?'Nova diária (R$)':'Diária (R$)';
 const current=e&&s.rates.filter(r=>r.employeeId===e.id&&r.from<=today).sort((a,b)=>b.from.localeCompare(a.from))[0];
 $('employeeEditorCurrentRate').textContent=e?(current?'Diária atual: '+money(current.rate)+' · desde '+displayDate(current.from):'Diária ainda não definida'):'';
 $('employeeEditorRateFields').hidden=!!e&&!e.active;
 $('employeeEditorHint').textContent=e&&!e.active?'Funcionário inativo. Reative-o para configurar uma nova diária.':'Uma nova diária não altera jornadas nem pagamentos já registrados.';
 $('employeeEditorFeedback').textContent='';$('employeeEditorFeedback').removeAttribute('data-state');
 $('employeeEditorSave').disabled=false;
 editor.showModal();$('employeeEditorName').focus();
}
$('employeeNewHome').onclick=()=>openEmployeeEditor();
$('employeeEditorClose').onclick=()=>{$('employeeEditor').close()};
$('employeeEditorSave').onclick=()=>withUi(async()=>{
 operationBase();
 if(employeeEditorBase!==persisted)throw Error('Os dados mudaram. Feche esta edição e reabra para conferir a versão atual.');
 const e=editingEmployee?s.employees.find(x=>x.id===editingEmployee):null;
 if(editingEmployee&&!e)throw Error('Funcionário não encontrado.');
 const command={type:'employeeProfile',id:uid(),employeeId:editingEmployee,name:val('employeeEditorName')};
 if(! $('employeeEditorRateFields').hidden&&val('employeeEditorRate')!==''){
  const from=val('employeeEditorFrom');
  if(from<model.cutover)throw Error('A vigência deve ser posterior à transição.');
  command.newRate={id:uid(),from,rate:number('employeeEditorRate')};
 }
 const next=B.apply(model,{type:'labor',command});
 if(JSON.stringify(next)===persisted)return 'Nenhuma alteração necessária.';
 $('employeeEditorSave').disabled=true;
 try{
  const result=await saveOperation(next);
  const t=(e?'Funcionário atualizado. ':'Funcionário cadastrado. ')+result;
  const panel=$('employeePanelFeedback');panel.textContent=t;panel.dataset.state=result.includes('envio não confirmado')?'notice':'success';
  const operation=$('operationFeedback');operation.textContent=t;operation.dataset.state=panel.dataset.state;
  message(t);$('employeeEditor').close();return t;
 }finally{$('employeeEditorSave').disabled=false;}
},'employeeEditorFeedback');
function openClosingChat(){const chat=$('saleAction');$('barracaActions').open=false;if(!chat.open){chat.showModal();$('closingChatOpen').setAttribute('aria-expanded','true');$('closingChatClose').focus();}}
$('closingChatOpen').onclick=openClosingChat;
$('closingChatClose').onclick=()=>$('saleAction').close();
$('saleAction').addEventListener('close',()=>{$('closingChatOpen').setAttribute('aria-expanded','false');$('closingChatOpen').focus({preventScroll:true});});
let reportHomeMonth=$('homeMonth').value;
function showAction(id){
 if(id==='saleAction'){openClosingChat();return;}
 const section=$(id),view=$('actionView'),menu=$('barracaActions');
 if(!section||!section.classList.contains('actionForm'))return;
 // Only the chosen workspace is shown. Hidden fields remain in their original DOM.
 if(section.hidden){for(const d of section.querySelectorAll('details'))d.open=false;}
 for(const form of view.querySelectorAll('.actionForm'))form.hidden=form!==section;
 if(id==='settingsAction'&&!model.archive)$('archiveAction').open=true;
 if(id==='reportAction'&&reportHomeMonth!==$('homeMonth').value){reportHomeMonth=$('homeMonth').value;const [from,to]=bounds(reportHomeMonth);$('from').value=from;$('to').value=reportHomeMonth===today.slice(0,7)?today:to;renderReport()}
 view.hidden=false;$('homeView').hidden=true;$('homeConnection').hidden=id==='settingsAction';menu.open=false;
 menu.scrollIntoView({block:'start'});
 section.querySelector('h2').focus({preventScroll:true});
}
function closeAction(){
 const view=$('actionView'),menu=$('barracaActions');
 for(const form of view.querySelectorAll('.actionForm'))form.hidden=true;
 view.hidden=true;$('homeView').hidden=false;$('homeConnection').hidden=false;menu.open=true;
 menu.scrollIntoView({block:'start'});
 menu.querySelector('summary').focus({preventScroll:true});
}
$('actionBack').onclick=closeAction;
$('barracaActions').addEventListener('toggle',()=>{if($('barracaActions').open&&!$('actionView').hidden)closeAction()});
for(const button of document.querySelectorAll('[data-open-action]'))button.onclick=()=>showAction(button.dataset.openAction);
for(const button of document.querySelectorAll('.sectionHelp'))button.onclick=()=>{const panel=$(button.getAttribute('aria-controls'));panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));};

render();initCloud();
})();