(()=>{
 'use strict';
 const anchor=document.getElementById('agentFeedInfo');
 if(!anchor||document.getElementById('ebayNewPreview'))return;
 const area=document.createElement('div');area.id='ebayNewPreview';area.className='form';area.style.marginTop='14px';
 area.innerHTML='<h3>eBay — new parts sourcing</h3><p class="notice">Search any new part by name, manufacturer, model or part number. Review the original offer before creating your own listing.</p><label>Search anything<input id="ebaySearchQuery" maxlength="150" placeholder="Vertex Suzuki LTR450 piston kit 23553B"></label><label>Exact manufacturer / supplier part number (optional)<input id="ebayPreviewMPN" maxlength="60" placeholder="23553B"></label><div class="btns"><button type="button" id="ebayCompareRun" class="btn">Compare matching prices</button><button type="button" id="ebayPreviewRun" class="btn light">Quick search</button></div>';
 anchor.after(area);
 const button=document.getElementById('ebayPreviewRun'),compareButton=document.getElementById('ebayCompareRun');
 const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
 const dollars=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
 function link(url,text){const a=el('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
 function addInventory(r,target){
  if(!owner||!r?.accepted)return;
  if(!confirm('Open a new private draft editor? Verify this exact part and use your own listing content and photo. No product is saved yet.'))return;
  adminTab('inventory');resetEditor();
  const f=document.getElementById('productForm');
  f.elements.condition.value='New';f.elements.fulfillment_type.value='special_order';f.elements.status.value='draft';f.elements.part_number.value=r.part_number||'';f.elements.supplier_name.value='eBay';f.elements.supplier_url.value=r.supplier_url;
  f.elements.pricing_mode.value='manual';f.elements.sourceCost.value=Number.isSafeInteger(r.item_price_cents)?(r.item_price_cents/100).toFixed(2):'';f.elements.sourceShipping.value=r.inbound_shipping==null?'':Number(r.inbound_shipping).toFixed(2);f.elements.price.value=Number.isSafeInteger(target)?(target/100).toFixed(2):'';
  f.elements.shipping_type.value='Supplier direct';f.elements.order_limit.value='1';f.elements.lead_time.value='Availability and shipping confirmed before payment.';syncSourcingForm();
  document.getElementById('editHeading').textContent='Add new part — manual draft';formStatus(f,'Enter your own part name, fitment, description, photo, price and delivery dates. Supplier link will remain private.');f.scrollIntoView({behavior:'smooth',block:'start'});f.elements.title.focus();
 }
 function addButton(r,target){const b=el('button','Add to my inventory','btn');b.type='button';b.addEventListener('click',()=>addInventory(r,target));return b}
 function amount(label,value){const div=el('div',undefined,'agent-row');const labelEl=el('span',label);const val=el('b',value);div.append(labelEl,val);return div}
 function offer(label,r){
  const x=el('div',undefined,'agent-row'),left=el('div',undefined,'agent-row-main');
  left.append(el('b',label),el('p',r.title),el('p','Item '+dollars(r.item_price_cents)+' · Shipping '+dollars(Math.round(r.inbound_shipping*100))+' · Delivered '+dollars(r.landed_cents)),link(r.supplier_url,'Open original listing ↗'));
  x.append(left);return x;
 }
 function paintComparisons(scan,target){
  const panel=el('section',undefined,'agent-row-main');
  panel.style.cssText='padding:14px;border:1px solid #d9d9d9;border-radius:8px;margin:12px 0';
  panel.append(el('h3','Manual price comparison'),el('p','Lowest and highest checked listings are not necessarily interchangeable. Selling targets use the highest distinct comparable item price; customer shipping is separate.','notice'));
  if(scan.lowest)panel.append(offer('Lowest delivered price among checked matches',scan.lowest));
  if(scan.highest)panel.append(offer('Highest item price among checked matches',scan.highest));
  if(!scan.comparisons.length)panel.append(el('p','No verified same-brand, same-part-number pair with known shipping was found. Choose an exact manufacturer part number from a listing below and compare again.','notice'));
  scan.comparisons.forEach(g=>{
   const card=el('article',undefined,'agent-row-main');card.style.cssText='border-top:1px solid #ddd;padding-top:16px;margin-top:16px';
   card.append(el('h4',g.brand+' · '+g.part_number),el('p',g.offers+' comparable offers checked · '+g.bundle+' configuration · verify OEM number, fitment and contents before selecting.','notice'),offer('Cheapest supplier (delivered)',g.low),offer('Highest-priced distinct comparable listing',g.high));
   card.append(amount('Proposed selling price',dollars(g.target_cents)),amount('Gross price spread',dollars(g.gross_spread_cents)),amount('Estimated contribution after configured fees and extra costs',dollars(g.estimated_contribution_cents)+' ('+g.estimated_margin_pct+'%)'));
   card.append(el('p',g.meets_floor?'Meets configured margin and contribution floors; taxes, final freight and actual fees still need review.':'Below configured profit or margin floor. Do not assume there is a profitable sourcing opportunity.','notice'));
   const check=el('input');check.type='checkbox';check.style.cssText='width:auto;margin-right:8px';
   const label=el('label');label.style.cssText='display:flex;align-items:center;gap:8px';label.append(check,document.createTextNode('I manually checked the OEM/manufacturer number, fitment, included components, seller terms and shipping.'));
   const choose=el('button','Add reviewed part to inventory','btn light');choose.type='button';choose.disabled=true;
   const msg=el('p','','notice');
   check.addEventListener('change',()=>{choose.disabled=!check.checked; if(!check.checked)msg.textContent=''});
   choose.addEventListener('click',()=>{if(!owner||!check.checked)return;msg.textContent='Selected for this session: '+g.brand+' '+g.part_number+' · Source '+dollars(g.low.landed_cents)+' · Target '+dollars(g.target_cents)+'. Not saved, ordered or posted.';addInventory(g.low,g.target_cents)});
   card.append(label,choose,msg);panel.append(card);
  });
  target.prepend(panel);
 }
 async function run(compare){
  if(!owner||agentBusy)return;
  const epoch=ownerEpoch;agentBusy=true;button.disabled=true;compareButton.disabled=true;agentStatus(compare?'Comparing low, high and best-match new listings…':'Searching eBay for new parts…');
  try{
   const query=document.getElementById('ebaySearchQuery').value.trim(),mpn=document.getElementById('ebayPreviewMPN').value.trim();if(!query&&!mpn)throw Error('Enter a search term or part number.');
   const scan=await agentAPI('ebay_preview',{query:query||mpn,mpn,compare});
   if(!owner||epoch!==ownerEpoch)return;
   renderAgentPreview(scan);
   const target=document.getElementById('agentPreviewRows'),rows=Array.from(target.children);
   scan.rows.forEach((r,index)=>{
    if(!r.accepted||!rows[index])return;
    const main=rows[index].querySelector('.agent-row-main');if(!main)return;
    main.append(el('p','Part number: '+(r.part_number||'Not provided')+' · Match: '+(r.match_evidence||'Manual review')+' · Estimated quantity: '+(r.quantity??'Unknown')+' · '+(r.inbound_shipping===null?'Shipping unknown; excluded from price comparison':'Shipping '+dollars(Math.round(r.inbound_shipping*100))+'; verify to your address')),link(r.supplier_url,'Review original listing ↗'));if(r.warnings?.length)main.append(el('p',r.warnings.join(' · '),'notice'));main.append(addButton(r));
    if(r.part_number){const b=el('button','Compare this part number','btn light');b.type='button';b.addEventListener('click',()=>{document.getElementById('ebaySearchQuery').value=r.brand||'';document.getElementById('ebayPreviewMPN').value=r.part_number;void run(true)});main.append(b)}
   });
   if(compare)paintComparisons(scan,target);
   document.getElementById('agentStage').disabled=true;
   agentStatus('Read-only: '+scan.total+' reported matches; '+scan.checked+' unique details checked; '+scan.accepted+' available for manual review'+(compare?' · '+scan.comparisons.length+' same-part-number comparisons':'')+'. Nothing saved or published.');
  }catch(e){if(owner&&epoch===ownerEpoch)agentStatus(e.message,true)}
  finally{agentBusy=false;button.disabled=false;compareButton.disabled=false}
 }
 button.addEventListener('click',()=>run(false));
 compareButton.addEventListener('click',()=>run(true));
 const select=Array.from(document.querySelectorAll('option')).find(x=>x.value==='ebay_api');if(select)select.textContent='eBay API (read-only preview)';
})();
