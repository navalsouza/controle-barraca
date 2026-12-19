import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const publicFiles=fileURLToPath(new URL('../dist/',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json','.js':'text/javascript','.png':'image/png'};
const manifest=JSON.parse(readFileSync(resolve(publicFiles,'pilot/manifest.webmanifest'),'utf8'));
assert.equal(manifest.id,'/pilot/');
assert.equal(manifest.scope,'/pilot/');
assert.equal(manifest.start_url,'/pilot/');
assert.equal(manifest.display,'standalone');
for(const size of [180,192,512]){
 const png=readFileSync(resolve(publicFiles,'pilot/icons/barraca-'+size+'.png'));
 assert.equal(png.readUInt32BE(16),size);
 assert.equal(png.readUInt32BE(20),size);
}

let unavailable=false;
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(unavailable){res.destroy();return;}
 const file=resolve(publicFiles,'.'+(path==='/pilot/'?'/pilot/index.html':path));
 if(!file.startsWith(resolve(publicFiles)+sep)||!types[extname(file)]){res.writeHead(404).end();return;}
 try{
  const bytes=readFileSync(file);
  res.writeHead(200,{'content-type':types[extname(file)],'cache-control':'no-store'}).end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.SIA_CHROME_PATH||undefined});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 await context.route('https://**/*',route=>route.abort());
 const page=await context.newPage();
 page.setDefaultTimeout(9000);
 await page.goto(url+'/pilot/');
 await page.getByRole('heading',{name:'Controle da Barraca',exact:true}).waitFor();
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 const cdp=await context.newCDPSession(page);
 const m=await cdp.send('Page.getAppManifest');
 assert.equal(m.url,url+'/pilot/manifest.webmanifest');
 assert.equal(m.errors.length,0,JSON.stringify(m.errors));
 const errors=await cdp.send('Page.getInstallabilityErrors');
 assert.deepEqual(errors.installabilityErrors,[]);
 const button=page.getByRole('button',{name:'Instalar aplicativo'});
 await page.evaluate(()=>{
  window.mockInstalled=0;
  const consent=new Event('beforeinstallprompt',{cancelable:true});
  consent.prompt=async()=>{window.mockInstalled++};
  window.dispatchEvent(consent);
 });
 await button.click();
 assert.equal(await page.evaluate(()=>window.mockInstalled),1);
 assert.equal(await button.isVisible(),false);
 assert.deepEqual(await page.evaluate(async()=>{
  const keys=await caches.keys();
  const requests=await (await caches.open(keys[0])).keys();
  return [keys,requests.map(r=>new URL(r.url).pathname)];
 }),[['barraca-pwa-fallback-v1'],['/pilot/offline.html']]);
 const original=await page.evaluate(()=>JSON.stringify(localStorage));
 unavailable=true;
 await page.reload();
 await page.getByRole('heading',{name:'Sem conexão'}).waitFor();
 assert.equal(await page.locator('#closingFeedback').count(),0);
 assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),original);
 unavailable=false;
 await page.getByRole('link',{name:'Tentar novamente'}).click();
 await page.getByRole('heading',{name:'Controle da Barraca',exact:true}).waitFor();
 console.log('PWA: Chromium reconheceu a instalação, o botão pede consentimento e o aviso offline não usa dados da Barraca.');
}finally{
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}
