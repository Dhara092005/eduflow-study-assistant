// Passage-based Q&A. All indexing, matching and answer assembly run in-browser.
let qaCache=null,qaContext=null;
const qaQuestionWords=new Set('why how who whose provide works work related relates relation explain define definition describe difference differences compare comparison contrast versus tell give example examples simple simply terms question answer according textbook uploaded document understand help detail details mean meaning please list named name mention mentions discussed discuss'.split(' '));
const qaCanonical={processes:'process',addresses:'address',indices:'index',isolates:'isolation',isolated:'isolation',isolate:'isolation',isolating:'isolation',compilers:'compiler',compilation:'compiler',compiled:'compiler',compiling:'compiler',compile:'compiler',synchronization:'synchronize',synchronizing:'synchronize',synchronized:'synchronize'};
function qaStem(word){return qaCanonical[word]||((word.length>5&&word.endsWith('ies'))?word.slice(0,-3)+'y':word.length>4&&word.endsWith('s')&&!word.endsWith('ss')?word.slice(0,-1):word)}
function qaTerms(text){return [...new Set((text.normalize('NFKC').toLowerCase().match(/[a-z][a-z-]+/g)||[]).filter(w=>w.length>2&&!studyStop.has(w)&&!qaQuestionWords.has(w)).map(qaStem))]}
function resetLocalQuestion(){qaContext=null}
function indexTextbook(document){
 if(qaCache?.id===document.id&&qaCache.raw===document.text)return qaCache;
 const lines=document.text.normalize('NFKC').replace(/([a-z])-\s*\n\s*([a-z])/g,'$1$2').replace(/\r/g,'').split('\n');
 const hasChapters=lines.some(line=>/^Chapter\s+[1-9]\d*\s*$/i.test(line.trim()));
 let section='Document text',chapter='',buffer=[],started=!hasChapters;const rows=[];
 const addBlock=()=>{
  if(started&&buffer.length){
   const candidates=studySentences(buffer.join('\n'));
   for(const text of candidates){const terms=qaTerms(text);if(terms.length)rows.push({text,section,terms:new Set(terms)})}
  }
  buffer=[];
 };
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(/(?:\.\s*){4,}/.test(line))continue;
  const chapterMatch=line.match(/^Chapter\s+([1-9]\d*)\s*$/i);
  if(chapterMatch){
   addBlock();started=true;chapter='Chapter '+chapterMatch[1];
   const heading=(lines[i+1]||'').trim();
   if(heading&&heading.length<90&&!/[.!?]$/.test(heading)){chapter+=' · '+heading;i++}
   section=chapter;continue;
  }
  const heading=line.match(/^(\d+\.\d+)\.?\s+([A-Za-z][A-Za-z ,’'/-]{3,80}?)(?:\s+\d+)?$/);
  if(started&&heading){addBlock();section=(chapter?chapter+' · ':'')+heading[1]+' '+heading[2];continue}
  if(!line){addBlock();continue}
  buffer.push(line);
 }
 addBlock();
 if(!rows.length)for(const text of studySentences(document.text))rows.push({text,section:'Document text',terms:new Set(qaTerms(text))});
 const seen=new Set(),unique=rows.filter(row=>{const key=row.text.toLowerCase();if(seen.has(key))return false;seen.add(key);return true});
 const frequency=new Map();for(const row of unique)for(const term of row.terms)frequency.set(term,(frequency.get(term)||0)+1);
 qaCache={id:document.id,raw:document.text,rows:unique,frequency};return qaCache;
}
function rankTextbookRows(index,terms,question){
 const aliases={ram:['memory'],cpu:['processor'],processor:['cpu'],lock:['mutex'],virtualization:['virtual'],multitasking:['scheduling'],semaphore:['semaphore']};
 const causal=/\b(?:why|how)\b/i.test(question),definition=/\b(?:what is|what are|define|definition|means)\b/i.test(question),example=/\bexamples?\b/i.test(question);
 return index.rows.map((row,position)=>{
  let score=0,coverage=0;
  for(const term of terms){
   if(row.terms.has(term)){coverage++;score+=2+Math.log(1+index.rows.length/(1+(index.frequency.get(term)||0)))}
   else if((aliases[term]||[]).some(w=>row.terms.has(w))){coverage++;score+=1.5}
   if(qaTerms(row.section).includes(term))score+=3;
   const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
   if(new RegExp('\\b'+escaped+'(?:es|s)?\\b\\s*(?:[,;:]?\\s*(?:is|are|means|refers|consists|provides|includes|has|contains|allows))\\b','i').test(row.text))score+=4;
  }
  if(terms.length>1&&row.text.toLowerCase().includes(terms.join(' ')))score+=5;
  if(definition&&/\b(?:is|are|means|called|refers|provides|allows)\b/i.test(row.text))score+=1;
  if(causal&&/\b(?:because|therefore|so that|allows|means|in order|enables|protect|prevents)\b/i.test(row.text))score+=2;
  if(example&&/\b(?:example|suppose|imagine|for instance)\b/i.test(row.text))score+=3;
  return {...row,position,coverage,score};
 }).filter(row=>row.coverage>0).sort((a,b)=>b.coverage-a.coverage||b.score-a.score);
}
function chooseTextbookRows(ranked,limit=3){
 const selected=[];
 for(const row of ranked){
  if(selected.some(other=>{let overlap=0;for(const term of row.terms)if(other.terms.has(term))overlap++;return overlap/Math.max(1,Math.min(row.terms.size,other.terms.size))>.8}))continue;
  selected.push(row);if(selected.length===limit)break;
 }
 return selected;
}
function localTextbookAnswer(document,question){
 const index=indexTextbook(document);
 const summary=/\b(?:summary|summari[sz]e|key ideas|key points|main ideas|main concepts|revise|overview)\b/i.test(question);
 if(summary){
  const excerpts=studyKeySentences(document.text,5);
  return {matched:excerpts.length>0,text:'Here are key ideas extracted from “'+document.name+'”:\n\n'+excerpts.map((s,i)=>'['+(i+1)+'] '+s).join('\n\n')+'\n\nSource: '+document.name+'\nFree textbook Q&A · These are selected source passages.',sources:excerpts.map(text=>({text,section:'Document overview'}))};
 }
 let terms=qaTerms(question);
 const followUp=/\b(?:that|it|this|those|them|more|example|simpler|simply)\b/i.test(question)&&terms.length<=1;
 if(followUp&&qaContext?.id===document.id)terms=qaContext.terms;
 if(!terms.length)return {matched:false,text:'Ask about a specific concept in “'+document.name+'”, or choose “Find key ideas”. Free textbook Q&A uses the document’s own passages.',sources:[]};
 const comparison=question.match(/\b(?:between|compare)\s+(.+?)\s+(?:and|versus|vs\.?)\s+(.+?)(?:[?.]|$)/i);
 let selected=[],prefix='The textbook answers this with these passages:';
 if(comparison){
  const groups=[qaTerms(comparison[1]),qaTerms(comparison[2])];
  if(groups.every(group=>group.length)){
   const allTerms=[...new Set(groups.flat())];
   const joint=rankTextbookRows(index,allTerms,question).filter(row=>row.coverage===allTerms.length);
   for(const row of joint){row.score+=(row.text.match(/\b(?:share|same|different|separate|own|whereas|unlike)\b/gi)||[]).length*2;if(row.text.length>200)row.score+=2}
   joint.sort((a,b)=>b.score-a.score);
   if(joint.length){const section=joint[0].section;selected=chooseTextbookRows(joint.filter(row=>row.section===section),3);prefix='The textbook describes this distinction in these passages:'}
   const sides=groups.map((group,side)=>{
    const ranked=rankTextbookRows(index,group,question).filter(row=>row.coverage>=Math.min(2,group.length));
    for(const row of ranked){row.score+=groups[1-side].filter(term=>row.terms.has(term)).length*5;row.score+=groups[1-side].filter(term=>qaTerms(row.section).includes(term)).length*6;if(/\b(?:whereas|unlike|share|different|separate|instead|both|each)\b/i.test(row.text))row.score+=2}
    ranked.sort((a,b)=>b.coverage-a.coverage||b.score-a.score);
    return chooseTextbookRows(ranked,1);
   });
   if(!selected.length&&sides.every(side=>side.length)){selected=[...new Map(sides.flat().map(row=>[row.text,row])).values()];prefix='Here is what the textbook says about each concept:'}
  }
 }
 if(!selected.length){
  const required=Math.min(terms.length,Math.max(1,Math.ceil(terms.length*.6)));
  const ranked=rankTextbookRows(index,terms,question).filter(row=>row.coverage>=required);
  selected=chooseTextbookRows(ranked,3);
 }
 if(!selected.length)return {matched:false,text:'I couldn’t find enough support for that answer in “'+document.name+'”. Try the textbook’s terminology or a more specific question. I won’t fill the gap with an unsupported answer.\n\nFree textbook Q&A · No API credits used.',sources:[]};
 qaContext={id:document.id,terms};
 const sources=selected.map(row=>({text:row.text,section:row.section}));
 const isExample=/\bexamples?\b/i.test(question);
 if(isExample&&!sources.some(row=>/\b(?:example|suppose|imagine|for instance)\b/i.test(row.text)))prefix='I found relevant explanations, but no explicit worked example in these matching passages:';
 return {matched:true,text:prefix+'\n\n'+sources.map((row,i)=>'['+(i+1)+'] '+row.text+'\nSource: '+document.name+' · '+row.section).join('\n\n')+'\n\nFree textbook Q&A · Answers are assembled from matching passages in your document.',sources};
}
