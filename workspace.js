// Personal plans stay in this browser; community discussions use the Site database.
state.lessons=Array.isArray(state.lessons)?state.lessons:[];
let communityPosts=[],communityRequest=0;
function renderResources(){
 const query=$('resource-search').value.trim().toLowerCase(),filter=$('resource-filter').value;
 const docs=state.docs.filter(d=>(!query||d.name.toLowerCase().includes(query))&&(filter==='all'||(filter==='samples')===d.type.startsWith('Sample')));
 $('resource-list').innerHTML=docs.map(d=>'<article class="resource-card"><span class="stat-icon" data-icon="note"></span><p class="resource-type">'+esc(d.type)+'</p><h2>'+esc(d.name)+'</h2><p>'+d.text.split(/\s+/).length+' words · Ready for free study tools</p><div class="tool-actions"><button class="btn light" data-resource-read="'+esc(d.id)+'">Read document</button><button class="btn" data-resource-study="'+esc(d.id)+'">Study</button></div></article>').join('')||'<p class="empty">No matching resources. Upload a document or try a different search.</p>';
 document.querySelectorAll('[data-resource-read]').forEach(b=>b.onclick=()=>readDocument(b.dataset.resourceRead));
 document.querySelectorAll('[data-resource-study]').forEach(b=>b.onclick=()=>{selectDoc(b.dataset.resourceStudy);navigate('tutor')});icons();
}
function localDay(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function planDate(value){return new Date(value+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}
function renderPlanner(){
 const selected=$('lesson-document').value;
 $('lesson-document').innerHTML='<option value="">No document selected</option>'+state.docs.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join('');
 $('lesson-document').value=state.docs.some(d=>d.id===selected)?selected:'';
 if(!$('lesson-date').value)$('lesson-date').value=localDay();
 const filter=$('lesson-filter').value||'upcoming',plans=state.lessons.filter(p=>filter==='all'||(filter==='completed'?p.done:!p.done)).sort((a,b)=>a.date.localeCompare(b.date));
 $('lesson-summary').textContent=state.lessons.filter(p=>!p.done).length+' lessons planned · '+state.lessons.filter(p=>p.done).length+' completed';
 $('lesson-list').innerHTML=plans.map(p=>{const linked=state.docs.find(d=>d.id===p.docId);return '<article class="lesson-card '+(p.done?'lesson-complete':'')+'"><div class="lesson-meta">'+esc(planDate(p.date))+' · '+p.minutes+' min · '+(p.done?'Completed':p.date<localDay()?'Overdue':'Planned')+'</div><h3>'+esc(p.title)+'</h3>'+(p.goal?'<p>'+esc(p.goal)+'</p>':'')+'<p class="hint">'+(linked?esc(linked.name):'No linked document')+'</p><div class="tool-actions"><button class="btn" data-lesson-toggle="'+esc(p.id)+'">'+(p.done?'Mark as planned':'Mark complete')+'</button>'+(linked?'<button class="btn light" data-lesson-study="'+esc(p.id)+'">Study document</button>':'')+'<button class="btn light" data-lesson-edit="'+esc(p.id)+'">Edit</button><button class="btn light" data-lesson-remove="'+esc(p.id)+'">Remove</button></div></article>'}).join('')||'<div class="empty">'+(filter==='completed'?'Completed lessons will appear here.':'Plan your first lesson with a topic, date, and learning goal.')+'</div>';
 document.querySelectorAll('[data-lesson-toggle]').forEach(b=>b.onclick=()=>toggleLesson(b.dataset.lessonToggle));
 document.querySelectorAll('[data-lesson-study]').forEach(b=>b.onclick=()=>{const p=state.lessons.find(x=>x.id===b.dataset.lessonStudy);if(state.docs.some(d=>d.id===p?.docId)){selectDoc(p.docId);navigate('tutor')}});
 document.querySelectorAll('[data-lesson-edit]').forEach(b=>b.onclick=()=>editLesson(b.dataset.lessonEdit));
 document.querySelectorAll('[data-lesson-remove]').forEach(b=>b.onclick=()=>{if(confirm('Remove this lesson from your planner?'))removeLesson(b.dataset.lessonRemove)});
}
function clearLessonForm(){
 $('lesson-id').value='';$('lesson-title').value='';$('lesson-goal').value='';$('lesson-date').value=localDay();$('lesson-minutes').value='30';$('lesson-document').value='';$('lesson-submit').textContent='Add lesson';$('lesson-cancel').hidden=true;
}
function saveLesson(){
 const title=$('lesson-title').value.trim(),date=$('lesson-date').value,minutes=Number($('lesson-minutes').value),id=$('lesson-id').value;
 const validDate=/^\d{4}-\d{2}-\d{2}$/.test(date)&&!Number.isNaN(new Date(date+'T12:00:00').getTime())&&date===new Date(date+'T12:00:00').toLocaleDateString('sv-SE');
 if(!title||title.length>120||!validDate||!Number.isInteger(minutes)||minutes<5||minutes>240){$('lesson-status').textContent='Add a topic, valid date, and duration between 5 and 240 minutes.';return false}
 const previous=state.lessons,existing=previous.find(p=>p.id===id);
 if(id&&!existing){$('lesson-status').textContent='This lesson no longer exists.';return false}
 const chosen=$('lesson-document').value;
 const lesson={id:existing?.id||crypto.randomUUID(),title,date,minutes,goal:$('lesson-goal').value.trim().slice(0,1000),docId:state.docs.some(d=>d.id===chosen)?chosen:'',done:existing?.done||false};
 state.lessons=existing?previous.map(p=>p.id===id?lesson:p):[...previous,lesson];
 if(!save()){state.lessons=previous;$('lesson-status').textContent='Lesson could not be saved. Browser storage may be full.';return false}
 clearLessonForm();renderPlanner();$('lesson-status').textContent=existing?'Lesson updated.':'Lesson saved. Account sync status is shown above.';return true;
}
function editLesson(id){const p=state.lessons.find(x=>x.id===id);if(!p)return;$('lesson-id').value=id;$('lesson-title').value=p.title;$('lesson-date').value=p.date;$('lesson-minutes').value=p.minutes;$('lesson-goal').value=p.goal;$('lesson-document').value=p.docId;$('lesson-submit').textContent='Save lesson';$('lesson-cancel').hidden=false;$('lesson-status').textContent='Editing '+p.title;$('lesson-title').focus()}
function toggleLesson(id){const before=state.lessons;state.lessons=before.map(p=>p.id===id?{...p,done:!p.done}:p);if(!save())state.lessons=before;renderPlanner()}
function removeLesson(id){const before=state.lessons;state.lessons=before.filter(p=>p.id!==id);if(!save())state.lessons=before;if($('lesson-id').value===id)clearLessonForm();renderPlanner()}
$('lesson-form').onsubmit=e=>{e.preventDefault();saveLesson()};
$('resource-search').oninput=renderResources;$('resource-filter').onchange=renderResources;$('lesson-filter').onchange=renderPlanner;
async function communityApi(path='',options={}){
 const response=await fetch('/api/community'+path,{...options,headers:{'Content-Type':'application/json',...options.headers}});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to load Community.');return data;
}
async function loadCommunity(){
 const token=++communityRequest;$('community-status').textContent='Loading discussions…';
 try{const data=await communityApi();if(token!==communityRequest)return;communityPosts=data.posts;renderCommunity();$('community-status').textContent='Discussions are visible only to people with access to this site.'}
 catch(e){if(token!==communityRequest)return;$('community-status').textContent=e.message;$('community-list').innerHTML='<p class="empty">Could not load discussions. Use Refresh to try again.</p>'}
}
function renderCommunity(){
 const filter=$('community-filter').value;
 const posts=communityPosts.filter(p=>filter==='all'||p.topic===filter);
 $('community-list').innerHTML=posts.map(p=>'<article class="discussion-card"><div class="lesson-meta">'+esc(p.topic)+' · '+esc(p.author_name)+' · '+esc(new Date(p.created_at).toLocaleDateString())+'</div><h3>'+esc(p.title)+'</h3><p class="discussion-body">'+esc(p.body)+'</p><div class="tool-actions"><button class="btn light" data-discussion-open="'+esc(p.id)+'">View discussion · '+p.reply_count+' replies</button>'+(p.own?'<button class="btn light" data-discussion-remove="'+esc(p.id)+'">Remove my discussion</button>':'')+'</div></article>').join('')||'<div class="empty">No discussions here yet. Ask a study question or share a helpful technique.</div>';
 document.querySelectorAll('[data-discussion-open]').forEach(b=>b.onclick=()=>openDiscussion(b.dataset.discussionOpen));
 document.querySelectorAll('[data-discussion-remove]').forEach(b=>b.onclick=async()=>{if(!confirm('Remove your discussion and its replies?'))return;try{await communityApi('',{method:'DELETE',body:JSON.stringify({id:b.dataset.discussionRemove})});loadCommunity()}catch(e){$('community-status').textContent=e.message}});
}
async function submitDiscussion(){
 const button=$('community-submit');button.disabled=true;
 try{await communityApi('',{method:'POST',body:JSON.stringify({title:$('community-title').value,body:$('community-body').value,topic:$('community-topic').value})});$('community-title').value='';$('community-body').value='';await loadCommunity()}
 catch(e){$('community-status').textContent=e.message}finally{button.disabled=false}
}
async function openDiscussion(id){
 const p=communityPosts.find(x=>x.id===id);if(!p)return;
 $('discussion-title').textContent=p.title;$('discussion-body').textContent=p.body;$('reply-post-id').value=id;$('reply-body').value='';$('reply-status').textContent='';$('discussion-replies').textContent='Loading replies…';$('discussion-dialog').showModal();
 await loadReplies(id);
}
async function loadReplies(id){try{const data=await communityApi('/replies?post_id='+encodeURIComponent(id));if($('reply-post-id').value!==id)return;$('discussion-replies').innerHTML=data.replies.map(r=>'<div class="community-reply"><strong>'+esc(r.author_name)+'</strong><p>'+esc(r.body)+'</p></div>').join('')||'<p class="hint">No replies yet.</p>'}catch(e){$('reply-status').textContent=e.message}}
$('community-form').onsubmit=e=>{e.preventDefault();submitDiscussion()};$('community-filter').onchange=renderCommunity;
$('reply-form').onsubmit=async e=>{e.preventDefault();const button=$('reply-submit'),id=$('reply-post-id').value;button.disabled=true;try{await communityApi('/replies',{method:'POST',body:JSON.stringify({post_id:id,body:$('reply-body').value})});$('reply-body').value='';$('reply-status').textContent='Reply saved.';await loadReplies(id);loadCommunity()}catch(error){$('reply-status').textContent=error.message}finally{button.disabled=false}};
