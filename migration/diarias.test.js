// Execute: node -e "require('./migration/diarias.js');require('./migration/diarias.test.js')"
console.log((function(){
const D=globalThis.BarracaDiarias;let s=D.empty();
const a=c=>s=D.apply(s,c),assert=(v,m)=>{if(!v)throw Error(m)};
a({type:'employee',id:'a',name:'Funcionário A'});a({type:'employee',id:'b',name:'Funcionário B'});a({type:'employee',id:'c',name:'Funcionário C'});
a({type:'rate',id:'r1',employeeId:'a',from:'2026-01-01',rate:10000});a({type:'rate',id:'r2',employeeId:'b',from:'2026-01-01',rate:8000});a({type:'rate',id:'r3',employeeId:'c',from:'2026-01-01',rate:9000});
a({type:'shift',id:'s1',employeeId:'a',date:'2026-01-02',extra:1000,discount:500});
a({type:'shift',id:'s2',employeeId:'b',date:'2026-01-02'});a({type:'shift',id:'s3',employeeId:'c',date:'2026-01-02'});
a({type:'rate',id:'r4',employeeId:'a',from:'2026-01-03',rate:12000});a({type:'shift',id:'s4',employeeId:'a',date:'2026-01-04'});
a({type:'payment',id:'p1',employeeId:'a',date:'2026-01-05',shiftId:'s1',amount:5000});
a({type:'payment',id:'p2',employeeId:'a',date:'2026-01-06',shiftId:'s1',amount:5500});
a({type:'payment',id:'p3',employeeId:'b',date:'2026-01-02',amount:2000,kind:'advance'});
a({type:'status',employeeId:'a',active:false});
const r=D.report(s,'2026-01-01','2026-01-31');assert(s.shifts[0].rate===10000&&s.shifts[3].rate===12000,'Reajuste histórico');assert(r.expenseAccrued===39500&&r.cashPaid===12500&&r.outstanding===29000&&r.unallocated===2000,'Competência e caixa');assert(r.employees.length===3,'Três funcionários');assert(!r.employees[0].active,'Inativação');
let rejected=0;for(const c of [{type:'shift',id:'x',employeeId:'b',date:'2026-01-02'},{type:'shift',id:'y',employeeId:'a',date:'2026-01-08'},{type:'payment',id:'z',employeeId:'a',date:'2026-01-08',shiftId:'s1',amount:1}])try{D.apply(s,c)}catch{rejected++}
assert(rejected===3,'Bloqueios');return {ok:true,checks:['três funcionários','reajuste histórico','diária individual','extras/descontos','pagamento parcial','adiantamento separado','inativação','duplicidade','excesso de pagamento','competência versus caixa']};
})());

// Profile editing keeps IDs and historical amounts, and rejects used-rate alteration atomically.
{
 const D=globalThis.BarracaDiarias,assert=require('node:assert/strict');
 const create=D.apply(D.empty(),{type:'employeeProfile',id:'f1',name:' Fictício ',newRate:{id:'r1',from:'2026-12-01',rate:3000}});
 assert.equal(create.employees[0].name,'Fictício');
 const worked=D.apply(create,{type:'shift',id:'s1',employeeId:'f1',date:'2026-12-02'});
 const paid=D.apply(worked,{type:'payment',id:'p1',employeeId:'f1',date:'2026-12-02',shiftId:'s1',amount:1000});
 const changed=D.apply(paid,{type:'employeeProfile',employeeId:'f1',name:'Nome corrigido',newRate:{id:'r2',from:'2026-12-03',rate:3500}});
 assert.deepEqual(changed.employees,[{id:'f1',name:'Nome corrigido',active:true}]);
 assert.deepEqual(changed.shifts,paid.shifts);assert.deepEqual(changed.payments,paid.payments);assert.deepEqual(changed.rates[0],paid.rates[0]);
 assert.equal(D.apply(changed,{type:'shift',id:'s2',employeeId:'f1',date:'2026-12-03'}).shifts[1].rate,3500);
 assert.throws(()=>D.apply(changed,{type:'employeeProfile',employeeId:'f1',name:'Outro nome',newRate:{id:'r3',from:'2026-12-01',rate:9999}}),/jornada/);
 assert.equal(changed.employees[0].name,'Nome corrigido');
 const corrected=D.apply(changed,{type:'employeeProfile',employeeId:'f1',name:'Nome corrigido',newRate:{id:'r3',from:'2026-12-03',rate:3600}});
 assert.equal(corrected.rates[1].id,'r2');assert.equal(corrected.rates[1].rate,3600);
 const inactive=D.apply(corrected,{type:'status',employeeId:'f1',active:false});
 assert.throws(()=>D.apply(inactive,{type:'employeeProfile',employeeId:'f1',name:'Outro nome',newRate:{id:'r4',from:'2026-12-04',rate:3000}}),/Reative/);
 assert.equal(D.apply(inactive,{type:'employeeProfile',employeeId:'f1',name:'Nome inativo'}).employees[0].active,false);
 console.log('Perfil: cadastro e diária atômicos, nome/ID, histórico preservado, reajuste futuro e correção de diária sem jornada.');
}
