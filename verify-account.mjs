import assert from 'node:assert/strict';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
import worker from './dist/server/index.js';
const database=new DatabaseSync(':memory:');
for(const name of (await readdir('drizzle')).filter(n=>n.endsWith('.sql')).sort())database.exec(await readFile('drizzle/'+name,'utf8'));
const statement=(query,args=[])=>({
 bind(...values){return statement(query,values)},
 async all(){return {results:database.prepare(query).all(...args)}},
 async first(){return database.prepare(query).get(...args)||null},
 async run(){return /^SELECT/i.test(query)?this.all():{meta:{changes:Number(database.prepare(query).run(...args).changes)}}}
});
const DB={prepare:statement,async batch(items){database.exec('BEGIN');try{const results=[];for(const item of items)results.push(await item.run());database.exec('COMMIT');return results}catch(error){database.exec('ROLLBACK');throw error}}};
const objects=new Map();const BUCKET={async put(key,bytes){objects.set(key,bytes.slice(0))},async get(key){return objects.has(key)?{body:objects.get(key)}:null},async delete(key){objects.delete(key)}};
const origin='https://eduflow.test';
function request(path,method='GET',body,user='alice',extra={}){return new Request(origin+path,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),Origin:origin,'Content-Type':'application/json',...extra},...(body!==undefined?{body:typeof body==='string'||body instanceof ArrayBuffer||ArrayBuffer.isView(body)?body:JSON.stringify(body)}:{})})}
const env={DB,BUCKET};
assert.equal((await worker.fetch(request('/api/workspace','GET',undefined,''),env)).status,401);
const legacy={docs:[{id:'my-pdf',name:'cell-biology.pdf',type:'PDF',text:'My uploaded cell biology document. Cells have membranes and contain genetic information.'}],notes:{'my-pdf':'Saved study notes that must survive clearing browser data.'},scores:[{name:'cell-biology.pdf',score:100,correct:5,total:5,date:'2026-12-10T12:00:00Z'}],events:[{kind:'quiz',date:'2026-12-10T12:00:00Z'}],mastered:['my-pdf:Cells have ________.'],lessons:[],samplePdfPackRevision:2};
const samples=JSON.parse(await readFile('output/pdf/samples.json','utf8'));
let html=await readFile('index.html','utf8');for(const [token,file] of [['/*__LOCAL_QA__*/','local-qa.js'],['/*__WORKSPACE__*/','workspace.js'],['/*__ACCOUNT__*/','account-sync.js']])html=html.replace(token,await readFile(file,'utf8'));html=html.replace('__SAMPLE_PDFS__',JSON.stringify(samples));
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
function browser(storage=new Map(),user='alice'){
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{textContent:'',value:'',innerHTML:'',hidden:false,style:{},dataset:{},disabled:false,classList:{remove(){},toggle(){},add(){}},focus(){},querySelectorAll(){return[]},appendChild(){},replaceChildren(){},showModal(){this.open=true},close(){this.open=false},setAttribute(){}});return elements.get(id)};
 const sandbox={document:{getElementById:el,querySelectorAll(){return[]},createElement(){return el(Math.random())},addEventListener(){}},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window:{__EDUFLOW_TEST__:true,addEventListener(){},scrollTo(){}},location:{hash:''},history:{replaceState(){}},fetch:async(path,options={})=>worker.fetch(request(path,options.method||'GET',options.body,user,options.headers),env),confirm:()=>true,crypto:globalThis.crypto,setTimeout,clearTimeout,console,URL,Blob};
 vm.createContext(sandbox);vm.runInContext(script,sandbox);return {sandbox,el,storage,run:code=>vm.runInContext(code,sandbox)};
}
const guest=browser(new Map(),'');guest.el('study-app').hidden=true;await guest.run('startAccount()');
assert.match(guest.el('account-load-message').textContent,/Sign in with ChatGPT/);assert.equal(guest.el('study-app').hidden,true);assert.equal(guest.el('account-signin').textContent,'Continue with ChatGPT');
const oldStorage=new Map([['eduflow-v1',JSON.stringify(legacy)]]),first=browser(oldStorage);
await first.run('startAccount()');assert.match(first.el('account-status').textContent,/Saved to your account/);
assert.equal(database.prepare('SELECT count(*) AS n FROM account_documents').get().n,1);
const fresh=browser();await fresh.run('startAccount()');
assert.equal(fresh.run('state.docs[0].id'),'my-pdf');assert.equal(fresh.run('state.notes["my-pdf"]'),legacy.notes['my-pdf']);assert.equal(fresh.run('state.scores[0].score'),100);assert.equal(fresh.run('state.events.length'),1);assert.equal(fresh.run('state.mastered.length'),1);
const other=browser(new Map(),'bob');await other.run('startAccount()');assert.equal(other.run('state.docs.some(d=>d.id==="my-pdf")'),false);
assert.equal((await worker.fetch(request('/api/files/my-pdf','GET',undefined,'bob'),env)).status,404);
const bytes=await readFile('output/pdf/cell-biology.pdf');
let response=await worker.fetch(request('/api/files/my-pdf','PUT',bytes,'alice',{'Content-Type':'application/pdf','X-PDF-Name':'cell-biology.pdf'}),env);assert.equal(response.status,201);const file=await response.json();assert.equal(file.size_bytes,bytes.length);assert.equal(file.sha256.length,64);
response=await worker.fetch(request('/api/files/my-pdf'),env);assert.equal(response.status,200);assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
assert.equal((await worker.fetch(request('/api/files/my-pdf','GET',undefined,'bob'),env)).status,404);
fresh.run('state.notes["my-pdf"]="New account note";save()');await fresh.run('flushAccountSave()');assert.equal(fresh.run('accountDirty'),false);
first.run('state.notes["my-pdf"]="Stale older note";save()');assert.equal(await first.run('flushAccountSave()'),false);assert.equal(first.run('accountConflict'),true);
const recovered=browser();await recovered.run('startAccount()');assert.equal(recovered.run('state.notes["my-pdf"]'),'New account note');assert.equal(recovered.run('accountFiles[0].sha256'),file.sha256);await recovered.run('verifyAccountBackup()');assert.match(recovered.el('backup-verification').textContent,/passed byte-for-byte integrity checks/);
await first.run('reloadAccountCopy()');assert.equal(first.run('state.notes["my-pdf"]'),'New account note');assert.ok(first.storage.has('eduflow-before-account-restore'));
const foreign=request('/api/workspace','PUT',{revision:2,state:legacy},'alice',{Origin:'https://other.test'});assert.equal((await worker.fetch(foreign,env)).status,403);
// Actual clear action removes all study caches; server data must survive unchanged.
await recovered.run('clearLocalCopies()');
assert.equal(recovered.storage.has('eduflow-v1'),false);assert.equal(recovered.storage.has('eduflow-account'),false);assert.equal(recovered.storage.has('eduflow-before-account-restore'),false);
assert.match(recovered.el('account-load-message').textContent,/cleared and verified/);
const resetReply=await worker.fetch(request('/api/device-reset','POST',{revision:2}),env);assert.equal(resetReply.status,200);assert.equal(resetReply.headers.get('Clear-Site-Data'),'"storage", "cache"');
const resetFresh=browser();await resetFresh.run('startAccount()');assert.equal(resetFresh.run('state.notes["my-pdf"]'),'New account note');assert.equal(resetFresh.run('state.scores[0].score'),100);assert.equal(resetFresh.run('accountFiles.length'),1);
await recovered.run('startAccount()');
// Removing one attempt must preserve the original attempt and all other saved fields.
const unchanged=recovered.run('JSON.stringify({docs:state.docs,notes:state.notes,events:state.events,mastered:state.mastered,lessons:state.lessons})');
recovered.run('state.scores.push({name:"Water-cycle-autosave-check.pdf",score:100,correct:5,total:5,date:"2026-12-11T12:00:00Z"});save()');await recovered.run('flushAccountSave()');
assert.equal(recovered.run('removeQuizAttempt(1)'),true);await recovered.run('flushAccountSave()');
assert.equal(recovered.run('state.scores.length'),1);assert.equal(recovered.run('state.scores[0].name'),'cell-biology.pdf');
assert.equal(recovered.run('JSON.stringify({docs:state.docs,notes:state.notes,events:state.events,mastered:state.mastered,lessons:state.lessons})'),unchanged);
const afterRemoval=browser();await afterRemoval.run('startAccount()');assert.equal(afterRemoval.run('state.scores.length'),1);assert.equal(afterRemoval.run('state.scores[0].name'),'cell-biology.pdf');
// Failure must retain pending work locally, never report it as an account save.
recovered.sandbox.fetch=async()=>{throw Error('Network unavailable')};recovered.run('state.notes["my-pdf"]="Pending offline edit";save()');assert.equal(await recovered.run('flushAccountSave()'),false);assert.equal(recovered.run('accountDirty'),true);assert.ok(recovered.storage.get('eduflow-v1').includes('Pending offline edit'));
console.log('Verified legacy migration, account restore with EMPTY browser storage, notes/scores/mastery/events preservation, cross-account isolation, original PDF byte-for-byte recovery, conflict protection, local backup retention, same-origin writes, and offline error status.');
database.close();
