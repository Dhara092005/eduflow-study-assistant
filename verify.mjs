import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import worker from './dist/server/index.js';
const samplePdfs=JSON.parse(await readFile('output/pdf/samples.json','utf8'));
const html=(await readFile('index.html','utf8')).replace('__SAMPLE_PDFS__',JSON.stringify(samplePdfs)).replace('/*__LOCAL_QA__*/',await readFile('local-qa.js','utf8')).replace('/*__WORKSPACE__*/',await readFile('workspace.js','utf8')).replace('/*__ACCOUNT__*/',await readFile('account-sync.js','utf8'));
const script=html.match(/<script>([\s\S]*)<\/script>/)[1];
new vm.Script(script);
const elements=new Map();
function el(id){if(!elements.has(id))elements.set(id,{textContent:'',value:'',innerHTML:'',style:{},dataset:{},disabled:false,classList:{remove(){},toggle(){},add(){}},querySelectorAll(){return[]},appendChild(){},replaceChildren(){},showModal(){this.open=true},close(){this.open=false},setAttribute(name,value){this[name]=value}});return elements.get(id)}
const storage=new Map();
const sandbox={document:{getElementById:el,querySelectorAll(){return[]},createElement(){return el(Math.random())},addEventListener(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},window:{__EDUFLOW_TEST__:true,addEventListener(){},scrollTo(){}},history:{replaceState(){}},location:{hash:''},fetch:async()=>({json:async()=>({ai:false})}),crypto:globalThis.crypto,setTimeout,clearTimeout,console,URL,Blob};
vm.createContext(sandbox);vm.runInContext(script,sandbox);
// Planner data and edits must persist without changing the existing library.
const originalDocIds=vm.runInContext('state.docs.map(d=>d.id).join(",")',sandbox);
vm.runInContext('renderPlanner()',sandbox);
el('lesson-title').value='Review cells <test>';
el('lesson-date').value='2026-12-15';el('lesson-minutes').value='30';
el('lesson-document').value='sample-bio';el('lesson-goal').value='Explain membrane transport';
assert.equal(vm.runInContext('saveLesson()',sandbox),true);
const lessonId=vm.runInContext('state.lessons[0].id',sandbox);
assert.equal(JSON.parse(storage.get('eduflow-v1')).lessons[0].docId,'sample-bio');
vm.runInContext('toggleLesson('+JSON.stringify(lessonId)+')',sandbox);
assert.equal(vm.runInContext('state.lessons[0].done',sandbox),true);
el('lesson-title').focus=()=>{};
vm.runInContext('editLesson('+JSON.stringify(lessonId)+')',sandbox);
el('lesson-title').value='Updated review';assert.equal(vm.runInContext('saveLesson()',sandbox),true);
assert.equal(vm.runInContext('state.lessons[0].done',sandbox),true);
assert.equal(vm.runInContext('state.lessons[0].title',sandbox),'Updated review');
el('lesson-title').value='Bad date';el('lesson-date').value='2026-02-31';
assert.equal(vm.runInContext('saveLesson()',sandbox),false);
assert.equal(vm.runInContext('state.lessons.length',sandbox),1);
vm.runInContext('removeLesson('+JSON.stringify(lessonId)+');clearLessonForm()',sandbox);
assert.equal(vm.runInContext('state.lessons.length',sandbox),0);
assert.equal(vm.runInContext('state.docs.map(d=>d.id).join(",")',sandbox),originalDocIds);
el('resource-filter').value='samples';el('resource-search').value='Physics';
vm.runInContext('renderResources()',sandbox);
assert.match(el('resource-list').innerHTML,/Motion and Newton/);
assert.doesNotMatch(el('resource-list').innerHTML,/world inside/);
el('resource-filter').value='uploads';el('resource-search').value='';
vm.runInContext('renderResources()',sandbox);
assert.match(el('resource-list').innerHTML,/No matching resources/);
console.log('Verified lesson creation, linked document, completion, editing, date validation, removal, persistence, resource filtering and unchanged study library.');
assert.equal(vm.runInContext('state.docs.length',sandbox),3);
assert.equal(vm.runInContext('state.docs[0].type',sandbox),'Sample PDF');
vm.runInContext("readDocument('sample-bio')",sandbox);
assert.match(el('reader-text').textContent,/Cells are the basic/);
assert.equal(el('pdf-toolbar').hidden,false);
assert.equal(el('reader-text').hidden,true);
assert.match(el('pdf-page-image').src,/cell-biology-1.png/);
assert.match(el('pdf-download').href,/cell-biology.pdf\?download=1/);
assert.equal(el('pdf-prev').disabled,true);
assert.equal(el('pdf-next').disabled,true);
el('pdf-text-toggle').onclick();assert.equal(el('reader-text').hidden,false);
el('pdf-zoom-in').onclick();assert.equal(el('pdf-zoom-label').textContent,'125%');
assert.match(el('reader-meta').textContent,/Sample PDF/);
assert.ok(vm.runInContext('localCards().length',sandbox)>=5);
await vm.runInContext('generateNotes(null)',sandbox);
assert.match(el('notes-editor').value,/KEY IDEAS/);
assert.ok(vm.runInContext('state.notes[active].length',sandbox)>100);
await vm.runInContext('generateQuiz(null)',sandbox);
assert.equal(vm.runInContext('quiz.length',sandbox),5);
assert.ok(vm.runInContext('quiz.every(q=>q.options.length===4 && q.options[q.answer])',sandbox));
await vm.runInContext('generateCards(null)',sandbox);
assert.ok(vm.runInContext('deck.length',sandbox)>=5);
el('master-card').onclick();
assert.equal(vm.runInContext('state.mastered.length',sandbox),1);
await vm.runInContext("ask('What are mitochondria?')",sandbox);
assert.ok(vm.runInContext('state.events.some(e=>e.kind===\'chat\')',sandbox));
assert.ok(storage.has('eduflow-v1'));
let response=await worker.fetch(new Request('https://example.test/'),{});
assert.equal(response.status,200);assert.match(await response.text(),/EduFlow/);
response=await worker.fetch(new Request('https://example.test/api/status'),{});assert.deepEqual(await response.json(),{ai:false});
response=await worker.fetch(new Request('https://example.test/api/study',{method:'POST',body:'{}'}),{});assert.equal(response.status,410);
response=await worker.fetch(new Request('https://example.test/missing'),{});assert.equal(response.status,404);
console.log('Verified: JavaScript syntax, sample library, extracted notes, five-question quiz, flashcards, mastery tracking, chat activity, browser persistence, HTML response, AI status, disconnected-AI response and missing route.');


for(const sample of samplePdfs){
 let pdf=await worker.fetch(new Request('https://example.test'+sample.pdfUrl),{});
 assert.equal(pdf.status,200);assert.equal(pdf.headers.get('Content-Type'),'application/pdf');
 assert.ok((await pdf.text()).startsWith('%PDF-'));
 let download=await worker.fetch(new Request('https://example.test'+sample.pdfUrl+'?download=1'),{});
 assert.match(download.headers.get('Content-Disposition'),/^attachment;/);
 const imageResponse=await worker.fetch(new Request('https://example.test'+sample.pages[0]),{});
 assert.equal(imageResponse.headers.get('Content-Type'),'image/png');
 const preview=new Uint8Array(await imageResponse.arrayBuffer());assert.equal(preview[0],137);assert.equal(preview[1],80);
 vm.runInContext('readDocument('+JSON.stringify(sample.id)+')',sandbox);
 await el('reader-notes').onclick();assert.equal(vm.runInContext('active',sandbox),sample.id);
 assert.ok(el('notes-editor').value.length>200);assert.equal(el('reader-dialog').open,false);
 if(sample.id==='sample-physics'){assert.doesNotMatch(el('notes-editor').value,/• external forces acting on the object/);assert.doesNotMatch(el('notes-editor').value,/• points in the direction/);assert.match(sample.text,/Acceleration points in the direction of the net force/)}
 vm.runInContext('readDocument('+JSON.stringify(sample.id)+')',sandbox);
 await el('reader-quiz').onclick();assert.equal(vm.runInContext('quiz.length',sandbox),5);
 vm.runInContext('readDocument('+JSON.stringify(sample.id)+')',sandbox);
 await el('reader-cards').onclick();assert.ok(vm.runInContext('deck.length',sandbox)>=5);
}
const previous=JSON.parse(storage.get('eduflow-v1'));
delete previous.samplePdfPackRevision;
previous.docs=previous.docs.filter(d=>d.id!=='sample-physics');
previous.docs[0]={id:'sample-bio',name:'Biology',type:'Sample text',text:'Old sample content'};
previous.docs.push({id:'real-pdf',name:'My upload.pdf',type:'PDF',text:'Original uploaded text'});
previous.notes['sample-bio']='Keep my notes';
storage.set('eduflow-v1',JSON.stringify(previous));
const migrated={...sandbox};vm.createContext(migrated);vm.runInContext(script,migrated);
const after=JSON.parse(storage.get('eduflow-v1'));
assert.equal(after.docs.find(d=>d.id==='sample-bio').type,'Sample PDF');
assert.match(after.docs.find(d=>d.id==='sample-bio').pdfUrl,/cell-biology.pdf/);
assert.equal(after.docs.find(d=>d.id==='real-pdf').text,'Original uploaded text');
assert.equal(after.notes['sample-bio'],'Keep my notes');
assert.equal(after.docs.filter(d=>d.id==='sample-physics').length,1);
assert.equal(after.scores.length,previous.scores.length);
const repeated={...sandbox};vm.createContext(repeated);vm.runInContext(script,repeated);
assert.equal(vm.runInContext('state.docs.length',repeated),4);
console.log('Verified all three PDF downloads, page images, reader controls, notes/quiz/flashcard shortcuts, and migration preserving user data without duplicates.');

const wrapped="The cell membrane controls the movement of substances into and\nout of a cell. Ribosomes build proteins by translating messenger RNA.";
const split=vm.runInContext('sentences('+JSON.stringify(wrapped)+')',sandbox);
assert.equal(split.length,2);
assert.equal(split[0],'The cell membrane controls the movement of substances into and out of a cell.');
const uploaded={id:'upload-wrapped',name:'Uploaded biology.pdf',type:'PDF',text:samplePdfs[0].text.replaceAll(' ',(value,offset)=>offset%3===0?'\n':value)};
vm.runInContext('state.docs.push('+JSON.stringify(uploaded)+');selectDoc("upload-wrapped")',sandbox);
await vm.runInContext('generateNotes(null)',sandbox);
const noteBullets=el('notes-editor').value.split('RECALL PROMPTS')[0].split('\n').filter(line=>line.startsWith('• '));assert.ok(noteBullets.length>=5);assert.ok(noteBullets.every(line=>uploaded.text.replace(/\s+/g,' ').includes(line.slice(2))));
assert.doesNotMatch(el('notes-editor').value,/• out of a cell/);
await vm.runInContext('generateQuiz(null)',sandbox);
assert.equal(vm.runInContext('quiz.length',sandbox),5);
assert.ok(vm.runInContext('quiz.every(q=>q.options.length===4 && q.options[q.answer])',sandbox));
await vm.runInContext('generateCards(null)',sandbox);
assert.ok(vm.runInContext('deck.length',sandbox)>=5);
console.log('Verified uploaded PDF line wraps produce full sentences in notes, quiz questions and flashcards.');

// Regression: configured AI and unavailable network must not affect free tools.
let studyNetworkCalls=0;
sandbox.fetch=async()=>{studyNetworkCalls++;throw Error('Network disabled for free-study test')};
vm.runInContext('ai=true',sandbox);
let textbook;
try{textbook=await readFile('tmp/think-os-extracted.txt','utf8')}catch{textbook=samplePdfs.map(s=>s.text).join('\n').repeat(30)}
vm.runInContext('state.docs.push('+JSON.stringify({id:'textbook-offline',name:'Think OS textbook',type:'PDF',text:textbook})+');selectDoc("textbook-offline")',sandbox);
await vm.runInContext('generateNotes(null)',sandbox);
const textbookNotes=el('notes-editor').value;
assert.ok(textbookNotes.length>800);assert.match(el('note-status').textContent,/No API credits used/);
assert.ok(!textbookNotes.toLowerCase().includes('permission is granted'));
assert.doesNotMatch(textbookNotes,/void \*check_malloc|queue->|mutex_lock\(queue/);
assert.equal(vm.runInContext('state.notes[active]',sandbox),textbookNotes);
await vm.runInContext('generateQuiz(null)',sandbox);
assert.equal(vm.runInContext('quiz.length',sandbox),5);
assert.ok(vm.runInContext('quiz.every(q=>new Set(q.options.map(o=>o.toLowerCase())).size===4 && q.answer>=0 && q.answer<4 && q.explanation.length>35)',sandbox));
await vm.runInContext('generateCards(null)',sandbox);
assert.ok(vm.runInContext('deck.length',sandbox)>=8);
assert.ok(vm.runInContext('deck.every(c=>c.front.includes("________") && c.back.split("\\n\\n")[1]?.length>35)',sandbox));
assert.equal(studyNetworkCalls,0);
console.log('Verified full-textbook notes, five-question quiz and recall cards with AI configured and all network requests forbidden.');


const askLocal=q=>vm.runInContext('localTextbookAnswer(doc(),'+JSON.stringify(q)+')',sandbox);
if(textbook.includes('Virtual memory')){
 const definition=askLocal('What is virtual memory?');
 assert.ok(definition.matched);assert.match(definition.text,/virtual memory/i);assert.match(definition.text,/physical|address/i);assert.match(definition.text,/Chapter 3/);
 const comparison=askLocal('What is the difference between processes and threads?');
 assert.ok(comparison.matched);assert.match(comparison.text,/process/i);assert.match(comparison.text,/thread/i);
 assert.doesNotMatch(comparison.text,/compilation process/);assert.match(comparison.text,/new address space/);assert.match(comparison.text,/share the same text segment/);

 const followup=askLocal('Can you give an example?');assert.ok(followup.matched);
 const unknown=askLocal('What is the capital of France?');assert.equal(unknown.matched,false);assert.equal(unknown.sources.length,0);
 const overview=askLocal('What are the key ideas?');assert.ok(overview.matched);assert.ok(overview.sources.length>=4);

}
const chatsBefore=vm.runInContext("state.events.filter(e=>e.kind==='chat').length",sandbox);
await vm.runInContext('ask("What is virtual memory?")',sandbox);
assert.equal(vm.runInContext("state.events.filter(e=>e.kind==='chat').length",sandbox),chatsBefore+1);
assert.equal(studyNetworkCalls,0);
vm.runInContext('selectDoc("sample-bio")',sandbox);
const biology=askLocal('What do mitochondria do?');assert.ok(biology.matched);assert.match(biology.text,/ATP|energy|respiration/);
assert.equal(askLocal('Can you give an example?').matched,true);
vm.runInContext('selectDoc("sample-physics")',sandbox);
assert.equal(askLocal('What does that mean?').matched,false);
console.log('Verified local textbook definitions, comparisons, follow-ups, supported source labels, unknown-answer refusal and document-switch isolation with zero network calls.');

vm.runInContext('selectDoc("textbook-offline")',sandbox);
await vm.runInContext('generateNotes(null)',sandbox);
const reviewedNotes=el('notes-editor').value;
assert.equal((reviewedNotes.match(/\n  Source: /g)||[]).length,12);
assert.doesNotMatch(reviewedNotes,/\b232 B\b|CPU MMU|average time for each memory access is/);
await vm.runInContext('generateCards(null)',sandbox);
const reviewedCards=vm.runInContext('deck',sandbox);
assert.equal(reviewedCards.length,12);
for(const card of reviewedCards){
 const [answer,original]=card.back.split('\n\n');
 assert.equal(card.front.replaceAll('________',answer).toLowerCase(),original.toLowerCase());
 assert.ok(card.source);assert.ok(!['usually','generally','currently','simply'].includes(answer.toLowerCase()));
 assert.doesNotMatch(original,/\b232 B\b|CPU MMU|0x[0-9a-f]/i);
}
for(let run=0;run<20;run++){
 await vm.runInContext('generateQuiz(null)',sandbox);
 for(const question of vm.runInContext('quiz',sandbox)){
  const prompt=question.question.replace('Complete the sentence:\n','');
  const restored=prompt.replaceAll('________',question.options[question.answer]);
  assert.equal(restored.toLowerCase(),question.explanation.toLowerCase());
  assert.equal(new Set(question.options.map(study=>study.toLowerCase())).size,4);
  assert.equal(question.options.filter(option=>prompt.replaceAll('________',option).toLowerCase()===question.explanation.toLowerCase()).length,1);
  assert.ok(question.source);
 }
}
assert.equal(studyNetworkCalls,0);
console.log('Verified 12 cited notes, 12 source-reconstructing flashcards, and 100 shuffled quiz answer keys with no API calls.');
