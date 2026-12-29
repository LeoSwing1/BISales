import {inflateRawSync} from 'node:zlib';
// Parse uploaded contact files in memory. Nothing is saved until the operator reviews and imports.
const fail=(status,message)=>{throw Object.assign(new Error(message),{status})};
const clean=v=>String(v??'').replace(/\s+/g,' ').trim().slice(0,3000);
const MAX_BYTES=2*1024*1024, MAX_ROWS=500, MAX_COLS=50;
export function parseDelimited(text){
 const first=text.split(/\r?\n/,1)[0], delimiter=first.includes('\t')?'\t':first.includes(';')&&!first.includes(',')?';':',';
 let rows=[],row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}
 else if(c==='"'&&!cell)quoted=true;else if(c===delimiter){row.push(cell);cell=''}else if(c==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell=''}else cell+=c}
 if(quoted)fail(400,'Unclosed quoted field');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}
 return rows;
}
export function readWorkbookZip(buf){
 // Read only selected XML entries in memory. ZIP64, encryption and oversized expansion are rejected.
 let end=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(buf.readUInt32LE(i)===0x06054b50&&i+22+buf.readUInt16LE(i+20)===buf.length){end=i;break}
 if(end<0)fail(400,'Invalid XLSX archive');
 const count=buf.readUInt16LE(end+10),offset=buf.readUInt32LE(end+16),size=buf.readUInt32LE(end+12);
 if(count>2000||offset+size>end||buf.readUInt16LE(end+4)!==0)fail(400,'Unsupported XLSX archive');
 let pos=offset,total=0;const entries={};
 for(let i=0;i<count;i++){
  if(pos+46>offset+size||buf.readUInt32LE(pos)!==0x02014b50)fail(400,'Invalid XLSX directory');
  const flags=buf.readUInt16LE(pos+8),method=buf.readUInt16LE(pos+10),compressed=buf.readUInt32LE(pos+20),expanded=buf.readUInt32LE(pos+24);
  const nl=buf.readUInt16LE(pos+28),el=buf.readUInt16LE(pos+30),cl=buf.readUInt16LE(pos+32),local=buf.readUInt32LE(pos+42);
  if(pos+46+nl+el+cl>offset+size||flags&1||compressed===0xffffffff||expanded===0xffffffff||local===0xffffffff)fail(400,'Unsupported XLSX entry');
  total+=expanded;if(total>24*1024*1024)fail(413,'Expanded workbook is too large');
  const name=buf.subarray(pos+46,pos+46+nl).toString('utf8');
  if(name==='word/document.xml'||/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name)){
   if(Object.hasOwn(entries,name)||local+30>offset||buf.readUInt32LE(local)!==0x04034b50)fail(400,'Invalid XLSX entry');
   const start=local+30+buf.readUInt16LE(local+26)+buf.readUInt16LE(local+28);
   if(start+compressed>offset||![0,8].includes(method))fail(400,'Unsupported XLSX compression');
   const raw=buf.subarray(start,start+compressed);
   const data=method===0?raw:inflateRawSync(raw,{maxOutputLength:Math.max(1,expanded)});
   if(data.length!==expanded)fail(400,'Invalid XLSX entry size');entries[name]=data.toString('utf8');
  }
  pos+=46+nl+el+cl;
 }
 return entries;
}
export async function workbookRows(buf){
 const {SaxesParser}=await import('saxes');
 const zip=readWorkbookZip(buf);
 const parse=(name,handlers)=>{
  if(!zip[name])return;
  const xml=zip[name];if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail(400,'Workbook XML declarations are not supported');
  const parser=new SaxesParser({xmlns:false});
  for(const [event,fn] of Object.entries(handlers))parser.on(event,fn);
  parser.write(xml).close();
 };
 let relation='',sheet='';parse('xl/workbook.xml',{opentag:t=>{if(t.name==='sheet'&&!relation)relation=t.attributes['r:id']||''}});
 parse('xl/_rels/workbook.xml.rels',{opentag:t=>{if(t.name==='Relationship'&&t.attributes.Id===relation&&t.attributes.TargetMode!=='External'){
  const target=t.attributes.Target||'';sheet=target.startsWith('/')?target.slice(1):'xl/'+target;
 }}});
 if(!/^xl\/worksheets\/[^/]+\.xml$/.test(sheet)||!zip[sheet])fail(400,'First worksheet could not be read');
 const shared=[];let si=false,st=false,sv='';
 parse('xl/sharedStrings.xml',{opentag:t=>{if(t.name==='si'){si=true;sv=''}if(si&&t.name==='t')st=true},
  text:t=>{if(st)sv+=t},closetag:t=>{if(t.name==='t')st=false;if(t.name==='si'){shared.push(sv);si=false}}});
 const rows=[];let row=null,cell=null,inside=false;
 parse(sheet,{opentag:t=>{
  if(t.name==='row'){if(rows.length>MAX_ROWS+1)fail(413,'Maximum 500 rows');row=[]}
  if(t.name==='c'&&row){const ref=t.attributes.r||'',letters=ref.match(/^[A-Z]+/)?.[0]||'';let col=0;for(const ch of letters)col=col*26+ch.charCodeAt(0)-64;
   if(!col||col>MAX_COLS)fail(413,'Maximum 50 columns');cell={col:col-1,type:t.attributes.t,value:''}}
  if(cell&&(t.name==='v'||t.name==='t'))inside=true;
 },text:t=>{if(inside&&cell)cell.value+=t},closetag:t=>{
  if(t.name==='v'||t.name==='t')inside=false;
  if(t.name==='c'&&cell&&row){row[cell.col]=cell.type==='s'?shared[Number(cell.value)]??'':cell.value;cell=null}
  if(t.name==='row'&&row){rows.push(Array.from(row,v=>v??''));row=null}
 }});
 return rows;
}
function gridToPreview(rows){
 const patterns={business:/^(business( name)?|company( name)?|organization|organisation|customer( name)?|name|firm|account name)$/i,phone:/^(phone( number)?|mobile( number)?|contact (number|no)|telephone|tel|number|whatsapp)$/i,contact:/^(contact( person| name)?|person|person name)$/i,email:/^(email( address)?|e-mail)$/i,city:/^(city|location|city \/ state|state|address)$/i,industry:/^(industry|business type|sector)$/i,source:/^(source|lead source)$/i,website:/^(website|url|website \/ social url)$/i,requirement:/^(notes?|remarks|requirements?|description|details)$/i,budget:/^budget$/i,tags:/^tags?$/i};
 rows=rows.filter(r=>r.some(v=>clean(v))).slice(0,MAX_ROWS+22).map(r=>r.slice(0,MAX_COLS).map(clean));
 // A PDF may contain a title above the table. Prefer a row with both known headers.
 const headerIndex=rows.slice(0,20).findIndex(r=>r.some(h=>patterns.business.test(h))&&r.some(h=>patterns.phone.test(h)));
 if(headerIndex>0)rows=rows.slice(headerIndex);
 if(rows.length<2)fail(400,'No tabular contact rows found. For scanned PDFs, use a text PDF or CSV.');
 const headers=rows[0].map((h,i)=>h||'Column '+(i+1));
 const data=rows.slice(1).filter(r=>!headers.every((h,i)=>h===r[i])).map(r=>headers.map((_,i)=>r[i]||''));
 if(data.length>MAX_ROWS)fail(413,'Maximum 500 contact rows per file');
 const mapping={};for(const [key,re] of Object.entries(patterns))mapping[key]=headers.findIndex(h=>re.test(h.trim()));
 return {headers,rows:data,mapping};
}
export async function previewContacts(name,base64){
 if(typeof base64!=='string'||base64.length>Math.ceil(MAX_BYTES/3)*4+4||!/^[A-Za-z0-9+/]*={0,2}$/.test(base64))fail(400,'Invalid or oversized file');
 const buf=Buffer.from(base64,'base64');if(!buf.length||buf.length>MAX_BYTES)fail(413,'File must be between 1 byte and 2 MB');
 const ext=String(name).toLowerCase().split('.').at(-1);let rows=[];
 try{
  if(['csv','tsv','txt'].includes(ext))rows=parseDelimited(buf.toString('utf8').replace(/^\uFEFF/,''));
  else if(ext==='xlsx'){
   rows=await workbookRows(buf);
  }else if(ext==='pdf'){
   if(!buf.subarray(0,5).equals(Buffer.from('%PDF-')))fail(400,'Invalid PDF');
   // Import the worker explicitly so serverless file tracing includes it.
   // PDF.js uses its main-thread handler in Node and otherwise resolves a relative worker at runtime.
   await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
   const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
   const doc=await pdf.getDocument({data:new Uint8Array(buf),isEvalSupported:false,useSystemFonts:false,disableFontFace:true,stopAtErrors:true}).promise;
   try{
    if(doc.numPages>20)fail(413,'Maximum 20 PDF pages');
    for(let n=1;n<=doc.numPages;n++){
     const page=await doc.getPage(n),content=await page.getTextContent();
     const lines=[];
     for(const item of content.items){if(!('str' in item)||!item.str.trim())continue;
      const y=item.transform[5],x=item.transform[4];let line=lines.find(l=>Math.abs(l.y-y)<3);
      if(!line){line={y,items:[]};lines.push(line)}line.items.push({x,w:item.width,text:item.str});
     }
     for(const line of lines.sort((a,b)=>b.y-a.y)){
      const cells=[];let right=-Infinity;
      for(const it of line.items.sort((a,b)=>a.x-b.x)){if(cells.length&&it.x-right<8)cells[cells.length-1]+=' '+it.text;else cells.push(it.text);right=it.x+it.w}
      rows.push(cells);if(rows.length>MAX_ROWS+1)fail(413,'Maximum 500 PDF rows');
     }
    }
   }finally{await doc.destroy()}
  }else fail(400,'Use CSV, TSV, TXT, XLSX or a text-based PDF');
  return gridToPreview(rows);
 }catch(e){if(e.status)throw e;fail(400,'Could not read this file. Check its format or export it as CSV.')}
}
