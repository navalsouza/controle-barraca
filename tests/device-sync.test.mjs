import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import '../migration/diarias.js';
import '../migration/legacy.js';
import '../migration/business.js';
const B=globalThis.BarracaBusiness,origin='https://controle-barraca.pages.dev',key='barraca.pilot.real.v1';
const tables={'Lançamentos':[['Data','Vendas (R$)','Comissão Jhuly (R$)','Extra Jhuly (R$)','Adiant. Jhuly (R$)','Saldo Jhuly (R$)','Selma trabalhou?','Diária Selma (R$)','Total Funcionários (R$)','Despesas (R$)','Resultado líquido (R$)','Observação'],['2026-11-05',1000,50,0,0,0,'Sim',40,90,10,900,'Fechamento fictício']], 'Funcionários':[[],[],['Nome','Regime','Valor diária (R$)','Ativo','Observação']], '_Jornadas':[[],[],['Data','Funcionário','Valor do dia (R$)','Origem','Observação','ID']], 'Despesas':[[]], 'Investimentos':[[]]};
let initial=B.apply(B.empty(),{type:'archive',tables,cutover:'2026-11-06',acceptHistoricalCommission:true});
for(const command of [
 {type:'employee',id:'ativo',name:'Pessoa Ativa'},
 {type:'employee',id:'inativo',name:'Pessoa Inativa'},
 {type:'rate',id:'diaria-ativo',employeeId:'ativo',from:'2026-12-01',rate:3000},
 {type:'rate',id:'diaria',employeeId:'inativo',from:'2026-12-01',rate:4000},
 {type:'shift',id:'jornada',employeeId:'inativo',date:'2026-12-10'},
 {type:'payment',id:'pagamento',employeeId:'inativo',date:'2026-12-10',shiftId:'jornada',amount:1000},
 {type:'status',employeeId:'inativo',active:false}
]) initial=B.apply(initial,{type:'labor',command});
const marker='barraca-real-snapshot-v1';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const root={id:'file0',mimeType:'application/json',name:'BARRACA-SNAPSHOT-REAL-ficticio.json',appProperties:{marker,parent:'root',hash:digest(initial),nonce:'ficticio'}};
const drive=new Map([[root.id,{meta:root,payload:{...root.appProperties,state:initial}}]]), accepted=[],dialogs=[];
const browser=await chromium.launch({executablePath:process.env.SIA_CHROME_PATH||undefined});
async function device(width,local=null,startsOffline=false){
 const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});
 await ctx.addInitScript(({key,local,startsOffline})=>{
  window.mockOnline=!startsOffline;window.driveConnectAttempts=0;Object.defineProperty(navigator,'onLine',{get:()=>window.mockOnline});
  localStorage.setItem(key+'.cloudAccount','account-ficticio');
  if(local)localStorage.setItem(key,JSON.stringify(local));
 },{key,local,startsOffline});
 const page=await ctx.newPage();
 page.setDefaultTimeout(10000);
 await page.clock.install({time:new Date('2026-12-19T14:00:00Z')});
 page.on('dialog',async x=>{dialogs.push(x.message());if(x.message().startsWith('Confirmar fechamento')||x.message().startsWith('Confirmar correção'))await x.accept();else await x.dismiss()});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.origin===origin){
   const p=u.pathname==='/pilot/'?'/pilot/index.html':u.pathname;
   if(!/^\/(pilot|migration)\/[A-Za-z.-]+\.(js|html)$/.test(p))return route.abort();
   return route.fulfill({contentType:p.endsWith('.html')?'text/html':'application/javascript',body:readFileSync(new URL('..'+p,import.meta.url),'utf8')});
  }
  if(u.origin==='https://accounts.google.com'&&u.pathname==='/gsi/client')return route.fulfill({contentType:'application/javascript',body:`
   let idCallback;
   window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:({callback})=>({requestAccessToken(args){
     window.oauthPrompt=args.prompt;window.driveConnectAttempts++;queueMicrotask(()=>callback({access_token:'drive-ficticio',expires_in:3600}));
   }})},id:{initialize:({callback})=>{idCallback=callback;window.approveRelay=()=>idCallback({credential:'id-ficticio'})},
   renderButton:node=>{const b=document.createElement('button');b.textContent='Conta SIA fictícia';node.append(b)}}}};`});
  const headers={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,PUT,POST'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  const reply=json=>route.fulfill({headers,json});
  if(u.origin==='https://www.googleapis.com'){
   assert.equal(req.headers().authorization,'Bearer drive-ficticio');
   if(u.pathname==='/drive/v3/about')return reply({user:{permissionId:'account-ficticio',emailAddress:'barraca@example.invalid'}});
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
  if(u.pathname==='/v1/barraca/closing'){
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
async function closeDay(page,date,amount,withDetails=false){
 const chat=page.locator('#saleAction'),open=page.locator('#closingChatOpen');
 const box=await open.boundingBox();assert.ok(box&&box.y>=0&&box.y+box.height<=850);
 await open.click();await chat.waitFor({state:'visible'});
 assert.equal(await open.getAttribute('aria-expanded'),'true');
 await page.locator('#saleDate').fill(date);
 await page.locator('#saleAmount').fill(amount);
 if(withDetails){
  await page.locator('#closingEmployees input[value=ativo]').check();
  await page.locator('#saleNote').fill('Observação fictícia');
  await page.locator('.closingExtra summary').click();
  await page.locator('#closingExpenseCategory').fill('Material');
  await page.locator('#closingExpenseDescription').fill('Despesa fictícia');
  await page.locator('#closingExpenseAmount').fill('10.00');
  await page.locator('#closingChatClose').click();assert.equal(await chat.isVisible(),false);
  await page.locator('#barracaActions > summary').click();
  await page.locator('[data-open-action=saleAction]').click();
  assert.equal(await page.locator('#saleAmount').inputValue(),amount);
  assert.equal(await page.locator('#closingEmployees input[value=ativo]').isChecked(),true);
  assert.equal(await page.locator('#closingExpenseAmount').inputValue(),'10.00');
 }
 await page.locator('#saleSave').click();
 await page.locator('#closingFeedback').filter({hasText:/salvo e sincronizado com o Drive/}).waitFor();
 assert.equal(await page.locator('#saleAmount').inputValue(),'');
 if(withDetails)assert.equal(await page.locator('#closingEmployees input[value=ativo]').isDisabled(),true);
 await page.locator('#closingChatClose').click();
 assert.equal(await chat.isVisible(),false);
 await page.waitForFunction(()=>document.getElementById('closingChatOpen').getAttribute('aria-expanded')==='false');
}
try{
 const [pc,phone]=await Promise.all([device(1440),device(390)]);
 await Promise.all([count(pc,0),count(phone,0)]);

 // Ações are the only menu for the forms. No duplicated accordion cards on the dashboard.
 for(const page of [pc,phone]){
  const launch=page.locator('#closingChatOpen'),icon=launch.locator('svg'),area=await launch.boundingBox();
  assert.equal(await icon.evaluate(el=>getComputedStyle(el).animationName),'chatSymbolAlive');
  assert.equal(await launch.evaluate(el=>getComputedStyle(el,'::before').animationName),'chatHaloAlive');
  assert.equal((await launch.textContent()).trim(),'');
  assert.equal(await launch.evaluate(el=>getComputedStyle(el).borderRadius),'50%');
  const touchArea=await launch.boundingBox();assert.equal(touchArea.width,60);assert.equal(touchArea.height,60);
  assert.equal(await icon.evaluate(el=>{const a=el.getAnimations()[0];a.pause();a.currentTime=950;const moved=getComputedStyle(el).transform!=='none'&&getComputedStyle(el).transform!=='matrix(1, 0, 0, 1, 0, 0)';a.cancel();return moved}),true);
  assert.deepEqual(await launch.boundingBox(),area);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await launch.evaluate(el=>getComputedStyle(el,'::before').animationName),'none');
  assert.equal(await icon.evaluate(el=>getComputedStyle(el).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await launch.hover();
  assert.equal(await icon.evaluate(el=>getComputedStyle(el).animationName),'none');
  const hovered=await launch.evaluate(el=>getComputedStyle(el,'::before').transform);
  await page.mouse.down();
  assert.notEqual(await launch.evaluate(el=>getComputedStyle(el,'::before').transform),hovered);
  // Release outside to test touch response without opening the chat.
  await page.mouse.move(2,2);await page.mouse.up();
  assert.equal(await icon.evaluate(el=>getComputedStyle(el).animationName),'chatSymbolAlive');
  assert.deepEqual(await launch.boundingBox(),touchArea);

  // Routine details are hidden by default and available through the three contextual help buttons.
  assert.equal(await page.locator('#operationStatus').isVisible(),false);
  for(const [id,content] of [['syncHelp',/Sincronização automática ativa.*planilha histórica original/s],['monthlyHelp',/dia\(s\) com vendas registradas.*CMV/s],['resultHelp',/Despesas operacionais.*Compras e consumo de estoque/s]]){
   const button=page.locator('#'+id),panel=page.locator('#'+await button.getAttribute('aria-controls'));
   assert.equal(await panel.isVisible(),false);
   assert.equal(await button.getAttribute('aria-expanded'),'false');
   await button.click();
   assert.equal(await panel.isVisible(),true);
   assert.equal(await button.getAttribute('aria-expanded'),'true');
   assert.match(await panel.innerText(),content);
   if(id==='monthlyHelp')assert.equal(await page.locator('#homeCoverage').isVisible(),true);
   await button.click();
   assert.equal(await panel.isVisible(),false);
   assert.equal(await button.getAttribute('aria-expanded'),'false');
  }
  assert.match(await page.locator('#homeKpis').innerText(),/sem CMV/);
  assert.match(await page.locator('#businessKpis').innerText(),/sem CMV/);
  const before=await page.evaluate(k=>localStorage.getItem(k),key);
  assert.equal(await page.locator('#actionView').isVisible(),false);
  assert.equal(await page.locator('.actionForm:visible').count(),0);
  assert.equal(await page.locator('.actionDetails').count(),0);
  assert.equal(await page.locator('#homeEmployees').isVisible(),false);
  assert.equal(await page.locator('#historyRows').isVisible(),false);
  const actions=await page.locator('[data-open-action]').evaluateAll(buttons=>buttons.map(b=>b.dataset.openAction).filter(id=>id!=='saleAction'));
  await page.locator('#barracaActions > summary').click();
  for(const id of actions){
   await page.locator('[data-open-action='+id+']').click();
   assert.equal(await page.locator('#'+id).isVisible(),true);
   assert.equal(await page.locator('.actionForm:visible').count(),1);
   assert.equal(await page.locator('#barracaActions').evaluate(x=>x.open),false);
   assert.equal(await page.locator('#homeKpis').isVisible(),true);
   if(id==='employeeSection'){assert.equal(await page.locator('#homeEmployees').isVisible(),true);assert.match(await page.locator('#employeeMonth').innerText(),/12\/2026/);}
   if(id==='archiveAction'){assert.equal(await page.locator('#archiveImport').isVisible(),true);assert.equal(await page.locator('#historyRows').isVisible(),true);assert.match(await page.locator('#historyRows').innerText(),/11\/2026/);}
   await page.locator('#actionBack').click();
   assert.equal(await page.locator('#actionView').isVisible(),false);
   assert.equal(await page.locator('#barracaActions').evaluate(x=>x.open),true);
  }
  await page.locator('#barracaActions > summary').click();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before);
  if(process.env.BARRACA_SCREENSHOT_DIR)await page.screenshot({path:process.env.BARRACA_SCREENSHOT_DIR+'/'+(page===pc?'pc':'phone')+'-inicio.png',fullPage:true});
 }
 await pc.waitForFunction(()=>window.oauthPrompt==='none');
 await pc.evaluate(()=>window.approveRelay());
 await closeDay(pc,'2026-12-19','55.25',true);
 await count(pc,1);
 await pulse(phone);await count(phone,1);
 assert.equal(drive.size,2);
 assert.ok(accepted.some(days=>days.some(d=>d.day==='2026-12-19'&&d.sales===5525&&d.labor===3000&&d.expenses===1000)));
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
 // Only active cards on both device sizes; former staff remain manageable and payable.
 for(const page of [pc,phone]){
  assert.deepEqual(await page.locator('#homeEmployees .employeeCard strong').allTextContents(),['Pessoa Ativa']);
  assert.match(await page.locator('#homeKpis').innerText(),/70,00/);
  await page.locator('#barracaActions > summary').click();
  await page.locator('[data-open-action=employeeSection]').click();
  await page.locator('#employeeJump').click();
  await page.locator('#employees tr').filter({hasText:'Pessoa Inativa'}).getByRole('button',{name:'Reativar'}).waitFor();
  assert.match(await page.locator('#shifts').textContent(),/Pessoa Inativa/);
  assert.match(await page.locator('#payments').textContent(),/Pessoa Inativa/);
  assert.equal(await page.locator('#payEmployee option[value=inativo]').count(),1);
 }
 const before=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 await pc.locator('#employees tr').filter({hasText:'Pessoa Ativa'}).getByRole('button',{name:'Inativar'}).click();
 await pc.locator('#homeEmployees').getByText('Nenhum funcionário ativo.').waitFor();
 await pc.locator('#operationFeedback').getByText('Registro salvo e sincronizado com o Drive.').waitFor();
 await pulse(phone);
 await phone.locator('#homeEmployees').getByText('Nenhum funcionário ativo.').waitFor();
 await pc.locator('#employees tr').filter({hasText:'Pessoa Inativa'}).getByRole('button',{name:'Reativar'}).click();
 await pc.locator('#homeEmployees .employeeCard strong').getByText('Pessoa Inativa').waitFor();
 await pc.locator('#operationFeedback').getByText('Registro salvo e sincronizado com o Drive.').waitFor();
 await pulse(phone);
 await phone.locator('#homeEmployees .employeeCard strong').getByText('Pessoa Inativa').waitFor();
 const after=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 assert.deepEqual({...after,labor:{...after.labor,employees:before.labor.employees}},before);
 // Edit a profile directly in the employee card; preserve all prior shifts and payments.
 await pc.getByRole('button',{name:'Editar Pessoa Inativa',exact:true}).click();
 await pc.locator('#employeeEditorName').fill('Pessoa Renomeada');
 await pc.locator('#employeeEditorRate').fill('45.00');
 await pc.locator('#employeeEditorFrom').fill('2026-12-19');
 await pc.locator('#employeeEditorSave').click();
 await pc.locator('#employeePanelFeedback').getByText(/Funcionário atualizado.*sincronizado/).waitFor();
 await pc.locator('#employeeEditor').waitFor({state:'hidden'});
 await pulse(phone);await phone.locator('#homeEmployees .employeeCard strong').getByText('Pessoa Renomeada').waitFor();
 let edited=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 assert.equal(edited.labor.employees.find(x=>x.id==='inativo').name,'Pessoa Renomeada');
 assert.deepEqual(edited.labor.shifts,after.labor.shifts);assert.deepEqual(edited.labor.payments,after.labor.payments);
 assert.deepEqual(edited.labor.rates.slice(0,after.labor.rates.length),after.labor.rates);
 assert.equal(edited.labor.rates.at(-1).rate,4500);
 // New employee and starting rate are saved together, visible on both devices and in the closing.
 await phone.locator('#employeeNewHome').click();
 await phone.locator('#employeeEditorName').fill('Nova Pessoa');
 await phone.locator('#employeeEditorRate').fill('50.00');
 await phone.locator('#employeeEditorFrom').fill('2026-12-19');
 await phone.locator('#employeeEditorSave').click();
 await phone.locator('#employeePanelFeedback').getByText(/Funcionário cadastrado.*sincronizado/).waitFor();
 await pulse(pc);await pc.locator('#homeEmployees .employeeCard strong').getByText('Nova Pessoa').waitFor();
 const saved=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key)),added=saved.labor.employees.find(x=>x.name==='Nova Pessoa');
 assert.ok(added);assert.equal(saved.labor.rates.find(x=>x.employeeId===added.id).rate,5000);
 await pc.locator('#closingChatOpen').click();
 await pc.locator('#closingEmployees label').filter({hasText:'Nova Pessoa'}).waitFor();
 assert.equal(await pc.locator('#closingEmployees input[value="'+added.id+'"]').isDisabled(),false);
 await pc.locator('#closingChatClose').click();
 // Correct an actual (fictitious) existing closing from the expanded card, not a second sale.
 const original=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 const originalSale=original.sales.find(x=>x.date==='2026-12-19');
 const originalExpense=original.expenses.find(x=>x.date==='2026-12-19');
 const card=pc.locator('#recentSales details').filter({hasText:'19/12/2026'});
 await card.locator('summary').click();await card.getByRole('button',{name:'Editar dia 19/12/2026'}).click();
 assert.equal(await pc.locator('#dayEditorSales').inputValue(),'55.25');
 await pc.locator('#dayEditorSales').fill('80.00');
 await pc.locator('#dayEditorNote').fill('Correção fictícia');
 await pc.locator('#dayEditorPeople .dayPresence[data-employee-id="'+added.id+'"] .editPresence').check();
 await pc.locator('#dayEditorExpenses .editAmount').fill('13.00');
 await pc.locator('#dayEditorAddExpense').click();
 const extra=pc.locator('#dayEditorExpenses .dayExpense').last();
 await extra.locator('.editCategory').fill('Outros');
 await extra.locator('.editDescription').fill('Despesa adicional fictícia');
 await extra.locator('.editAmount').fill('2.00');
 await pc.locator('#dayEditorSave').click();
 await pc.locator('#dayEditor').waitFor({state:'hidden'});
 const lastId=[...drive.keys()].at(-1);
 await pulse(phone);await phone.waitForFunction(([k,id])=>JSON.parse(localStorage.getItem(k+'.cloudBase')||'{}').id===id,[key,lastId]);
 const corrected=JSON.parse(await phone.evaluate(k=>localStorage.getItem(k),key));
 assert.equal(corrected.sales.length,original.sales.length);
 assert.equal(corrected.sales.find(x=>x.date==='2026-12-19').id,originalSale.id);
 assert.equal(corrected.sales.find(x=>x.date==='2026-12-19').amount,8000);
 assert.equal(corrected.expenses.find(x=>x.id===originalExpense.id).amount,1300);
 assert.deepEqual(corrected.labor.payments,original.labor.payments);assert.deepEqual(corrected.archive,original.archive);
 assert.ok(corrected.labor.shifts.some(x=>x.employeeId===added.id&&x.date==='2026-12-19'));
 assert.ok(accepted.some(days=>days.some(d=>d.day==='2026-12-19'&&d.sales===8000&&d.labor===8000&&d.expenses===1500)));
 // Mobile can reopen and undo unlinked additions; cancelling an unsaved edit leaves data unchanged.
 const phoneCard=phone.locator('#recentSales details').filter({hasText:'19/12/2026'});
 await phoneCard.locator('summary').click();await phoneCard.getByRole('button',{name:'Editar dia 19/12/2026'}).click();
 assert.equal(await phone.locator('#dayEditorSales').inputValue(),'80.00');
 await phone.locator('#dayEditorSales').fill('999.00');await phone.locator('#dayEditorClose').click();
 assert.equal(await phone.evaluate(k=>JSON.parse(localStorage.getItem(k)).sales.find(x=>x.date==='2026-12-19').amount,key),8000);
 await phoneCard.getByRole('button',{name:'Editar dia 19/12/2026'}).click();
 await phone.locator('#dayEditorPeople .dayPresence[data-employee-id="'+added.id+'"] .editPresence').uncheck();
 await phone.locator('#dayEditorExpenses .dayExpense').last().getByRole('button',{name:'Remover despesa'}).click();
 await phone.locator('#dayEditorSave').click();await phone.locator('#dayEditor').waitFor({state:'hidden'});
 await pulse(pc);await pc.waitForFunction(([k,id])=>JSON.parse(localStorage.getItem(k+'.cloudBase')||'{}').id===id,[key,[...drive.keys()].at(-1)]);
 const correctedAgain=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 assert.equal(correctedAgain.expenses.filter(x=>x.date==='2026-12-19').length,1);
 assert.equal(correctedAgain.labor.shifts.some(x=>x.employeeId===added.id&&x.date==='2026-12-19'),false);
 assert.deepEqual(correctedAgain.labor.payments,original.labor.payments);
 // The new delete action is available for app closings on both devices, not the imported archive.
 for(const page of [pc,phone]){
  const legacy=page.locator('#recentSales details').filter({hasText:'05/11/2026'});
  assert.equal(await legacy.locator('button').count(),0);
 }
 const beforeDelete=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 const deleteCard=phone.locator('#recentSales details').filter({hasText:'19/12/2026'});
 await deleteCard.locator('summary').click();await deleteCard.getByRole('button',{name:'Excluir dia 19/12/2026'}).click();
 assert.equal(await phone.locator('#deleteDayExpenses').isChecked(),false);
 assert.equal(await phone.locator('#deleteDayShifts').isChecked(),false);
 await phone.locator('#deleteDayCancel').click();
 assert.deepEqual(JSON.parse(await phone.evaluate(k=>localStorage.getItem(k),key)),beforeDelete);
 await deleteCard.getByRole('button',{name:'Excluir dia 19/12/2026'}).click();
 await phone.locator('#deleteDayExpenses').check();await phone.locator('#deleteDayShifts').check();
 await phone.locator('#deleteDayConfirm').click();await phone.locator('#deleteDayEditor').waitFor({state:'hidden'});
 await pulse(pc);await pc.waitForFunction(([k,id])=>JSON.parse(localStorage.getItem(k+'.cloudBase')||'{}').id===id,[key,[...drive.keys()].at(-1)]);
 const deleted=JSON.parse(await pc.evaluate(k=>localStorage.getItem(k),key));
 assert.equal(deleted.sales.some(x=>x.date==='2026-12-19'),false);
 assert.equal(deleted.expenses.some(x=>x.date==='2026-12-19'),false);
 assert.equal(deleted.labor.shifts.some(x=>x.date==='2026-12-19'),false);
 assert.deepEqual(deleted.labor.payments,beforeDelete.labor.payments);
 assert.deepEqual(deleted.archive,beforeDelete.archive);
 assert.deepEqual(deleted.voidedDays,['2026-12-19']);
 await pc.waitForFunction(()=>document.querySelector('#recentSales').textContent.indexOf('19/12/2026')===-1);
 assert.ok(accepted.some(days=>days.some(d=>d.day==='2026-12-19'&&d.sales===0&&d.labor===0&&d.expenses===0)));
 // A new closing for the same date is possible and clears the cancellation marker.
 await closeDay(pc,'2026-12-19','35.00');
 await pulse(phone);await phone.waitForFunction(([k,id])=>JSON.parse(localStorage.getItem(k+'.cloudBase')||'{}').id===id,[key,[...drive.keys()].at(-1)]);
 const replacement=JSON.parse(await phone.evaluate(k=>localStorage.getItem(k),key));
 assert.equal(replacement.sales.filter(x=>x.date==='2026-12-19').length,1);
 assert.equal(replacement.sales.find(x=>x.date==='2026-12-19').amount,3500);
 assert.deepEqual(replacement.voidedDays,[]);
 const wake=await device(1440,null,true);
 assert.equal(await wake.evaluate(()=>driveConnectAttempts),0);
 assert.equal(await wake.locator('#operationStatus').isVisible(),true);
 assert.match(await wake.locator('#operationStatus').innerText(),/Sem internet/);
 assert.equal(await wake.locator('#syncHelpPanel').isVisible(),false);
 await wake.evaluate(()=>{window.mockOnline=true;window.dispatchEvent(new Event('online'));});
 await wake.waitForFunction(([k,id])=>JSON.parse(localStorage.getItem(k+'.cloudBase')||'{}').id===id,[key,[...drive.keys()].at(-1)]);
 await wake.locator('#operationStatus').waitFor({state:'hidden'});
 assert.equal(await wake.evaluate(()=>driveConnectAttempts),1);
 await wake.clock.fastForward(3700000);
 await wake.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await wake.waitForFunction(()=>driveConnectAttempts===2);
 await wake.waitForFunction(()=>document.querySelector('#googleHome').textContent.includes('Conectado'));
 await wake.evaluate(()=>{localStorage.setItem('barraca.pilot.real.v1.cloudReconnect','off');window.dispatchEvent(new Event('focus'));});
 assert.equal(await wake.evaluate(()=>driveConnectAttempts),2);
}finally{await browser.close();}
console.log('Barraca: PC e celular se atualizam em ambos os sentidos, sem Restaurar; canal recebe só os totais após o Drive confirmar.');
