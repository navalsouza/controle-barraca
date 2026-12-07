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
function empty(){return {schema:1,employees:[],rates:[],shifts:[],payments:[],legacy:[]}}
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
 for(const r of s.shifts){check(s.payments.filter(p=>p.shiftId===r.id).reduce((n,p)=>n+p.amount,0)<=r.rate+r.extra-r.discount,'Pagamento excede diária.');}
 return s;
}
function apply(state,command){
 verify(state);const s=clone(state),c=command;check(c&&typeof c.type==='string','Ação inválida.');
 const getEmployee=x=>{const e=s.employees.find(e=>e.id===x);check(e,'Funcionário não encontrado.');return e};
 switch(c.type){
 case 'employee':s.employees.push({id:id(c.id),name:name(c.name),active:true});break;
 case 'status':{const e=getEmployee(c.employeeId);check(typeof c.active==='boolean','Situação inválida.');e.active=c.active;break;}
 case 'rate':{const e=getEmployee(c.employeeId);check(e.active,'Funcionário inativo.');s.rates.push({id:id(c.id),employeeId:e.id,from:date(c.from),rate:cents(c.rate)});break;}
 case 'shift':{const e=getEmployee(c.employeeId);check(e.active,'Funcionário inativo.');date(c.date);const rate=s.rates.filter(x=>x.employeeId===e.id&&x.from<=c.date).sort((a,b)=>b.from.localeCompare(a.from))[0];check(rate,'Cadastre uma diária válida para esta data.');s.shifts.push({id:id(c.id),employeeId:e.id,date:c.date,rate:rate.rate,rateId:rate.id,extra:cents(c.extra??0),discount:cents(c.discount??0),note:String(c.note??'').slice(0,500)});break;}
 case 'payment':{const e=getEmployee(c.employeeId);s.payments.push({id:id(c.id),employeeId:e.id,date:date(c.date),kind:c.kind||'payment',shiftId:c.shiftId||null,amount:cents(c.amount),note:String(c.note??'').slice(0,500)});break;}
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
 const outstanding=shifts.reduce((n,x)=>n+x.rate+x.extra-x.discount-s.payments.filter(p=>p.shiftId===x.id).reduce((n,p)=>n+p.amount,0),0);
 const unallocated=payments.filter(x=>!x.shiftId).reduce((n,x)=>n+x.amount,0);
 return {employeeId:e.id,name:e.name,active:e.active,days:shifts.length,earned,paid,outstanding,unallocated};
 });
 return {from,to,employees,expenseAccrued:employees.reduce((n,x)=>n+x.earned,0),cashPaid:employees.reduce((n,x)=>n+x.paid,0),outstanding:employees.reduce((n,x)=>n+x.outstanding,0),unallocated:employees.reduce((n,x)=>n+x.unallocated,0)};
}
root.BarracaDiarias={empty,verify,apply,report};
})(typeof globalThis!=='undefined'?globalThis:this);
