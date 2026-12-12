function validDocumentId(id){return typeof id==='string'&&/^[a-zA-Z0-9._-]{1,100}$/.test(id)}
function accountJson(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
async function loadAccount(env,user){
 const snapshot=await env.DB.batch([
  env.DB.prepare('SELECT revision, metadata_json, updated_at FROM account_workspaces WHERE user_id = ?').bind(user),
  env.DB.prepare('SELECT document_id, document_json FROM account_documents WHERE user_id = ? ORDER BY document_id').bind(user),
  env.DB.prepare('SELECT document_id, filename, size_bytes, sha256 FROM account_files WHERE user_id = ?').bind(user)
 ]);
 const row=snapshot[0].results[0],docs=snapshot[1],files=snapshot[2];
 if(!row||row.revision===0)return {userId:user,revision:0,state:null,files:[]};
 const state=JSON.parse(row.metadata_json);const notes={};
 state.docs=docs.results.map(r=>{const {note,...document}=JSON.parse(r.document_json);if(typeof note==='string')notes[document.id]=note;return document}).sort((a,b)=>(a.order||0)-(b.order||0));
 state.notes=notes;
 return {userId:user,revision:row.revision,state,files:files.results,updatedAt:row.updated_at};
}
function validateWorkspace(state){
 if(!state||!Array.isArray(state.docs)||state.docs.length>80||!state.notes||typeof state.notes!=='object'||Array.isArray(state.notes))return false;
 const ids=new Set();
 for(const d of state.docs){if(!validDocumentId(d.id)||ids.has(d.id)||typeof d.name!=='string'||d.name.length>120||typeof d.text!=='string'||d.text.length>180000||typeof d.type!=='string'||d.type.length>40)return false;ids.add(d.id);if(state.notes[d.id]!==undefined&&(typeof state.notes[d.id]!=='string'||state.notes[d.id].length>180000))return false}
 for(const d of state.docs){if(d.pdfUrl&&!/^\/samples\/[a-zA-Z0-9._-]+\.pdf$/.test(d.pdfUrl))return false;if(d.pages&&(!Array.isArray(d.pages)||!d.pages.every(p=>typeof p==='string'&&/^\/samples\/[a-zA-Z0-9._-]+\.png$/.test(p))))return false}
 if(!['scores','events','mastered'].every(k=>Array.isArray(state[k])))return false;
 if(state.events.length>10000||state.scores.length>1000||state.mastered.length>2000||new TextEncoder().encode(JSON.stringify({...state,docs:[],notes:{}})).length>1500000)return false;
 const date=v=>typeof v==='string'&&!Number.isNaN(Date.parse(v));
 if(!state.events.every(e=>e&&typeof e.kind==='string'&&e.kind.length<=40&&date(e.date)))return false;
 if(!state.scores.every(s=>s&&typeof s.name==='string'&&s.name.length<=120&&date(s.date)&&Number.isFinite(s.score)&&s.score>=0&&s.score<=100&&Number.isInteger(s.correct)&&Number.isInteger(s.total)&&s.total>0&&s.correct>=0&&s.correct<=s.total))return false;
 if(!state.mastered.every(v=>typeof v==='string'&&v.length<=2000))return false;
 if(state.lessons&&(!Array.isArray(state.lessons)||state.lessons.length>1000||!state.lessons.every(p=>p&&validDocumentId(p.id)&&typeof p.title==='string'&&p.title.length<=120&&typeof p.goal==='string'&&p.goal.length<=1000&&date(p.date)&&Number.isInteger(p.minutes)&&p.minutes>=5&&p.minutes<=240&&typeof p.done==='boolean')))return false;
 return true;
}
async function accountResponse(request,env){
 const user=request.headers.get('oai-authenticated-user-id'),url=new URL(request.url);
 if(!user)return accountJson({error:'Please sign in again to access your saved account data.'},401);
 if(!env.DB)return accountJson({error:'Account storage is unavailable. Your browser copy has been kept.'},503);
 const fileRoute=url.pathname.startsWith('/api/files/');
 if(request.method!=='GET'&&request.method!=='HEAD'){
  if(request.headers.get('Origin')!==url.origin)return accountJson({error:'Please save from this site.'},403);
 }
 try{
  if(url.pathname==='/api/device-reset'){
   if(request.method!=='POST')return accountJson({error:'Method not allowed.'},405);
   if(!request.headers.get('Content-Type')?.startsWith('application/json'))return accountJson({error:'Expected JSON.'},415);
   const data=await request.json();
   const saved=await env.DB.prepare('SELECT revision FROM account_workspaces WHERE user_id = ?').bind(user).first();
   if(!saved||!Number.isSafeInteger(data?.revision)||saved.revision!==data.revision||saved.revision<1)return accountJson({error:'Verify the latest account backup before clearing this device.'},409);
   return new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json','Cache-Control':'no-store','Clear-Site-Data':'"storage", "cache"'}});
  }
  if(fileRoute){
   const id=decodeURIComponent(url.pathname.slice('/api/files/'.length));
   if(!validDocumentId(id))return accountJson({error:'Invalid document.'},400);
   if(!env.BUCKET)return accountJson({error:'PDF file storage is unavailable.'},503);
   const owned=await env.DB.prepare('SELECT document_id FROM account_documents WHERE user_id = ? AND document_id = ?').bind(user,id).first();
   if(!owned)return accountJson({error:'Document not found in your account.'},404);
   if(request.method==='PUT'){
    if(!request.headers.get('Content-Type')?.startsWith('application/pdf'))return accountJson({error:'Choose an original PDF file.'},415);
    if(Number(request.headers.get('Content-Length'))>10485760)return accountJson({error:'PDF files must be under 10 MB.'},413);
    const bytes=await request.arrayBuffer();if(bytes.byteLength>10485760)return accountJson({error:'PDF files must be under 10 MB.'},413);
    if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')return accountJson({error:'This file is not a PDF.'},400);
    let filename=request.headers.get('X-PDF-Name')||'document.pdf';try{filename=decodeURIComponent(filename)}catch{}filename=filename.replace(/[\x00-\x1f\x7f"\\/]/g,'_').slice(0,120);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
    const key='users/'+encodeURIComponent(user)+'/pdf/'+id+'/'+hash;
    await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:'application/pdf'}});
    await env.DB.prepare('INSERT INTO account_files (user_id,document_id,object_key,filename,size_bytes,sha256) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id,document_id) DO UPDATE SET object_key=excluded.object_key,filename=excluded.filename,size_bytes=excluded.size_bytes,sha256=excluded.sha256').bind(user,id,key,filename,bytes.byteLength,hash).run();
    return accountJson({document_id:id,filename,size_bytes:bytes.byteLength,sha256:hash},201);
   }
   if(!['GET','HEAD'].includes(request.method))return accountJson({error:'Method not allowed.'},405);
   const file=await env.DB.prepare('SELECT object_key, filename, size_bytes, sha256 FROM account_files WHERE user_id = ? AND document_id = ?').bind(user,id).first();
   if(!file)return accountJson({error:'The original PDF has not been backed up. Its extracted text is saved.'},404);
   const object=await env.BUCKET.get(file.object_key);if(!object)return accountJson({error:'PDF file unavailable. Please try again.'},404);
   return new Response(request.method==='HEAD'?null:object.body,{headers:{'Content-Type':'application/pdf','Content-Length':String(file.size_bytes),'Content-Disposition':(url.searchParams.get('download')==='1'?'attachment':'inline')+'; filename="'+file.filename.replace(/[^\x20-\x7e]/g,'_')+'"',ETag:'"'+file.sha256+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(request.method==='GET')return accountJson(await loadAccount(env,user));
  if(request.method!=='PUT')return accountJson({error:'Method not allowed.'},405);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return accountJson({error:'Expected JSON.'},415);
  if(Number(request.headers.get('Content-Length'))>8000000)return accountJson({error:'Account data is too large for one save.'},413);
  const raw=await request.text();if(new TextEncoder().encode(raw).length>8000000)return accountJson({error:'Account data is too large for one save.'},413);
  const {state,revision}=JSON.parse(raw);
  if(!validateWorkspace(state)||!Number.isSafeInteger(revision)||revision<0)return accountJson({error:'The study data could not be saved because its format is invalid.'},400);
  const token=crypto.randomUUID(),now=new Date().toISOString();
  const currentFiles=await env.DB.prepare('SELECT document_id, object_key FROM account_files WHERE user_id = ?').bind(user).all();
  const {docs,notes,...metadata}=state;
  const guard='SELECT 1 FROM account_workspaces WHERE user_id = ? AND write_token = ?';
  const statements=[env.DB.prepare('INSERT INTO account_workspaces (user_id,updated_at) VALUES (?,?) ON CONFLICT(user_id) DO NOTHING').bind(user,now),env.DB.prepare('UPDATE account_workspaces SET revision = revision + 1, metadata_json = ?, write_token = ?, updated_at = ? WHERE user_id = ? AND revision = ?').bind(JSON.stringify(metadata),token,now,user,revision)];
  docs.forEach((doc,order)=>statements.push(env.DB.prepare('INSERT INTO account_documents (user_id,document_id,document_json) SELECT ?,?,? WHERE EXISTS ('+guard+') ON CONFLICT(user_id,document_id) DO UPDATE SET document_json=excluded.document_json').bind(user,doc.id,JSON.stringify({...doc,order,note:notes[doc.id]??''}),user,token)));
  const placeholders=docs.map(()=>'?').join(','),ids=docs.map(d=>d.id),exclusion=ids.length?' AND document_id NOT IN ('+placeholders+')':'';
  statements.push(env.DB.prepare('DELETE FROM account_documents WHERE user_id = ?'+exclusion+' AND EXISTS ('+guard+')').bind(user,...ids,user,token));
  statements.push(env.DB.prepare('DELETE FROM account_files WHERE user_id = ?'+exclusion+' AND EXISTS ('+guard+')').bind(user,...ids,user,token));
  const results=await env.DB.batch(statements);
  if(!results[1].meta?.changes)return accountJson({error:'Your account was updated in another tab or device. Reload the account copy before saving again.',conflict:true},409);
  if(env.BUCKET)for(const file of currentFiles.results)if(!ids.includes(file.document_id)){try{await env.BUCKET.delete(file.object_key)}catch{}}
  return accountJson({revision:revision+1,updatedAt:now});
 }catch{return accountJson({error:'Account save or load failed. Your browser copy has been kept; please retry.'},500)}
}
