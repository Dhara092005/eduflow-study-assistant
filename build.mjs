import {readFile,mkdir,writeFile,copyFile,readdir} from 'node:fs/promises';
await mkdir('dist/server',{recursive:true});
const samples=JSON.parse(await readFile('output/pdf/samples.json','utf8'));
const template=await readFile('index.html','utf8');
if(!template.includes('__SAMPLE_PDFS__'))throw new Error('Sample PDF placeholder is missing');
const html=template.replace('__SAMPLE_PDFS__',JSON.stringify(samples).replace(/</g,'\\u003c')).replace('/*__LOCAL_QA__*/',await readFile('local-qa.js','utf8')).replace('/*__WORKSPACE__*/',await readFile('workspace.js','utf8')).replace('/*__ACCOUNT__*/',await readFile('account-sync.js','utf8'));
const assets={};
for(const name of await readdir('output/pdf')){
 if(!/\.(pdf|png)$/.test(name))continue;
 const bytes=await readFile('output/pdf/'+name);
 assets['/samples/'+name]={type:name.endsWith('.pdf')?'application/pdf':'image/png',base64:bytes.toString('base64')};
}
for(const sample of samples){
 if(!assets[sample.pdfUrl]||sample.pages.some(p=>!assets[p]))throw new Error('Missing PDF or preview for '+sample.name);
}
const api=await readFile('worker/api.js','utf8');
await writeFile('dist/server/index.js',`const html=${JSON.stringify(html)};\nconst assets=${JSON.stringify(assets)};\n${await readFile('worker/community.js','utf8')}\n${await readFile('worker/account.js','utf8')}\n${api}`);
await mkdir('dist/.openai',{recursive:true});
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built EduFlow Worker');
