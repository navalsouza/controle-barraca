/* Arquivo histórico somente leitura. Nenhuma informação pessoal pré-cadastrada.
 * Todas as quantias normalizadas são centavos inteiros; as tabelas de origem são preservadas.
 */
(function(root){
'use strict';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const clone=x=>JSON.parse(JSON.stringify(x));
const blank=v=>v==null||v==='';
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const text=v=>String(v??'').trim();
function date(v){
 let s;
 if(typeof v==='number'&&Number.isFinite(v)&&v>=1&&v<100000){s=new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10)}
 else if(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)){s=v}
 else if(typeof v==='string'&&/^\d{2}\/\d{2}\/\d{4}$/.test(v)){const [d,m,y]=v.split('/');s=y+'-'+m+'-'+d}
 else throw Error('Data de lançamento inválida.');
 const dt=new Date(s+'T00:00:00Z');check(Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===s,'Data inválida.');return s
}
function cents(v,field){if(blank(v))return 0;check(typeof v==='number'&&Number.isFinite(v),'Valor numérico inválido: '+field);const c=Math.round(v*100);check(Number.isSafeInteger(c)&&Math.abs(v*100-c)<0.00001,'Precisão monetária inválida: '+field);return c}
function sheet(s,k){check(Array.isArray(s[k])&&s[k].every(Array.isArray),'Aba ausente: '+k);return s[k]}
const required=['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação'];
function importArchive(tables){
 check(tables&&typeof tables==='object','Arquivo inválido.');
 const launches=sheet(tables,'Lançamentos'),employees=sheet(tables,'Funcionários'),shifts=sheet(tables,'_Jornadas');
 for(const k of ['Despesas','Investimentos'])sheet(tables,k);
 check(required.every((k,i)=>norm(launches[0]?.[i])===norm(k)),'Cabeçalho de Lançamentos diferente do esperado.');
 const h=employees[2]||[];check(['Nome','Regime','Valor diária (R$)','Ativo','Observação'].every((x,i)=>norm(x)===norm(h[i])),'Cabeçalho de Funcionários incompatível.');
 const sh=shifts[2]||[];check(['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID'].every((x,i)=>norm(x)===norm(sh[i])),'Cabeçalho de Jornadas incompatível.');
 const history=[],warnings=[],dates=new Set();
 for(let i=1;i<launches.length;i++){
  const a=launches[i];if(a.slice(0,12).every(blank))continue;
  check(!blank(a[0]),'Lançamento sem data na linha '+(i+1));
  const day=date(a[0]);check(!dates.has(day),'Data duplicada no histórico: '+day);dates.add(day);
  const record={id:'legacy-day-'+day,date:day,sales:cents(a[1],'vendas'),commission:cents(a[2],'comissão'),extra:cents(a[3],'extra'),advance:cents(a[4],'adiantamento'),commissionBalance:cents(a[5],'saldo'),attendance:text(a[6]),daily:cents(a[7],'diária'),labor:cents(a[8],'funcionários'),expense:cents(a[9],'despesas'),result:cents(a[10],'resultado'),note:text(a[11]),sourceRow:i+1};
  if(record.sales-record.labor-record.expense!==record.result)warnings.push({row:i+1,type:'resultado-divergente'});
  if(record.commission+record.extra-record.advance!==record.commissionBalance)warnings.push({row:i+1,type:'saldo-comissao-divergente'});
  history.push(record);
 }
 const byMonth={};
 for(const r of history){const m=r.date.slice(0,7);const z=byMonth[m]||(byMonth[m]={days:0,sales:0,labor:0,expense:0,result:0});z.days++;for(const k of ['sales','labor','expense','result'])z[k]+=r[k]}
 // Preserve old employee schedules, payments and all raw cells. Do not reinterpret these as new obligations.
 return {schema:'barraca-legacy-v1',history,byMonth,warnings,lastDate:history.map(r=>r.date).sort().pop()||null,raw:clone(tables)};
}
function combined(archive,daily,from,to){
 check(archive?.schema==='barraca-legacy-v1','Histórico inválido.');const f=date(from),t=date(to);check(f<=t,'Período inválido.');
 check(daily&&Array.isArray(daily.shifts),'Diárias inválidas.');
 if(archive.lastDate)check(!daily.shifts.some(x=>x.date<=archive.lastDate),'Jornada nova sobrepõe o período histórico. Separe a competência antes de consolidar.');
 const old=archive.history.filter(x=>x.date>=f&&x.date<=t);
 const report=root.BarracaDiarias.report(daily,f,t);
 return {from:f,to:t,legacyDays:old.length,legacySales:old.reduce((n,r)=>n+r.sales,0),legacyLabor:old.reduce((n,r)=>n+r.labor,0),legacyExpense:old.reduce((n,r)=>n+r.expense,0),legacyResult:old.reduce((n,r)=>n+r.result,0),newLabor:report.expenseAccrued,newCashPaid:report.cashPaid,newOutstanding:report.outstanding};
}
root.BarracaLegacy={importArchive,combined,date};
})(globalThis);
