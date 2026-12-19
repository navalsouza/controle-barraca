import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import '../migration/diarias.js';
import '../migration/legacy.js';
import '../migration/business.js';
const outboxMode=process.env.SIA_TEST_OUTBOX==='1';
const B=globalThis.BarracaBusiness,origin='https://controle-barraca.pages.dev',key='barraca.pilot.real.v1';
const tables={'Lançamentos':[['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação'],['2026-11-05',1000,50,0,0,0,'Sim',40,90,10,900,'Fechamento fictício']], 'Funcionários':[[],[],['Nome','Regime','Valor diária (R$)','Ativo','Observação']], '_Jornadas':[[],[],['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID']], 'Despesas':[[]], 'Investimentos':[[]]};
const initial=B.apply(B.empty(),{type:'archive',tables,cutover:'2026-11-06',acceptHistoricalCommission:true});
const marker='barraca-real-snapshot-v1';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const root={id:'file0',mimeType:'application/json',name:'BARRACA-SNAPSHOT-REAL-ficticio.json',appProperties:{marker,parent:'root',hash:digest(initial),nonce:'ficticio'}};
const drive=new Map([[root.id,{meta:root,payload:{...root.appProperties,state:initial}}]]), accepted=[],dialogs=[];
const browser=await chromium.launch({executablePath:process.env.SIA_CHROME_PATH||undefined});
async function device(width,local=null){
 const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
 await ctx.addInitScript(({key,local})=>{
  localStorage.setItem(key+'.cloudAccount','account-ficticio');
  if(local)localStorage.setItem(key,JSON.stringify(local));
 },{key,local});
 const page=await ctx.newPage();
 page.setDefaultTimeout(10000);
 await page.clock.install({time:new Date('2026-12-19T14:00:00Z')});
 page.on('dialog',async x=>{dialogs.push(x.message());if(x.message().startsWith('Confirmar fechamento'))await x.accept();else await x.dismiss()});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin===origin){
   const p=u.pathname==='/pilot/'?'/pilot/index.html':u.pathname;
   if(!/^\/(pilot|migration)\/[A-Za-z.-]+\.(js|html)$/.test(p))return route.abort();
   let body=readFileSync(new URL('..'+p,import.meta.url),'utf8');
   if(p==='/pilot/config.js'&&outboxMode)body=body.replace('siaOutboxEnabled:false','siaOutboxEnabled:true');
   return route.fulfill({contentType:p.endsWith('.html')?'text/html':'application/javascript',body});
  }
  if(u.origin==='https://accounts.google.com'&&u.pathname==='/gsi/client')return route.fulfill({contentType:'application/javascript',body:`
   let idCallback;
   window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:({callback})=>({requestAccessToken(args){
     window.oauthPrompt=args.prompt;queueMicrotask(()=>callback({access_token:'drive-ficticio',expires_in:3600}));
   }})},id:{initialize:({callback})=>{idCallback=callback;window.approveRelay=()=>idCallback({credential:'id-ficticio'})},
   renderButton:node=>{const b=document.createElement('button');b.textContent='Conta SIA fictícia';node.append(b)}}}};`});
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,PUT,POST'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const reply=json=>route.fulfill({headers,json});
  if(u.origin==='https://www.googleapis.com'){
   assert.equal(req.headers().authorization,'Bearer drive-ficticio');
   if(u.pathname==='/drive/v3/about')return reply({user:{permissionId:'account-ficticio',emailAddress:'barraca@example.invalid'}});
   if(u.pathname==='/drive/v3/files'&&u.searchParams.get('q').includes('siaOutbox')){
    assert.equal(outboxMode,true);
    return reply({files:[{id:'queue-sheet',mimeType:'application/vnd.google-apps.spreadsheet',ownedByMe:true,shared:false,appProperties:{siaOutbox:'barraca-sia-outbox-v1'}}]});
   }
   if(u.pathname==='/drive/v3/files')return reply({files:[...drive.values()].map(x=>x.meta)});
   if(u.pathname.startsWith('/drive/v3/files/')){
    const f=drive.get(u.pathname.split('/').at(-1));
    assert.ok(f);
    return reply(u.searchParams.get('alt')==='media'?f.payload:f.meta);
   }
   if(u.pathname==='/upload/drive/v3/files'){
    const boundary=req.headers()['content-type'].split('boundary=')[1];
    const [m,payload]=req.postData().split('--'+boundary).slice(1,3).map(x=>JSON.parse(x.slice(x.indexOf('\r\n\r\n')+4).trim()));
    assert.equal(payload.parent,[...drive.keys()].at(-1));
    const meta={...m,id:'file'+drive.size};
    drive.set(meta.id,{meta,payload});
    return reply(meta);
   }
  }
  if(u.origin==='https://sheets.googleapis.com'){
   assert.equal(outboxMode,true);assert.equal(req.headers().authorization,'Bearer drive-ficticio');
   assert.equal(u.searchParams.get('valueInputOption'),'RAW');
   const row=req.postDataJSON().values[0];
   assert.equal(row[0],'sia-outbox-row-v1');
   assert.equal(row[2],[...drive.keys()].at(-1),'the durable queue only gets the confirmed current revision');
   const totals=JSON.parse(row[5]);
   for(const d of totals)assert.deepEqual(Object.keys(d).sort(),['day','expenses','labor','sales']);
   accepted.push(totals);
   return reply({spreadsheetId:'queue-sheet',updates:{updatedRows:1,updatedData:{values:[row]}}});
  }
  if(u.pathname==='/v1/barraca/closing'){
   assert.equal(outboxMode,false);
   assert.equal(req.headers().authorization,'Bearer id-ficticio');
   const body=req.postDataJSON();
   assert.equal(body.format,'sia-barraca-daily-v2');
   for(const d of body.days)assert.deepEqual(Object.keys(d).sort(),['day','expenses','labor','sales']);
   accepted.push(body.days);
   return reply({status:'checked'});
  }
  return route.abort();
 });
 await page.goto(origin+'/pilot/');
 return page;
}
const count=(page,n)=>page.waitForFunction(([k,n])=>JSON.parse(localStorage.getItem(k)).sales.length===n&&JSON.parse(localStorage.getItem(k+'.cloudBase')||'{}').id==='file'+n,[key,n]);
const pulse=async page=>{await page.bringToFront();await page.clock.fastForward(60001);};
async function closeDay(page,date,amount){
 await page.locator("#barracaActions > summary").click();
 await page.locator('[data-open-action=saleAction]').click();
 await page.locator('#saleDate').fill(date);
 await page.locator('#saleAmount').fill(amount);
 await page.locator('#saleSave').click();
 await page.locator('#closingFeedback').filter({hasText:outboxMode?/Totais na fila automática/:/salvo e sincronizado com o Drive/}).waitFor();
}
try{
 const [pc,phone]=await Promise.all([device(1440),device(390)]);
 await Promise.all([count(pc,0),count(phone,0)]);
 await pc.waitForFunction(()=>window.oauthPrompt==='none');
 if(!outboxMode)await pc.evaluate(()=>window.approveRelay());
 await closeDay(pc,'2026-12-19','55.25');
 await count(pc,1);
 await pulse(phone);await count(phone,1);
 assert.equal(drive.size,2);
 assert.ok(accepted.some(days=>days.some(d=>d.day==='2026-12-19'&&d.sales===5525)));
 // A fresh launch receives the current version without clicking Restore.
 const pwa=await device(390);await count(pwa,1);
 await closeDay(phone,'2026-12-20','61.75');
 await count(phone,2);
 await pulse(pc);await count(pc,2);
 assert.equal(drive.size,3);
 // A user editing in the receiving device must not see the draft replaced.
 await pwa.locator("#barracaActions > summary").click();
 await pwa.locator('[data-open-action=saleAction]').click();
 await pwa.locator('#saleAmount').fill('17.00');
 await pulse(pwa);
 assert.equal(await pwa.locator('#saleAmount').inputValue(),'17.00');
 assert.equal(await pwa.evaluate(k=>JSON.parse(localStorage.getItem(k)).sales.length,key),1);
 // No confirmation beyond choosing to save the originating closures.
 assert.equal(dialogs.length,2);
 assert.ok(dialogs.every(x=>x.startsWith('Confirmar fechamento')));
}finally{await browser.close();}
console.log('Barraca: PC e celular se atualizam em ambos os sentidos, sem Restaurar; '+(outboxMode?'fila durável recebe só totais sem segunda autenticação.':'canal recebe só os totais após o Drive confirmar.'));
