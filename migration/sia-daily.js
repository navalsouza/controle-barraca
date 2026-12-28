(function(root){'use strict';
const endpoint='https://sia-relay-producao.cb-souza03.workers.dev/v1/barraca/closing';
const keys=['sales','labor','expenses'];
function snapshot(model,time){
 const v=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',timeZone:'America/Sao_Paulo'}).formatToParts(time);
 const y=Number(v.find(x=>x.type==='year').value),m=Number(v.find(x=>x.type==='month').value);
 const months=[new Date(Date.UTC(y,m-1,1)).toISOString().slice(0,7),new Date(Date.UTC(y,m-2,1)).toISOString().slice(0,7)],days=new Map();
 function day(d){if(!months.includes(d.slice(0,7)))return null;
  if(!days.has(d))days.set(d,{day:d,sales:null,labor:0,expenses:0});
  return days.get(d);
 }
 for(const h of model.archive?.history||[]){const x=day(h.date);if(x)Object.assign(x,{sales:h.sales,labor:h.labor,expenses:h.expense});}
 // A removed closing contributes zero sales but retains any real costs on that day.
 // Keep the date explicit: the server rejects omission of an already observed day.
 for(const d of model.voidedDays||[]){const x=day(d);if(x)x.sales=0;}
 for(const s of model.sales){const x=day(s.date);if(x)x.sales=s.amount;}
 for(const e of model.expenses){const x=day(e.date);if(x)x.expenses+=e.amount;}
 for(const s of model.labor.shifts){const x=day(s.date);if(x)x.labor+=s.rate+s.extra-s.discount;}
 const out=[...days.values()].sort((a,b)=>a.day.localeCompare(b.day));
 if(out.length>63||out.some(r=>keys.some(k=>(k!=='sales'||r[k]!==null)&&(!Number.isSafeInteger(r[k])||r[k]<0||r[k]>1e12))))throw Error('Totais diários inválidos.');
 return {format:'sia-barraca-daily-v2',collectedAt:new Date(time).toISOString(),days:out};
}
function publisher({fetcher=(...a)=>fetch(...a),getToken,now=Date.now,notify=()=>{}}){
 let pending=null,running=false,completed=null;
 function remember(model){const shot=snapshot(model,now());if(pending?.signature===JSON.stringify(shot.days))return;pending={model,signature:JSON.stringify(shot.days)};void flush();}
 async function flush(){
  if(running||!pending)return;
  const token=getToken();if(!token){notify('Conecte a Central uma vez para publicar os fechamentos automaticamente.');return;}
  const item=pending;if(item.signature===completed){pending=null;return;}running=true;
  try{
   const body=snapshot(item.model,now());
   const r=await fetcher(endpoint,{method:'PUT',credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(token!==getToken())return;
   if(r.status===401||r.status===403){notify('A conta de integração precisa ser reconectada. O fechamento está preservado.',true);return;}
   if(!r.ok)throw Error('A Central ainda não confirmou o envio.');
   const result=await r.json();
   if(!['checked','conflict','awaiting_sheet'].includes(result.status))throw Error('A Central não confirmou a versão.');
   if(token!==getToken())return;
   if(result.status==='awaiting_sheet'){notify('Aguardando a primeira leitura da planilha. O fechamento está preservado.');return;}
   if(pending===item)pending=null;completed=item.signature;
   notify(result.status==='conflict'?'Há dias divergentes entre o app e a planilha. O último resumo confiável foi mantido.':'Fechamentos sincronizados com a Central.');
  }catch(e){notify('Os fechamentos estão salvos. A Central ainda não confirmou; será feita nova tentativa.');}
  finally{running=false;if(pending&&pending!==item)void flush();}
 }
 function reset(){pending=null;completed=null;}
 return {remember,flush,reset};
}
root.BarracaSiaDaily={snapshot,publisher};
})(globalThis);
