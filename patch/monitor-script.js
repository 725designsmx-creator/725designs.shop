let monitorData=null,monitorIsDemo=false,monitorVersion=0;
function monitorStatus(msg,error=false){const el=$('#monitorStatus');el.textContent=msg;el.classList.toggle('err',error)}
function clearMonitor(){monitorVersion++;monitorData=null;monitorIsDemo=false;$('#monitorRows').replaceChildren();$('#monitorMode').textContent='Supplier checks';$('#monitorCount').textContent='';$('#monitorFilter').value='alerts';for(const id of ['monitorTracked','monitorAlerts','monitorBlocked'])$('#'+id).textContent='—';$('#monitorSettings').reset();formStatus($('#monitorSettings'),'');monitorStatus('')}
const monitorHasAlert=s=>!!(s.flags?.length||s.last_changes?.length);
function monitorMoney(c){return Number.isFinite(c)?money(c):'—'}
function renderMonitor(){
 if(!monitorData)return;
 const rows=monitorData.rows,filter=$('#monitorFilter').value,unreviewed=r=>monitorHasAlert(r.snapshot)&&!r.reviewed_at;
 $('#monitorTracked').textContent=rows.length;$('#monitorAlerts').textContent=rows.filter(unreviewed).length;$('#monitorBlocked').textContent=rows.filter(r=>r.snapshot.blocking).length;
 $('#monitorMode').textContent=monitorIsDemo?'Demo — fictional data, nothing saved':'Supplier checks';
 const shown=rows.filter(r=>filter==='all'||(filter==='alerts'&&unreviewed(r))||(filter==='blocked'&&r.snapshot.blocking)||(filter==='reviewed'&&r.reviewed_at&&monitorHasAlert(r.snapshot)));
 $('#monitorCount').textContent=shown.length+' of '+rows.length+' shown'+(!monitorIsDemo&&rows.length===500?' (latest 500)':'');
 $('#monitorRows').innerHTML=shown.length?shown.map(r=>{const s=r.snapshot,o=s.current_observation,e=s.estimate,critical=s.blocking||s.flags?.some(f=>f.severity==='critical'),status=String(s.state||'unverified').replaceAll('_',' '),val=(label,value,negative=false)=>'<div class="monitor-value'+(negative?' negative':'')+'"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';
 const flags=(s.flags||[]).map(f=>'<div class="monitor-flag '+(f.severity==='critical'?'critical':'')+'">'+esc(f.label)+'</div>').join('');
 const changes=(s.last_changes||[]).map(c=>'<p>Change: '+esc(c.label)+(c.before_cents!=null&&c.after_cents!=null?' ('+monitorMoney(c.before_cents)+' → '+monitorMoney(c.after_cents)+')':'')+'</p>').join('');
 return '<article class="monitor-card"><div class="monitor-head"><div><div class="monitor-title">'+esc(s.title)+'</div><p>'+esc(r.source_key||'Demo supplier')+' · '+esc(String(s.product_status||'pending').replaceAll('_',' '))+' · '+esc(s.pricing_mode||'auto')+' pricing</p></div><span class="agent-badge '+(critical?'rejected':'')+'">'+esc(status)+(r.reviewed_at?' · reviewed':'')+'</span></div><div class="monitor-values">'+val('Supplier stock',o?.quantity??'Unknown')+val('Supplier cost',monitorMoney(o?.cost_cents))+val('Store price',monitorMoney(s.store_price_cents))+val('Est. profit',monitorMoney(e?.profit_cents),e?.profit_cents<0)+'</div>'+
 (e?'<p>Estimated margin: '+esc(e.margin_percent==null?'—':e.margin_percent+'%')+' · Recommended price: <b>'+monitorMoney(e.recommended_cents)+'</b>'+(e.provisional?' · Shipping cost unknown (provisional)':'')+'</p>':'')+
 flags+changes+'<p>Checked '+esc(new Date(s.checked_at).toLocaleString())+(s.last_seen_at?' · last confirmed '+esc(new Date(s.last_seen_at).toLocaleString()):'')+'</p>'+
 (!monitorIsDemo?'<div class="btns">'+(s.product_id?'<button class="btn light" data-monitor-edit="'+esc(s.product_id)+'">Edit product</button>':'')+(!r.reviewed_at&&monitorHasAlert(s)?'<button class="btn light" data-monitor-ack="'+esc(r.candidate_id)+'" data-monitor-checked="'+esc(r.checked_at)+'">Mark reviewed</button>':'')+'</div>':'')+'</article>'}).join(''):'<p class="notice">'+(rows.length?'No listings match this filter.':'No supplier checks yet. Stage an authorized feed or scan the connected feed.')+'</p>';
}
async function loadMonitor(demo=false){
 if(!owner)return;const version=++monitorVersion,epoch=ownerEpoch;monitorStatus(demo?'Running fictional alert test…':'Loading supplier checks…');
 try{const data=await agentAPI(demo?'monitor_demo':'monitor_overview',demo?{}:undefined);if(!owner||epoch!==ownerEpoch||version!==monitorVersion)return;
 monitorIsDemo=demo;monitorData=demo?{rules:data.settings,rows:data.rows.map(s=>({snapshot:s,source_key:'Demo supplier'}))}:data;
 for(const [k,v] of Object.entries(monitorData.rules))if($('#monitorSettings').elements[k])$('#monitorSettings').elements[k].value=v;
 if(demo)$('#monitorFilter').value='all';
 renderMonitor();monitorStatus(demo?'Demo complete. No database or product changes.':'');
 }catch(err){if(owner&&epoch===ownerEpoch&&version===monitorVersion)monitorStatus(err.message,true)}
}
$('#monitorFilter').onchange=renderMonitor;
$('#monitorDemo').onclick=()=>loadMonitor(true);
$('#monitorRefresh').onclick=()=>loadMonitor();
$('#monitorSettings').onsubmit=async e=>{e.preventDefault();if(!owner)return;const epoch=ownerEpoch;try{const rules=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,Number(v)]));await agentAPI('monitor_settings',{rules});if(!owner||epoch!==ownerEpoch)return;formStatus(e.target,'Settings saved. Run another supplier scan or demo to apply them.')}catch(err){if(owner&&epoch===ownerEpoch)formStatus(e.target,err.message,true)}};
$('#monitorRows').onclick=async e=>{const b=e.target.closest('button');if(!b||!owner||monitorIsDemo||b.disabled)return;const epoch=ownerEpoch;b.disabled=true;try{if(b.dataset.monitorEdit){adminTab('inventory');await loadAdmin();if(owner&&epoch===ownerEpoch)editProduct(b.dataset.monitorEdit)}else if(b.dataset.monitorAck){await agentAPI('monitor_ack',{id:b.dataset.monitorAck,checked_at:b.dataset.monitorChecked});if(owner&&epoch===ownerEpoch)await loadMonitor()}}catch(err){if(owner&&epoch===ownerEpoch)monitorStatus(err.message,true)}finally{b.disabled=false}};
