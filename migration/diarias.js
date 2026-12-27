/* Motor de diárias. Dados monetários em centavos inteiros. Não acessa servidores. */
(function(root){
'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const date=x=>{check(typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x),'Data inválida.');const d=new Date(x+'T00:00:00Z');check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===x,'Data inválida.');return x};
const cents=x=>{check(Number.isSafeInteger(x)&&x>=0,'Valor inválido em centavos.');return x};
const id=x=>{check(typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x),'Identificador inválido.');return x};
const name=x=>{check(typeof x==='string'&&x.trim().length>0&&x.length<=120,'Nome inválido.');return x.trim()};
const unique=(arr,key)=>{check(new Set(arr.map(x=>x[key])).size===arr.length,'Registros duplicados.')};
function empty(){return {schema:1,employees:[],rates:[],shifts:[],payments:[],allocations:[],legacy:[]}}
function applied(s,p,until='9999-12-31'){return (s.allocations||[]).filter(a=>a.paymentId===p.id&&a.date<=until).reduce((n,a)=>n+a.amount,0)}
function shiftBalance(s,r,until='9999-12-31'){return r.rate+r.extra-r.discount-s.payments.filter(p=>p.shiftId===r.id&&p.date<=until).reduce((n,p)=>n+p.amount,0)-(s.allocations||[]).filter(a=>a.shiftId===r.id&&a.date<=until).reduce((n,a)=>n+a.amount,0)}
function creditBalance(s,p,until='9999-12-31'){return !p.shiftId&&p.date<=until?p.amount-applied(s,p,until):0}
function verify(s){
 check(s&&s.schema===1,'Formato de diárias incompatível.');
 for(const k of ['employees','rates','shifts','payments','legacy'])check(Array.isArray(s[k]),'Campo inválido: '+k);
 for(const k of ['employees','rates','shifts','payments'])unique(s[k],'id');
 for(const e of s.employees){id(e.id);name(e.name);check(typeof e.active==='boolean','Situação inválida.');}
 const employee=e=>check(s.employees.some(x=>x.id===e),'Funcionário não encontrado.');
 for(const r of s.rates){id(r.id);employee(r.employeeId);date(r.from);cents(r.rate);}
 check(new Set(s.rates.map(x=>x.employeeId+'|'+x.from)).size===s.rates.length,'Reajuste duplicado.');
 for(const r of s.shifts){id(r.id);employee(r.employeeId);date(r.date);cents(r.rate);cents(r.extra);cents(r.discount);check(r.discount<=r.rate+r.extra,'Desconto maior que diária.');}
 check(new Set(s.shifts.map(x=>x.employeeId+'|'+x.date)).size===s.shifts.length,'Presença duplicada.');
 for(const p of s.payments){id(p.id);employee(p.employeeId);date(p.date);cents(p.amount);check(p.amount>0,'Pagamento zero.');check(['payment','advance'].includes(p.kind),'Tipo inválido.');if(p.shiftId){const r=s.shifts.find(x=>x.id===p.shiftId);check(r&&r.employeeId===p.employeeId,'Pagamento vinculado inválido.');}}
 if(s.allocations!==undefined)check(Array.isArray(s.allocations),'Conciliações inválidas.');
 unique(s.allocations||[],'id');
 for(const a of s.allocations||[]){id(a.id);date(a.date);cents(a.amount);check(a.amount>0,'Conciliação zero.');const p=s.payments.find(p=>p.id===a.paymentId),r=s.shifts.find(r=>r.id===a.shiftId);check(p&&r&&!p.shiftId&&p.employeeId===r.employeeId,'Adiantamento ou jornada incompatível.');check(a.date>=p.date&&a.date>=r.date,'Conciliação anterior ao adiantamento ou jornada.');}
 for(const p of s.payments)check(applied(s,p)<=p.amount,'Crédito excedido.');
 for(const r of s.shifts)check(shiftBalance(s,r)>=0,'Pagamento excede diária.');
 return s;
}
function apply(state,command){
 verify(state);const s=clone(state),c=command;s.allocations=s.allocations||[];check(c&&typeof c.type==='string','Ação inválida.');
 const getEmployee=x=>{const e=s.employees.find(e=>e.id===x);check(e,'Funcionário não encontrado.');return e};
 switch(c.type){
 case 'employee':s.employees.push({id:id(c.id),name:name(c.name),active:true});break;
 // One profile save is atomic and keeps the employee identifier and every recorded shift/payment.
 case 'employeeProfile':{
  const e=c.employeeId?getEmployee(c.employeeId):{id:id(c.id),name:name(c.name),active:true};
  e.name=name(c.name);
  if(!c.employeeId)s.employees.push(e);
  if(c.newRate!==undefined){
   check(e.active,'Reative o funcionário antes de alterar a diária.');
   const from=date(c.newRate.from),rate=cents(c.newRate.rate);
   const old=s.rates.find(r=>r.employeeId===e.id&&r.from===from);
   if(old){
    if(old.rate!==rate){
     const next=s.rates.filter(r=>r.employeeId===e.id&&r.from>from).sort((a,b)=>a.from.localeCompare(b.from))[0];
     check(!s.shifts.some(j=>j.employeeId===e.id&&(j.rateId===old.id||(j.date>=from&&(!next||j.date<next.from)))),'Já existe jornada com esta diária. Escolha outra data de vigência.');
     old.rate=rate;
    }
   }else{s.rates.push({id:id(c.newRate.id),employeeId:e.id,from,rate});}
  }
  break;
 }
 case 'status':{const e=getEmployee(c.employeeId);check(typeof c.active==='boolean','Situação inválida.');e.active=c.active;break;}
 case 'rate':{const e=getEmployee(c.employeeId);check(e.active,'Funcionário inativo.');s.rates.push({id:id(c.id),employeeId:e.id,from:date(c.from),rate:cents(c.rate)});break;}
 case 'shift':{const e=getEmployee(c.employeeId);check(e.active,'Funcionário inativo.');date(c.date);const rate=s.rates.filter(x=>x.employeeId===e.id&&x.from<=c.date).sort((a,b)=>b.from.localeCompare(a.from))[0];check(rate,'Cadastre uma diária válida para esta data.');s.shifts.push({id:id(c.id),employeeId:e.id,date:c.date,rate:rate.rate,rateId:rate.id,extra:cents(c.extra??0),discount:cents(c.discount??0),note:String(c.note??'').slice(0,500)});break;}
 case 'payment':{const e=getEmployee(c.employeeId);s.payments.push({id:id(c.id),employeeId:e.id,date:date(c.date),kind:c.kind||'payment',shiftId:c.shiftId||null,amount:cents(c.amount),note:String(c.note??'').slice(0,500)});break;}
 case 'allocate':{const p=s.payments.find(p=>p.id===c.paymentId),r=s.shifts.find(r=>r.id===c.shiftId);check(p&&r&&!p.shiftId&&p.employeeId===r.employeeId,'Selecione crédito e jornada do mesmo funcionário.');s.allocations.push({id:id(c.id),paymentId:p.id,shiftId:r.id,date:date(c.date),amount:cents(c.amount)});break;}
 default:throw Error('Ação desconhecida.');
 }
 return verify(s);
}
function report(s,from,to){
 verify(s);date(from);date(to);check(from<=to,'Período inválido.');
 const within=x=>x.date>=from&&x.date<=to;
 const employees=s.employees.map(e=>{
 const shifts=s.shifts.filter(x=>x.employeeId===e.id&&within(x)),payments=s.payments.filter(x=>x.employeeId===e.id&&within(x));
 const earned=shifts.reduce((n,x)=>n+x.rate+x.extra-x.discount,0),paid=payments.reduce((n,x)=>n+x.amount,0);
 const outstanding=shifts.reduce((n,x)=>n+shiftBalance(s,x,to),0);
 const unallocated=s.payments.filter(x=>x.employeeId===e.id).reduce((n,x)=>n+creditBalance(s,x,to),0);
 return {employeeId:e.id,name:e.name,active:e.active,days:shifts.length,earned,paid,outstanding,unallocated};
 });
 return {from,to,employees,expenseAccrued:employees.reduce((n,x)=>n+x.earned,0),cashPaid:employees.reduce((n,x)=>n+x.paid,0),outstanding:employees.reduce((n,x)=>n+x.outstanding,0),unallocated:employees.reduce((n,x)=>n+x.unallocated,0)};
}
root.BarracaDiarias={empty,verify,apply,report,shiftBalance,creditBalance};
})(typeof globalThis!=='undefined'?globalThis:this);
