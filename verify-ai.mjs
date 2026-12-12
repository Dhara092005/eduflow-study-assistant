import assert from 'node:assert/strict';
import worker from './dist/server/index.js';
import {readFile} from 'node:fs/promises';
const realFetch=globalThis.fetch;let calls=0;
try{
 globalThis.fetch=async()=>{calls++;throw Error('Outbound AI calls are forbidden')};
 for(const method of ['GET','POST']){
  const response=await worker.fetch(new Request('https://study.test/api/study',{method,...(method==='POST'?{body:'{}',headers:{'Content-Type':'application/json'}}:{})}),{OPENAI_API_KEY:'test-placeholder'});
  assert.equal(response.status,410);
 }
 assert.deepEqual(await (await worker.fetch(new Request('https://study.test/api/status'),{OPENAI_API_KEY:'test-placeholder'})).json(),{ai:false});
 assert.equal(calls,0);
 const bundle=await readFile('dist/server/index.js','utf8');
 assert.ok(!bundle.includes('api.openai.com'));
 const local=await readFile('.env.local','utf8').catch(()=> '');
 const match=local.match(/^OPENAI_API_KEY=(.+)$/m);if(match)assert.ok(!bundle.includes(match[1].trim()));
 console.log('Verified public deployment has no paid AI endpoint, no outbound AI calls, and no embedded API credentials.');
}finally{globalThis.fetch=realFetch}
