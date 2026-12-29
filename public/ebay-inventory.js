// Add the eBay preview controls without replacing the existing shop HTML.
(()=>{
 'use strict';
 const anchor=document.getElementById('agentFeedInfo');
 if(!anchor||document.getElementById('ebayNewPreview'))return;
 const area=document.createElement('div');area.id='ebayNewPreview';area.className='form';area.style.marginTop='14px';
 area.innerHTML='<h3>eBay — new parts only</h3><p class="notice">Live, read-only supplier search. No photos, descriptions, listings or drafts are copied into your shop.</p><label>Vehicle manufacturer<select id="ebayPreviewMake"></select></label><label>Model (optional)<input id="ebayPreviewModel" maxlength="35" placeholder="CRF450R"></label><label>Part type<select id="ebayPreviewType"></select></label><div class="btns"><button type="button" id="ebayPreviewRun" class="btn">Search new parts</button></div>';
 anchor.after(area);
 const makes=['Honda','Suzuki','KTM','Kawasaki','Yamaha','Husqvarna'];
 const parts=['cylinder head','cylinder kit','piston kit','crankshaft','camshaft','complete engine','engine cases','engine rebuild kit','clutch assembly','front forks','rear shock','swingarm','a arms'];
 for(const [id,values] of [['ebayPreviewMake',makes],['ebayPreviewType',parts]])for(const v of values){const option=document.createElement('option');option.value=v;option.textContent=v[0].toUpperCase()+v.slice(1);document.getElementById(id).append(option)}
 const button=document.getElementById('ebayPreviewRun');
 button.addEventListener('click',async()=>{
  if(!owner||agentBusy)return;
  const epoch=ownerEpoch;agentBusy=true;button.disabled=true;agentStatus('Searching eBay for factory-new parts…');
  try{
   const scan=await agentAPI('ebay_preview',{make:document.getElementById('ebayPreviewMake').value,type:document.getElementById('ebayPreviewType').value,model:document.getElementById('ebayPreviewModel').value});
   if(!owner||epoch!==ownerEpoch)return;
   renderAgentPreview(scan);
   // Display estimated stock and open original listing. Nothing is put into the import field.
   const rows=document.getElementById('agentPreviewRows').children;
   scan.rows.forEach((r,index)=>{
    if(!r.accepted||!rows[index])return;
    const main=rows[index].querySelector('.agent-row-main');if(!main)return;
    const info=document.createElement('p');info.textContent='eBay estimated quantity: '+r.quantity+' · '+(r.inbound_shipping===null?'Inbound shipping unknown; markup provisional':'Quoted shipping; verify to your address');main.append(info);
    const a=document.createElement('a');a.href=r.supplier_url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Review original listing ↗';main.append(a);
   });
   document.getElementById('agentStage').disabled=true;
   agentStatus('Read-only preview: '+scan.total+' search matches; '+scan.checked+' details checked; '+scan.accepted+' met your rules. No database writes or publication.');
  }catch(e){if(owner&&epoch===ownerEpoch)agentStatus(e.message,true)}
  finally{agentBusy=false;button.disabled=false}
 });
 const select=Array.from(document.querySelectorAll('option')).find(x=>x.value==='ebay_api');if(select)select.textContent='eBay API (read-only preview)';
})();
