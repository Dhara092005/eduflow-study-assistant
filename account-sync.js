let accountRevision=0,accountUser='',accountDirty=false,accountConflict=false,accountFlight=null,accountGeneration=0,accountTimer,accountFiles=[];
window.accountStorageReady=false;
function accountStatus(message){$('account-status').textContent=message}
function accountMeta(){try{return JSON.parse(localStorage.getItem('eduflow-account'))||{}}catch{return {}}}
function cacheAccount(){try{localStorage.setItem('eduflow-v1',JSON.stringify(state));localStorage.setItem('eduflow-account',JSON.stringify({userId:accountUser,revision:accountRevision,dirty:accountDirty}));return true}catch{return false}}
function keepLocalBackup(){try{localStorage.setItem('eduflow-before-account-restore',JSON.stringify({state,account:accountMeta()}))}catch{}}
function scheduleAccountSave(){
 if(!window.accountStorageReady)return;accountDirty=true;accountGeneration++;cacheAccount();clearTimeout(accountTimer);
 if(accountConflict){accountStatus('Account changed on another device. Your local copy is kept. Use Reload account copy.');return}
 accountStatus('Saving to your account…');accountTimer=setTimeout(()=>flushAccountSave(),500);
}
async function accountRequest(options={}){
 const response=await fetch('/api/workspace',{...options,headers:{'Content-Type':'application/json'},cache:'no-store'});
 let data;try{data=await response.json()}catch{throw Error('Could not reach account storage. Your local copy is kept.')}
 if(!response.ok){if(response.status===409){accountConflict=true;$('account-reload').hidden=false}throw Object.assign(new Error(data.error||'Account sync failed. Your local copy is kept.'),{status:response.status})}
 return data;
}
async function flushAccountSave(){
 clearTimeout(accountTimer);if(!window.accountStorageReady||accountConflict)return false;
 if(accountFlight){const ok=await accountFlight;if(!ok)return false;return accountDirty?flushAccountSave():true}
 if(!accountDirty)return true;
 const generation=accountGeneration,snapshot=JSON.parse(JSON.stringify(state)),revision=accountRevision;
 accountFlight=(async()=>{try{
  const saved=await accountRequest({method:'PUT',body:JSON.stringify({state:snapshot,revision})});
  accountRevision=saved.revision;accountDirty=accountGeneration!==generation;cacheAccount();
  accountStatus(accountDirty?'Saving latest changes…':'Saved to your account · '+new Date(saved.updatedAt).toLocaleTimeString());
  if(accountDirty)accountTimer=setTimeout(()=>flushAccountSave(),100);return true;
 }catch(e){accountStatus(e.message+' Use Retry sync.');return false}finally{accountFlight=null}})();
 return accountFlight;
}
function applyAccountState(next){state=next;state.lessons??=[];active=state.docs[0]?.id;qaCache=null;resetLocalQuestion();renderLibrary();applySettings();selectDoc(active);navigate(location.hash.slice(1)||'dashboard')}
async function startAccount(){
 $('account-load-message').textContent='Loading your saved account…';$('account-load-retry').hidden=true;
 try{
  const remote=await accountRequest(),meta=accountMeta();accountUser=remote.userId;accountFiles=remote.files||[];
  if(remote.state){
   if(meta.userId===accountUser&&meta.dirty){accountRevision=meta.revision||0;accountDirty=true;if(accountRevision!==remote.revision){accountConflict=true;$('account-reload').hidden=false;accountStatus('Account changed on another device. Local changes are kept. Use Reload account copy.')}}
   else{keepLocalBackup();applyAccountState(remote.state);accountRevision=remote.revision;accountDirty=false}
  }else{
   if(meta.userId&&meta.userId!==accountUser)applyAccountState({docs:samples.map(d=>({...d})),notes:{},scores:[],events:[],mastered:[],lessons:[],samplePdfPackRevision:2});
   keepLocalBackup();accountRevision=0;accountDirty=true;
  }
  window.accountStorageReady=true;cacheAccount();
  $('account-bootstrap').hidden=true;$('study-app').hidden=false;
  if(accountConflict)return;
  if(accountDirty){accountGeneration++;await flushAccountSave()}else accountStatus('Saved account restored · '+state.docs.length+' documents');
  renderBackupFiles();
 }catch(e){if(e.status===401){$('account-load-message').textContent='Turn PDFs into understanding with textbook questions, notes, quizzes, flashcards, and a lesson plan. Sign in with ChatGPT to start your own private study space.';$('account-signin').textContent='Continue with ChatGPT';$('account-load-retry').hidden=true}else{$('account-load-message').textContent=e.message;$('account-load-retry').hidden=false}}
}
async function reloadAccountCopy(){
 if(accountFlight)await accountFlight;
 try{const remote=await accountRequest();if(!remote.state)throw Error('No account backup exists yet. Your browser copy is kept.');keepLocalBackup();accountUser=remote.userId;accountRevision=remote.revision;accountFiles=remote.files||[];accountDirty=false;accountConflict=false;$('account-reload').hidden=true;applyAccountState(remote.state);cacheAccount();renderBackupFiles();accountStatus('Restored saved account copy · '+state.docs.length+' documents. Previous local copy retained as a backup.')}
 catch(e){accountStatus(e.message)}
}
function renderBackupFiles(){
 const docs=state.docs.filter(d=>d.type==='PDF'&&!d.pdfUrl);
 $('account-file-list').innerHTML=docs.map(d=>{const file=accountFiles.find(f=>f.document_id===d.id);return '<div class="backup-file"><strong>'+esc(d.name)+'</strong><span>'+ (file?'Original PDF saved to account · '+Math.ceil(file.size_bytes/1024)+' KB':'Extracted text saved; original PDF needs attaching')+'</span>'+(file?'<a class="btn light" href="/api/files/'+encodeURIComponent(d.id)+'?download=1" target="_blank" rel="noopener">Download PDF</a>':'<button class="btn light" type="button" data-attach-pdf="'+esc(d.id)+'">Back up original PDF</button>')+'</div>'}).join('')||'<p class="hint">Future PDF uploads will automatically back up their original files.</p>';
 document.querySelectorAll('[data-attach-pdf]').forEach(b=>b.onclick=()=>{$('account-pdf-input').dataset.docId=b.dataset.attachPdf;$('account-pdf-input').click()});
}
async function backupOriginalPdf(file,id){
 if(!file)return;
 const document=state.docs.find(d=>d.id===id);if(!document)throw Error('Choose a saved document first.');
 if(file.name!==document.name)throw Error('Choose the matching original file: '+document.name);
 if(file.size>10485760)throw Error('Choose a PDF under 10 MB.');
 if(!await flushAccountSave())throw Error('Save your document text to the account first, then retry the original PDF backup.');
 accountStatus('Backing up original PDF: '+document.name+'…');
 const response=await fetch('/api/files/'+encodeURIComponent(id),{method:'PUT',headers:{'Content-Type':'application/pdf','X-PDF-Name':encodeURIComponent(file.name)},body:await file.arrayBuffer()});
 const result=await response.json();if(!response.ok)throw Error(result.error||'PDF backup failed. Please retry.');
 accountFiles=accountFiles.filter(f=>f.document_id!==id);accountFiles.push(result);renderBackupFiles();accountStatus('Original PDF saved to your account: '+document.name);
}
$('account-pdf-input').onchange=async e=>{try{await backupOriginalPdf(e.target.files[0],e.target.dataset.docId)}catch(error){accountStatus(error.message);toast(error.message)}finally{e.target.value=''}};
$('notes-editor').oninput=()=>{if(!doc())return;state.notes[active]=$('notes-editor').value;save();$('note-status').textContent='Notes saved. Account sync status is shown above.'};
window.addEventListener('online',()=>{if(window.accountStorageReady)flushAccountSave()});
window.addEventListener('beforeunload',event=>{if(accountDirty){event.preventDefault();event.returnValue=''}});
function originalPdfControls(item){
 const file=accountFiles.find(f=>f.document_id===item.id);
 $('original-pdf-actions').hidden=!file;
 if(file){$('original-pdf-open').href='/api/files/'+encodeURIComponent(item.id);$('original-pdf-download').href='/api/files/'+encodeURIComponent(item.id)+'?download=1'}
}
async function verifyAccountBackup(){
 const button=$('verify-account-backup');button.disabled=true;$('backup-verification').textContent='Checking saved account data and original PDF files…';
 try{
  if(!await flushAccountSave())throw Error('Account changes are still pending. Retry sync before checking the backup.');
  const remote=await accountRequest();if(!remote.state)throw Error('No account backup exists yet.');
  if(remote.revision!==accountRevision||remote.state.docs.length!==state.docs.length)throw Error('Account data changed. Reload the account copy before checking again.');
  for(const d of state.docs){const saved=remote.state.docs.find(r=>r.id===d.id);if(!saved||saved.text!==d.text||saved.name!==d.name||(remote.state.notes[d.id]||'')!==(state.notes[d.id]||''))throw Error('A document or its notes has not finished saving.')}
  for(const field of ['scores','events','mastered','lessons'])if(JSON.stringify(remote.state[field]||[])!==JSON.stringify(state[field]||[]))throw Error('Your latest progress or lesson plan has not finished saving.');
  for(const file of remote.files){
   const response=await fetch('/api/files/'+encodeURIComponent(file.document_id),{cache:'no-store'});if(!response.ok)throw Error('Could not restore an original PDF. Retry the check.');
   const bytes=await response.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
   if(bytes.byteLength!==file.size_bytes||hash!==file.sha256)throw Error('An original PDF backup failed its integrity check. Please attach it again.');
  }
  accountFiles=remote.files;renderBackupFiles();
  const notes=Object.values(remote.state.notes).filter(n=>n.trim()).length;
  $('backup-verification').textContent='Verified: '+remote.state.docs.length+' documents, '+notes+' saved notes, '+remote.state.scores.length+' quiz results, '+remote.state.events.length+' study activities, and '+remote.files.length+' original PDF files. Original files passed byte-for-byte integrity checks.';
  accountStatus('Account backup verified. Saved work can be restored after clearing browser data.');
  return true;
 }catch(error){$('backup-verification').textContent=error.message;return false}finally{button.disabled=false}
}
async function clearLocalCopies(){
 const button=$('clear-local-copies');button.disabled=true;
 try{
  if(!await verifyAccountBackup())throw Error('Local copies were not cleared because the account backup could not be verified.');
  const response=await fetch('/api/device-reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:accountRevision})});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Local copies could not be cleared.');
  window.accountStorageReady=false;accountDirty=false;accountConflict=false;clearTimeout(accountTimer);
  const keys=['eduflow-v1','eduflow-account','eduflow-before-account-restore'];
  for(const key of keys)localStorage.removeItem(key);
  if(keys.some(key=>localStorage.getItem(key)!==null))throw Error('The browser did not clear all local copies. Please retry.');
  state={docs:[],notes:{},scores:[],events:[],mastered:[],lessons:[]};accountFiles=[];qaCache=null;resetLocalQuestion();active=undefined;
  $('settings-dialog').close();$('study-app').replaceChildren();$('study-app').hidden=true;$('account-bootstrap').hidden=false;
  $('account-load-message').textContent='Local browser data cleared and verified. Your account backup is unchanged. Sign out to finish, then sign in again to restore your saved work.';
  $('account-load-retry').hidden=true;$('account-signin').hidden=true;$('account-finish-logout').hidden=false;
 }catch(error){$('backup-verification').textContent=error.message;button.disabled=false}
}
