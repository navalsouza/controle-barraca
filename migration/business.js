/* Operações comerciais do novo painel. Não grava na planilha de origem. */
(function(root){
'use strict';
const check=(v,m)=>{if(!v)throw Error(m)},clone=x=>JSON.parse(JSON.stringify(x));
const date=x=>{check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),'Data inválida.');const d=new Date(x+'T00:00:00Z');check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===x,'Data inválida.');return x};
const id=x=>{check(typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x),'ID inválido.');return x};
const cents=x=>{check(Number.isSafeInteger(x)&&x>=0,'Valor inválido.');return x};
const label=x=>{check(typeof x==='string'&&x.trim().length>0&&x.length<=120,'Informe uma descrição válida.');return x.trim()};
const note=x=>String(x??'').slice(0,500);
function empty(){return {schema:1,cutover:null,archive:null,sales:[],expenses:[],investments:[],labor:root.BarracaDiarias.empty()}}
function verify(s){
 check(s&&s.schema===1,'Formato incompatível.');
 root.BarracaDiarias.verify(s.labor);
 if(s.archive!==null){check(s.archive?.schema==='barraca-legacy-v1','Histórico incompatível.');const rebuilt=root.BarracaLegacy.importArchive(s.archive.raw);check(JSON.stringify(rebuilt)===JSON.stringify(s.archive),'Histórico não confere com origem.');check(s.cutover&&(!rebuilt.lastDate||s.cutover>rebuilt.lastDate),'Data de transição inválida.');}
 if(s.cutover!==null)date(s.cutover);
 const after=d=>check(!s.cutover||d>=s.cutover,'Data anterior à transição. Consulte o histórico.');
 if(s.voidedDays!==undefined){
  check(Array.isArray(s.voidedDays)&&new Set(s.voidedDays).size===s.voidedDays.length,'Datas de exclusão inválidas.');
  for(const d of s.voidedDays){date(d);check(s.cutover&&d>=s.cutover,'Exclusão anterior à transição.');}
 }
 for(const k of ['sales','expenses','investments']){
  check(Array.isArray(s[k]),'Tabela inválida: '+k);
  check(new Set(s[k].map(x=>x.id)).size===s[k].length,'ID duplicado: '+k);
  for(const r of s[k]){id(r.id);date(r.date);after(r.date);cents(r.amount);check(typeof r.note==='string'&&r.note.length<=500,'Observação inválida.');if(k!=='sales')label(r.description);if(k==='expenses')label(r.category);if(k==='investments')check(['contribution','withdrawal','asset'].includes(r.kind),'Tipo de investimento inválido.');}
 }
 check(new Set(s.sales.map(x=>x.date)).size===s.sales.length,'Já existe fechamento de vendas nesta data.');
 for(const x of [...s.labor.shifts,...s.labor.payments,...(s.labor.allocations||[])])after(x.date);
 return s;
}
// Reconcile a known historical minimum-wage correction and explicitly marked test entry.
function archiveChanges(previous,next){
 const byDate=new Map(next.history.map(r=>[r.date,r])),oldDates=new Set(previous.history.map(r=>r.date));
 const changes=[],excluded=[],added=next.history.filter(r=>!oldDates.has(r.date)).map(r=>r.date);
 const signature=({sourceRow,...r})=>JSON.stringify(r);
 const stable=({sourceRow,commissionBalance,labor,result,...r})=>JSON.stringify(r);
 for(const r of previous.history){
  const n=byDate.get(r.date);
  if(!n){
   check(/^TESTE V4\.?$/i.test(r.note.trim()),'Registro anterior ausente em '+r.date+'. Atualização bloqueada.');
   excluded.push({date:r.date,sales:r.sales,labor:r.labor,expense:r.expense,result:r.result});continue;
  }
  if(signature(n)===signature(r))continue;
  const delta=n.labor-r.labor;
  check(stable(n)===stable(r)&&r.daily===0&&r.commissionBalance===r.labor&&r.labor<5000&&n.commissionBalance===5000&&n.labor===5000&&delta>0&&n.result===r.result-delta,'Alteração não reconhecida em '+r.date+'. Atualização bloqueada.');
  changes.push({date:r.date,before:r.labor,after:n.labor,delta});
 }
 return {added,changes,excluded,laborDelta:changes.reduce((n,r)=>n+r.delta,0)};
}
function apply(state,c){
 verify(state);const s=clone(state);
 switch(c.type){
 case 'archive':{
  check(!s.archive&&!s.sales.length&&!s.expenses.length&&!s.investments.length&&!s.labor.shifts.length&&!s.labor.payments.length,'Importe o histórico antes dos registros novos.');
  const a=root.BarracaLegacy.importArchive(c.tables);check(!a.warnings.length||(c.acceptHistoricalCommission===true&&a.warnings.every(w=>w.type==='saldo-comissao-divergente')),'Há divergências no histórico. Confira a origem.');
  s.archive=a;s.cutover=date(c.cutover);break;
 }
 case 'extendArchive':{
  check(s.archive&&s.cutover,'Importe o histórico inicial primeiro.');
  const next=root.BarracaLegacy.importArchive(c.tables),previous=s.archive,cutover=date(c.cutover);
  check(next.history.length>previous.history.length,'O arquivo não acrescenta lançamentos ao histórico.');
  check(cutover>=s.cutover&&cutover>next.lastDate,'A transição deve ser posterior ao último lançamento e não pode retroceder.');
  check(!next.warnings.length||(c.acceptHistoricalCommission===true&&next.warnings.every(w=>w.type==='saldo-comissao-divergente')),'Há divergências no histórico. Confira a origem.');
  if(c.acceptReconciledHistory===true)archiveChanges(previous,next);
  else {
   const byDate=new Map(next.history.map(r=>[r.date,r]));
   const signature=({sourceRow,...r})=>JSON.stringify(r);
   for(const r of previous.history){const n=byDate.get(r.date);check(n&&signature(n)===signature(r),'Histórico anterior ausente ou alterado em '+r.date+'. Atualização bloqueada.');}
  }
  // Preserve detailed historic records, not just the daily totals.
  for(const key of ['Despesas','Investimentos','_Jornadas']){
   const normalize=r=>JSON.stringify(r.slice(0).reverse().filter((v,i,a)=>i>=a.findIndex(x=>x!==null&&x!=='')).reverse());
   const rows=a=>a.filter(r=>r.some(x=>x!==null&&x!=='')).map(normalize);
   const counts=new Map();for(const r of rows(next.raw[key]))counts.set(r,(counts.get(r)||0)+1);
   for(const r of rows(previous.raw[key])){const n=counts.get(r)||0;check(n>0,'Detalhes históricos diferentes em '+key+'. Atualização bloqueada.');counts.set(r,n-1)}
  }
  s.archive=next;s.cutover=cutover;break;
 }
 case 'sale':s.sales.push({id:id(c.id),date:date(c.date),amount:cents(c.amount),note:note(c.note)});if(s.voidedDays)s.voidedDays=s.voidedDays.filter(d=>d!==c.date);break;
 case 'expense':s.expenses.push({id:id(c.id),date:date(c.date),amount:cents(c.amount),category:label(c.category),description:label(c.description),note:note(c.note)});break;
 case 'investment':s.investments.push({id:id(c.id),date:date(c.date),amount:cents(c.amount),kind:c.kind,description:label(c.description),note:note(c.note)});break;
 case 'labor':s.labor=root.BarracaDiarias.apply(s.labor,c.command);break;
 default:throw Error('Ação desconhecida.');
 }
 return verify(s);
}
// Build the entire daily closing in memory; callers persist only the final verified state.
function closeDay(state,c){
 verify(state);check(state.archive&&state.cutover,'Importe o histórico antes do fechamento.');
 const day=date(c.date);check(day>=state.cutover,'Data anterior à transição.');
 check(!state.sales.some(x=>x.date===day),'Já existe fechamento de vendas nesta data.');
 check(Array.isArray(c.shifts)&&c.shifts.length<=100&&Array.isArray(c.expenses)&&c.expenses.length<=100,'Fechamento inválido.');
 check(new Set(c.shifts.map(x=>x.employeeId)).size===c.shifts.length,'Funcionário repetido.');
 let next=apply(state,{type:'sale',id:c.id,date:day,amount:c.amount,note:c.note});
 for(const x of c.shifts)next=apply(next,{type:'labor',command:{type:'shift',id:x.id,employeeId:x.employeeId,date:day,extra:x.extra??0,discount:x.discount??0}});
 for(const x of c.expenses){check(cents(x.amount)>0,'Despesa deve ser positiva.');next=apply(next,{type:'expense',id:x.id,date:day,amount:x.amount,category:x.category,description:x.description});}
 return {state:next,report:report(next,day,day)};
}
// Correct the existing day in one validated snapshot. Keep its identifier and date,
 // preserve linked payments and prior immutable Drive versions, and never edit archived rows.
function editDay(state,c){
 verify(state);check(state.archive&&state.cutover,'Histórico obrigatório.');
 const day=date(c.date),sale=state.sales.find(x=>x.id===c.id&&x.date===day);
 check(sale&&day>=state.cutover,'Somente fechamentos novos podem ser editados.');
 check(Array.isArray(c.shifts)&&c.shifts.length<=100&&Array.isArray(c.expenses)&&c.expenses.length<=100,'Correção inválida.');
 check(new Set(c.shifts.map(x=>x.employeeId)).size===c.shifts.length,'Funcionário repetido.');
 check(new Set(c.expenses.map(x=>x.id)).size===c.expenses.length,'Despesa repetida.');
 let next=clone(state);
 const target=next.sales.find(x=>x.id===sale.id);
 target.amount=cents(c.amount);target.note=note(c.note);
 const oldShifts=state.labor.shifts.filter(x=>x.date===day);
 const kept=new Set(c.shifts.map(x=>x.employeeId));
 for(const x of oldShifts){
  if(kept.has(x.employeeId))continue;
  check(!state.labor.payments.some(p=>p.shiftId===x.id)&&!(state.labor.allocations||[]).some(a=>a.shiftId===x.id),'Não é possível retirar presença com pagamento ou adiantamento vinculado.');
 }
 next.labor.shifts=next.labor.shifts.filter(x=>x.date!==day||kept.has(x.employeeId));
 for(const x of c.shifts){
  const old=next.labor.shifts.find(j=>j.date===day&&j.employeeId===x.employeeId);
  if(old){check(x.id===old.id,'Jornada divergente.');old.extra=cents(x.extra??old.extra);old.discount=cents(x.discount??old.discount);}
  else next=apply(next,{type:'labor',command:{type:'shift',id:id(x.id),employeeId:x.employeeId,date:day,extra:x.extra??0,discount:x.discount??0}});
 }
 const oldExpenses=state.expenses.filter(x=>x.date===day);
 const wanted=new Set(c.expenses.map(x=>x.id));
 next.expenses=next.expenses.filter(x=>x.date!==day||wanted.has(x.id));
 for(const x of c.expenses){
  cents(x.amount);
  const old=next.expenses.find(e=>e.id===x.id);
  check(x.amount>0||old?.amount===0,'Despesa deve ser positiva.');
  if(old){check(old.date===day,'Despesa de outro dia.');old.amount=x.amount;old.category=label(x.category);old.description=label(x.description);}
  else {check(!oldExpenses.some(e=>e.id===x.id),'Despesa divergente.');next=apply(next,{type:'expense',id:id(x.id),date:day,amount:x.amount,category:x.category,description:x.description});}
 }
 verify(next);return {state:next,report:report(next,day,day)};
}
// Exclude only the selected app closing; optional linked day entries are explicitly chosen.
 // Drive versions are immutable; confirmed payments and allocated advances cannot be removed.
function deleteDay(state,c){
 verify(state);check(state.archive&&state.cutover,'Histórico obrigatório.');
 const day=date(c.date),sale=state.sales.find(x=>x.id===c.id&&x.date===day);
 check(sale&&day>=state.cutover,'Somente fechamentos novos podem ser excluídos.');
 check(typeof c.removeExpenses==='boolean'&&typeof c.removeUnpaidShifts==='boolean','Escolha o que deseja excluir.');
 const next=clone(state);
 const linked=id=>state.labor.payments.some(p=>p.shiftId===id)||(state.labor.allocations||[]).some(a=>a.shiftId===id);
 const shifts=state.labor.shifts.filter(x=>x.date===day);
 const removable=shifts.filter(x=>!linked(x.id));
 const expenses=state.expenses.filter(x=>x.date===day);
 next.sales=next.sales.filter(x=>x.id!==sale.id);
 if(c.removeExpenses)next.expenses=next.expenses.filter(x=>x.date!==day);
 if(c.removeUnpaidShifts){const ids=new Set(removable.map(x=>x.id));next.labor.shifts=next.labor.shifts.filter(x=>!ids.has(x.id));}
 // An explicit zero contribution stays in the SIA snapshot, so the relay does not
 // interpret a deleted day as an incomplete source. No replacement sale is created.
 next.voidedDays=[...new Set([...(next.voidedDays||[]),day])].sort();
 verify(next);
 return {state:next,removedExpenses:c.removeExpenses?expenses.length:0,removedShifts:c.removeUnpaidShifts?removable.length:0,protectedShifts:shifts.length-removable.length};
}
function report(s,from,to){
 verify(s);date(from);date(to);check(from<=to,'Período inválido.');
 const within=x=>x.date>=from&&x.date<=to;
 const total=(a)=>a.filter(within).reduce((n,x)=>n+x.amount,0);
 const history=(s.archive?.history||[]).filter(within);
 const old=Object.fromEntries(['sales','labor','expense','result'].map(k=>[k,history.reduce((n,x)=>n+x[k],0)]));
 const labor=root.BarracaDiarias.report(s.labor,from,to);
 const sales=total(s.sales),expenses=total(s.expenses);
 const investments=Object.fromEntries(['contribution','withdrawal','asset'].map(k=>[k,total(s.investments.filter(x=>x.kind===k))]));
 // Histórico preserva o resultado registrado. Novas despesas operacionais assumem pagamento na data.
 // Compras de estoque, transferências e integração externa ainda não incluídas.
 return {from,to,legacyDays:history.length,newDays:s.sales.filter(within).length,
 sales:old.sales+sales,operatingExpense:old.expense+expenses,laborAccrued:old.labor+labor.expenseAccrued,
 operatingResult:old.result+sales-expenses-labor.expenseAccrued,
 newOperatingCash:sales-expenses-labor.cashPaid,
 newNetCash:sales-expenses-labor.cashPaid+investments.contribution-investments.withdrawal-investments.asset,
 historicalCashAvailable:history.length===0,investments,labor,legacy:old};
}
root.BarracaBusiness={empty,verify,apply,report,closeDay,editDay,deleteDay,archiveChanges};
})(globalThis);
