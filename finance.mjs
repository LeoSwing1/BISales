// Quotations and collection-based commission rules. All money is integer paise.
export function quoteAmounts(items,taxBps){
 if(!Array.isArray(items)||!items.length||items.length>50||!Number.isSafeInteger(taxBps)||taxBps<0||taxBps>10000)throw new Error('Invalid quotation items or tax rate');
 let subtotal=0;
 const clean=items.map(item=>{
  const description=String(item.description||'').trim().slice(0,300),quantity=item.quantity,unit_paise=item.unit_paise;
  if(!description||!Number.isSafeInteger(quantity)||quantity<1||quantity>10000||!Number.isSafeInteger(unit_paise)||unit_paise<1||unit_paise>100000000)throw new Error('Invalid quotation line');
  subtotal+=quantity*unit_paise;if(subtotal>100000000000)throw new Error('Quotation exceeds allowed value');
  return {description,quantity,unit_paise};
 });
 const tax=Math.round(subtotal*taxBps/10000);
 return {items:clean,subtotal_paise:subtotal,tax_paise:tax,total_paise:subtotal+tax};
}
export function earnedCommission(sale,received,basis){
 const full=Math.round(Number(sale.amount_paise)*Number(sale.rate_bps)/10000);
 if(basis!=='RECEIPTS')return full;
 const amount=Number(sale.amount_paise),collected=Math.min(amount,Math.max(0,Number(received)));
 return Number(BigInt(full)*BigInt(collected)/BigInt(amount));
}
export const safeCSV=v=>{let s=String(v??'');if(/^\s*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
export function finance({q,one,run,tx,now,check,str,num,high,scope,getLead,event,input,json}){
 const allowedSale=async(u,id)=>{const [s,a]=scope(u,'call','s');const row=await one(`SELECT s.*,l.business FROM sales s JOIN leads l ON l.id=s.lead_id WHERE s.id=? AND ${s}`,id,...a);check(row&&u.role!=='AUDITOR','Sale not found',404);return row};
 return async(req,res,u,p,m,url)=>{
  if(p==='/api/quotes'&&m==='GET'){
   check(u.role!=='AUDITOR','Quote access denied',403);const [s,a]=scope(u,'lead','l');
   json(res,200,await q(`SELECT t.*,l.business FROM sales_quotes t JOIN leads l ON l.id=t.lead_id WHERE ${s} ORDER BY t.id DESC LIMIT 200`,...a));return true;
  }
  if(p==='/api/quotes'&&m==='POST'){
   check(u.role!=='AUDITOR','Quote access denied',403);const b=await input(req);let amounts;
   try{amounts=quoteAmounts(b.items,b.tax_bps??0)}catch(e){check(false,e.message)}
   const id=await tx(async()=>{const l=await getLead(u,num(b.lead_id));const r=await run('INSERT INTO sales_quotes(lead_id,created_by,items,subtotal_paise,tax_bps,total_paise,notes,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',l.id,u.id,JSON.stringify(amounts.items),amounts.subtotal_paise,b.tax_bps??0,amounts.total_paise,str(b.notes,3000),'DRAFT',now(),now());await event(u,'QUOTE_CREATED',l.id,null,{quote_id:Number(r.lastInsertRowid)});return Number(r.lastInsertRowid)});
   json(res,201,{id});return true;
  }
  const edit=p.match(/^\/api\/quotes\/(\d+)$/);
  if(edit&&m==='PATCH'){
   check(u.role!=='AUDITOR','Quote access denied',403);const b=await input(req);let amounts;
   try{amounts=quoteAmounts(b.items,b.tax_bps??0)}catch(e){check(false,e.message)}
   await tx(async()=>{const t=await one('SELECT * FROM sales_quotes WHERE id=?',+edit[1]);check(t,'Quote not found',404);await getLead(u,t.lead_id);
    check(t.created_by===u.id||high(u)||u.role==='TL','Quote owner or supervisor required',403);check(t.status==='DRAFT','Issued quotes are locked',409);
    await run('UPDATE sales_quotes SET items=?,subtotal_paise=?,tax_bps=?,total_paise=?,notes=?,updated_at=? WHERE id=?',JSON.stringify(amounts.items),amounts.subtotal_paise,b.tax_bps??0,amounts.total_paise,str(b.notes,3000),now(),t.id);
    await event(u,'QUOTE_UPDATED',t.lead_id,null,{quote_id:t.id});
   });json(res,200,{ok:true});return true;
  }
  let match=p.match(/^\/api\/quotes\/(\d+)\/status$/);
  if(match&&m==='POST'){
   check(high(u)||u.role==='TL','Supervisor required',403);const b=await input(req);
   await tx(async()=>{const t=await one('SELECT * FROM sales_quotes WHERE id=?',+match[1]);check(t,'Quote not found',404);await getLead(u,t.lead_id);
    const permitted={DRAFT:['ISSUED','VOID'],ISSUED:['ACCEPTED','VOID'],ACCEPTED:[],VOID:[]};
    check(permitted[t.status]?.includes(b.status),'Invalid quote status transition',409);
    if(b.status==='ACCEPTED')check(b.confirmed===true,'Confirm client acceptance');
    await run('UPDATE sales_quotes SET status=?,updated_at=? WHERE id=?',b.status,now(),t.id);await event(u,'QUOTE_STATUS_CHANGED',t.lead_id,null,{quote_id:t.id,status:b.status});
   });json(res,200,{ok:true});return true;
  }
  match=p.match(/^\/api\/finance\/(\d+)\/(basis|statement)$/);
  if(match){
   const id=+match[1];
   if(match[2]==='basis'&&m==='POST'){
    check(high(u),'Manager required',403);const b=await input(req);check(['APPROVED','RECEIPTS'].includes(b.basis),'Invalid commission basis');
    await tx(async()=>{const s=await allowedSale(u,id);check(!await one('SELECT sale_id FROM payouts WHERE sale_id=?',id),'Cannot change basis after payout',409);
     await run('INSERT INTO commission_basis(sale_id,basis,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(sale_id) DO UPDATE SET basis=excluded.basis,updated_by=excluded.updated_by,updated_at=excluded.updated_at',id,b.basis,u.id,now());await event(u,'COMMISSION_BASIS_UPDATED',s.lead_id,null,{sale_id:id,basis:b.basis})});
    json(res,200,{ok:true});return true;
   }
   if(match[2]==='statement'&&m==='GET'){
    const s=await allowedSale(u,id),payments=await q('SELECT amount_paise,reference,received_at FROM client_payments WHERE sale_id=? ORDER BY received_at,id',id);
    const received=payments.reduce((n,p)=>n+Number(p.amount_paise),0);
    const basis=(await one('SELECT basis FROM commission_basis WHERE sale_id=?',id))?.basis||'APPROVED';
    if(url.searchParams.get('format')==='csv'){
     const rows=[['Business',s.business],['Sale ID',id],['Approved value (paise)',s.amount_paise],['Received (paise)',received],['Balance (paise)',s.amount_paise-received],[],['Receipt reference','Amount (paise)','Recorded at'],...payments.map(p=>[p.reference,p.amount_paise,p.received_at])];
     res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="bi-statement-${id}.csv"`,'Cache-Control':'no-store'});res.end('\ufeff'+rows.map(r=>r.map(safeCSV).join(',')).join('\r\n'));return true;
    }
    json(res,200,{sale:s,payments,received,balance:s.amount_paise-received,basis,earned_commission:earnedCommission(s,received,basis)});return true;
   }
  }
  return false;
 };
}
