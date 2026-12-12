export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/api/device-reset'||path==='/api/workspace'||path.startsWith('/api/files/'))return accountResponse(request,env);
 if(path==='/api/community'||path==='/api/community/replies')return communityResponse(request,env);
 if(Object.hasOwn(assets,path)){
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});
  const asset=assets[path];const bytes=Uint8Array.from(atob(asset.base64),c=>c.charCodeAt(0));
  const download=new URL(request.url).searchParams.get('download')==='1';
  return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Content-Length':String(bytes.length),'Content-Disposition':(download?'attachment':'inline')+'; filename="'+path.split('/').pop()+'"','Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='/api/status')return Response.json({ai:false});
 if(path==='/api/study')return Response.json({error:'Study tools run locally in your browser. No paid AI endpoint is enabled.'},{status:410});
 if(path!=='/')return new Response('Not found',{status:404});
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff'}});
}};
