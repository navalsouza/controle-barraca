// Carregue migration/drive.js antes. Sem conexão externa.
(async()=>{let token='mock-token',account='account-A',actualAccount='account-A',next=0,calls=[],files=[],payloads=new Map();
const response=(data,status=200)=>({ok:status===200,status,json:async()=>JSON.parse(JSON.stringify(data))});
const query=raw=>{const out={};for(const part of raw.split('?')[1]?.split('&')||[]){const [k,v]=part.split('=');out[decodeURIComponent(k)]=decodeURIComponent(v||'')}return out};
const fetcher=async(url,opt)=>{
 calls.push({url,opt});if(opt.headers.Authorization!=='Bearer '+token)throw Error('Token ausente');
 if(url.includes('/about?'))return response({user:{permissionId:actualAccount,emailAddress:'example@example.invalid'}});
 if(url.includes('/upload/')){const m=JSON.parse(opt.body.parts[1]),p=JSON.parse(opt.body.parts[3]),f={...m,id:'mock'+(++next)};files.push(f);payloads.set(f.id,p);return response(f)}
 if(url.includes('/files?'))return response({files});
 const id=url.split('/files/')[1]?.split('?')[0];const f=files.find(x=>x.id===id);if(!f)return response({},404);
 return response(url.includes('alt=media')?payloads.get(id):f);
};
const D=BarracaDrive.create({getToken:()=>token,getAccount:()=>account,fetcher,random:()=> 'nonce'+(next+1),makeBody:(parts,type)=>({parts,type,size:parts.join('').length})});
const p={marker:BarracaDrive.marker,parent:'root',hash:'a'.repeat(64),state:{schema:1}};
const a=await D.identify(),f=await D.create(p),ls=await D.list(BarracaDrive.marker),read=await D.read(f.id);
let blocks=0;actualAccount='account-B';try{await D.create(p)}catch{blocks++}actualAccount='account-A';try{await D.list('pf-real-snapshot-v1')}catch{blocks++}payloads.get(f.id).nonce='tampered';try{await D.read(f.id)}catch{blocks++}
return {account:a.id===account,created:f.id==='mock1',listed:ls.length===1,read:read.state.schema===1,blocks:blocks===3,noOverwrite:calls.filter(c=>c.opt.method==='POST').length===1&&calls.every(c=>!['PATCH','DELETE','PUT'].includes(c.opt.method)),privateRoot:!Object.hasOwn(JSON.parse(calls.find(c=>c.opt.method==='POST').opt.body.parts[1]),'parents')};})().then(r=>{console.log(r);if(!Object.values(r).every(Boolean))throw Error('Testes falharam')});