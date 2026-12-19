import assert from 'node:assert/strict';
import '../migration/sia-daily.js';
const t=Date.parse('2026-12-19T14:55:00Z');
const state={
 archive:{history:[{date:'2026-12-02',sales:12000,labor:2000,expense:1000,note:'Private'},{date:'2026-08-02',sales:3000,labor:500,expense:100,note:'old'}]},
 sales:[{date:'2026-12-18',amount:18000,note:'Private'}],
 expenses:[{date:'2026-12-18',amount:600,description:'Private'},{date:'2026-12-19',amount:500}],
 labor:{shifts:[{date:'2026-12-18',rate:1000,extra:200,discount:100,employeeId:'Private'}],payments:[{date:'2026-12-18',amount:10000}]}
};
const passed=BarracaSiaDaily.snapshot(state,t);
assert.deepEqual(passed.days,[{day:'2026-12-02',sales:12000,labor:2000,expenses:1000},{day:'2026-12-18',sales:18000,labor:1100,expenses:600},{day:'2026-12-19',sales:null,labor:0,expenses:500}]);
assert.ok(!JSON.stringify(passed).includes('Private'));
let count=0,token=null,notify=[],resolve;
const client=BarracaSiaDaily.publisher({now:()=>t,getToken:()=>token,notify:(message,expired)=>notify.push({message,expired}),fetcher:(url,opts)=>{
 count++;assert.match(url,/sia-relay-producao.*\/v1\/barraca\/closing$/);assert.equal(opts.credentials,'omit');assert.equal(opts.method,'PUT');assert.deepEqual(JSON.parse(opts.body),passed);
 return new Promise(r=>{resolve=r;});
}});
client.remember(state);assert.equal(count,0);
token='fixture-id';
let initial=client.flush();resolve(Response.json({code:'unavailable'},{status:503}));await initial;assert.equal(count,1);
let retry=client.flush();resolve(Response.json({status:'checked'}));await retry;assert.equal(count,2);
client.remember(state);await client.flush();assert.equal(count,2);
assert.match(notify.at(-1).message,/sincronizados/);
console.log('Barraca: fila reenvia sem duplicar e compartilha só totais diários, sem funcionários nem detalhes.');
