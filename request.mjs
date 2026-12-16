export async function readJsonBody(req,limit=1024*1024){
 const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
 if(!String(req.headers?.['content-type']||'').startsWith('application/json'))fail(415,'Expected JSON');
 try{let b,raw=req.body;if(raw!==undefined&&raw!==null){const size=Buffer.byteLength(Buffer.isBuffer(raw)?raw:typeof raw==='string'?raw:JSON.stringify(raw));if(size>limit)fail(413,'Request too large');b=Buffer.isBuffer(raw)||typeof raw==='string'?JSON.parse(raw.toString()):raw}else{let size=0,parts=[];for await(const c of req){const chunk=Buffer.isBuffer(c)?c:Buffer.from(c);size+=chunk.length;if(size>limit)fail(413,'Request too large');parts.push(chunk)}b=JSON.parse(Buffer.concat(parts).toString())}if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Expected JSON object');return b}catch(e){if(e.status)throw e;fail(400,'Invalid JSON')}
}
