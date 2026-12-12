async function communityResponse(request,env){
 const url=new URL(request.url),user=request.headers.get('oai-authenticated-user-id');
 const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
 if(!user)return json({error:'Please sign in with ChatGPT to use Community.'},401);
 if(!env.DB)return json({error:'Community storage is not available. Please try again later.'},503);
 const replies=url.pathname==='/api/community/replies';
 if(!['GET','POST','DELETE'].includes(request.method))return json({error:'Method not allowed.'},405);
 if(request.method!=='GET'){
  if(request.headers.get('Origin')!==url.origin)return json({error:'Please submit from this site.'},403);
  if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'Expected JSON.'},415);
  if(Number(request.headers.get('Content-Length'))>20000)return json({error:'Your message is too long.'},413);
 }
 try{
  if(request.method==='GET'){
   if(replies){
    const id=url.searchParams.get('post_id');
    if(!id||id.length>80)return json({error:'Choose a discussion.'},400);
    const result=await env.DB.prepare('SELECT id, author_name, body, created_at FROM community_replies WHERE post_id = ? ORDER BY created_at ASC LIMIT 100').bind(id).all();
    return json({replies:result.results});
   }
   const result=await env.DB.prepare('SELECT p.id, p.author_name, p.title, p.body, p.topic, p.created_at, p.author_id, (SELECT count(*) FROM community_replies r WHERE r.post_id = p.id) AS reply_count FROM community_posts p ORDER BY p.created_at DESC LIMIT 50').all();
   return json({posts:result.results.map(({author_id,...post})=>({...post,own:author_id===user}))});
  }
  const data=await request.json();
  if(!data||typeof data!=='object')return json({error:'Invalid message.'},400);
  if(request.method==='DELETE'){
   if(replies)return json({error:'Method not allowed.'},405);
   if(typeof data.id!=='string'||data.id.length>80)return json({error:'Choose a discussion.'},400);
   const post=await env.DB.prepare('SELECT author_id FROM community_posts WHERE id = ?').bind(data.id).first();
   if(!post)return json({error:'Discussion not found.'},404);
   if(post.author_id!==user)return json({error:'You can only remove your own discussions.'},403);
   await env.DB.batch([env.DB.prepare('DELETE FROM community_replies WHERE post_id = ?').bind(data.id),env.DB.prepare('DELETE FROM community_posts WHERE id = ? AND author_id = ?').bind(data.id,user)]);
   return json({ok:true});
  }
  const body=typeof data.body==='string'?data.body.trim():'';
  if(body.length<5||body.length>4000)return json({error:'Write between 5 and 4,000 characters.'},400);
  let name=request.headers.get('oai-authenticated-user-full-name')||'Study member';
  if(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name)}catch{name='Study member'}}
  name=name.slice(0,80);
  const id=crypto.randomUUID(),created=new Date().toISOString();
  if(replies){
   if(typeof data.post_id!=='string'||data.post_id.length>80)return json({error:'Choose a discussion.'},400);
   const exists=await env.DB.prepare('SELECT id FROM community_posts WHERE id = ?').bind(data.post_id).first();
   if(!exists)return json({error:'Discussion not found.'},404);
   await env.DB.prepare('INSERT INTO community_replies (id,post_id,author_id,author_name,body,created_at) VALUES (?,?,?,?,?,?)').bind(id,data.post_id,user,name,body,created).run();
  }else{
   const title=typeof data.title==='string'?data.title.trim():'';
   if(title.length<5||title.length>120)return json({error:'Use a title between 5 and 120 characters.'},400);
   const topic=['Study questions','Study tips','Accountability'].includes(data.topic)?data.topic:'Study questions';
   await env.DB.prepare('INSERT INTO community_posts (id,author_id,author_name,title,body,topic,created_at) VALUES (?,?,?,?,?,?,?)').bind(id,user,name,title,body,topic,created).run();
  }
  return json({id},201);
 }catch{return json({error:'Community could not load or save this discussion. Please try again.'},500)}
}
