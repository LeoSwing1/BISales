import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {previewContacts} from '../contact-import.mjs';
const preview=(name,bytes)=>previewContacts(name,Buffer.from(bytes).toString('base64'));
function zip(files){
 const local=[],central=[];let offset=0;
 for(const [name,value] of Object.entries(files)){
  const n=Buffer.from(name),data=Buffer.from(value),packed=deflateRawSync(data),h=Buffer.alloc(30);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(8,8);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(n.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(8,10);c.writeUInt32LE(packed.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  local.push(h,n,packed);central.push(c,n);offset+=h.length+n.length+packed.length;
 }
 const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,cd,end]);
}
function pdf(){
 const stream='BT /F1 12 Tf 50 750 Td (Business) Tj 180 0 Td (Phone) Tj -180 -24 Td (Example Ltd) Tj 180 0 Td (9876543210) Tj ET';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`];
 let out='%PDF-1.4\n',offsets=[0];for(const [i,obj] of objects.entries()){offsets.push(Buffer.byteLength(out));out+=`${i+1} 0 obj\n${obj}\nendobj\n`}
 const start=Buffer.byteLength(out);out+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return out;
}
test('CSV maps flexible headers and preserves quoted fields',async()=>{
 const r=await preview('contacts.csv','Company,Mobile,Notes\n"Acme, Ltd",9876543210,"Needs CRM"');
 assert.deepEqual(r.mapping.business,0);assert.equal(r.mapping.phone,1);assert.equal(r.rows[0][0],'Acme, Ltd');
});
test('XLSX reads the first sheet and shared strings without executing formulas',async()=>{
 const data=zip({
  'xl/workbook.xml':'<workbook xmlns:r="urn:r"><sheets><sheet name="Contacts" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml':'<sst><si><t>Business</t></si><si><t>Phone</t></si><si><t>Acme</t></si></sst>',
  'xl/worksheets/sheet1.xml':'<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><f>1+1</f><v>9876543210</v></c></row></sheetData></worksheet>'
 });
 const r=await preview('contacts.xlsx',data);assert.deepEqual(r.rows,[['Acme','9876543210']]);
});
test('text PDF tables are previewed',async()=>{
 const r=await preview('contacts.pdf',pdf());assert.equal(r.mapping.business,0);assert.equal(r.mapping.phone,1);assert.equal(r.rows[0][0],'Example Ltd');assert.equal(r.rows[0][1],'9876543210');
});
test('invalid, oversized and unsafe workbooks fail closed',async()=>{
 await assert.rejects(preview('bad.xlsx','not a zip'));
 await assert.rejects(preview('bad.pdf','not a pdf'));
 await assert.rejects(preview('bad.exe','abc'));
 await assert.rejects(preview('large.csv',Buffer.alloc(2*1024*1024+1)));
 const bad=zip({'xl/workbook.xml':'<!DOCTYPE x [<!ENTITY a "bad">]><workbook/>'});
 await assert.rejects(preview('bad.xlsx',bad));
});
