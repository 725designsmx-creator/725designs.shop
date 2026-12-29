import {priceFor,defaults} from './inventory-rules.mjs';

export const monitorDefaults={min_profit_dollars:25,min_margin_percent:12,low_stock_quantity:2,extra_cost_dollars:5,fee_percent:3};
export function validateMonitorSettings(raw={}){
 const out={};for(const [k,d] of Object.entries(monitorDefaults)){const v=Number(raw[k]??d),max=k==='min_margin_percent'?90:k==='fee_percent'?30:k==='low_stock_quantity'?1000:10000;
 if(!Number.isFinite(v)||v<0||v>max||!Number.isInteger(v))throw Error('Invalid '+k);out[k]=v}
 if(out.min_margin_percent+out.fee_percent>=100)throw Error('Margin and fees together must be below 100%.');return out
}
const cents=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1000000?Math.round(v*100):null;
const str=v=>String(v??'').trim();
const canonical=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
const isInt=v=>Number.isSafeInteger(v)&&v>=0&&v<=10000;
const ended=i=>['sold','ended','unavailable','out_of_stock'].includes(str(i?.status).toLowerCase());
const norm=v=>str(v).toLowerCase().replace(/[^a-z0-9]/g,'');
const moneyEq=(a,b)=>a!=null&&b!=null&&a!==b;
const itemURL=i=>canonical(i?.supplier_url);
function observation(item){
 if(!item)return null;
 return {quantity:ended(item)?0:isInt(item.quantity)?item.quantity:null,cost_cents:cents(item.cost),inbound_cents:cents(item.inbound_shipping),url:itemURL(item),status:ended(item)?'unavailable':'reported'};
}
function estimate(price,cost,inbound,rules,pricing,markupOverride=null){
 if(cost==null||price==null)return null;
 const landed=cost+(inbound??0),base=landed+rules.extra_cost_dollars*100,fees=Math.ceil(price*rules.fee_percent/100),profit=price-base-fees,margin=price>0?100*profit/price:null;
 // Whole-dollar ceiling preserves both minimums even when estimated percentage fees round up.
 const whole=Math.ceil(Math.max((base+rules.min_profit_dollars*100)/(1-rules.fee_percent/100),base/(1-(rules.fee_percent+rules.min_margin_percent)/100))/100)*100;
 const tier=markupOverride!=null?Math.round(landed*(100+markupOverride)/10000)*100:priceFor(landed,pricing).price_cents;
 let recommended=Math.max(whole,tier,100);
 for(let i=0;i<2;i++){const p=recommended-base-Math.ceil(recommended*rules.fee_percent/100);if(p>=rules.min_profit_dollars*100&&100*p>=rules.min_margin_percent*recommended)break;recommended+=100;}
 return {landed_cents:landed,extra_cost_cents:rules.extra_cost_dollars*100,estimated_fee_cents:fees,profit_cents:profit,margin_percent:margin==null?null:Math.round(margin*10)/10,recommended_cents:recommended<=100000000?recommended:null,below_floor:profit<rules.min_profit_dollars*100||margin==null||margin<rules.min_margin_percent,provisional:inbound==null};
}
export function monitorFeed(feed,scan,targets,rules=monitorDefaults,priceRules=defaults,now=new Date().toISOString()){
 rules=validateMonitorSettings(rules);const raw=new Map(),duplicate=new Set();
 for(const i of feed.items){const id=str(i?.external_id).slice(0,100);if(!id)continue;if(raw.has(id))duplicate.add(id);raw.set(id,i)}
 const accepted=new Map(scan.rows.filter(r=>r.accepted).map(r=>[r.external_id,r]));
 const matched=new Map(scan.rows.map(r=>[r.external_id,r]));
 const current=new Map(targets.map(t=>[t.external_id,t]));
 for(const [id,c] of accepted)if(!current.has(id))current.set(id,{external_id:id,state:'pending',candidate:c});
 const rows=[];
 for(const [id,t] of current){
  if(t.state!=='pending'&&t.state!=='draft_created')continue;
  if(t.state==='draft_created'&&!t.product?.id)continue;
  const c=t.candidate||{},prev=t.monitor?.observation??{quantity:c.quantity??null,cost_cents:c.source?.supplier_cost_cents??null,inbound_cents:c.source?.inbound_shipping_cents??null,url:canonical(c.source?.supplier_url)};
  const item=raw.get(id),prior=t.monitor||{},notes=[],changes=[];
  const add=(code,label,severity='warning')=>notes.push({code,label,severity});
  let obs=observation(item),state='available',blocking=false,verified=false;
  const source=t.source||c.source||{},product=t.product||c.product||{},expected=canonical(c.source?.supplier_url);
  const selectedURL=canonical(source.supplier_url);
  if(t.product&&(product.fulfillment_type!=='special_order'||!t.source||!selectedURL||selectedURL!==expected)){
   add('source_changed','Primary sourcing changed; reconnect this listing before relying on feed data.','critical');state='source_changed';blocking=true;obs=null;
  }else if(duplicate.has(id)){
   add('duplicate','Duplicate supplier ID; stock and cost not trusted.','critical');state='unverified';blocking=true;obs=null;
  }else if(!item){
   add('not_returned',feed.complete_snapshot===true?'Absent from complete snapshot; verify supplier listing, not confirmed sold.':'Not in this partial feed; availability is not rechecked.');state='not_seen';blocking=feed.complete_snapshot===true;
  }else if(!obs.url||!expected||obs.url!==expected){
   add('identity_changed','Supplier link changed or is missing; verify listing identity.','critical');state='unverified';blocking=true;obs=null;
  }else if((c.condition&&norm(item.condition)!==norm(c.condition))||(c.brand&&norm(item.part_brand)!==norm(c.brand))||(c.part_type&&norm(item.part_type)!==norm(c.part_type))||(c.product?.part_number&&norm(item.part_number)!==norm(c.product.part_number))){
   add('identity_changed','Supplier part identity or condition changed; verify before sale.','critical');state='unverified';blocking=true;obs=null;
  }else{
   verified=true;
   if(obs.quantity===0){add('out_of_stock','Supplier reports no stock / listing ended. Pause or verify availability.','critical');state='unavailable';blocking=true}
   else if(obs.quantity==null){add('quantity_unknown','Supplier quantity is not confirmed.','critical');state='unverified';blocking=true}
   else if(obs.quantity<=rules.low_stock_quantity)add('low_stock','Supplier has '+obs.quantity+' remaining.');
   if(obs.quantity!=null&&product.order_limit!=null&&obs.quantity<product.order_limit&&obs.quantity>0)add('limit_exceeds_stock','Store order limit exceeds reported supplier stock.','critical');
   if(obs.cost_cents==null){add('cost_unknown','Supplier price is not confirmed.','critical');blocking=true}
   if(obs.inbound_cents==null)add('unknown_inbound','Inbound shipping not supplied; use estimate cautiously.');
   const rejected=matched.get(id);if(!accepted.has(id)&&rejected?.reasons?.length&&state==='available'){add('selection_rejected','Listing no longer meets selection rules: '+rejected.reasons.join('; '));blocking=true;state='unverified'}
   if(moneyEq(prev.quantity,obs.quantity))changes.push({code:'quantity_change',label:'Supplier quantity '+prev.quantity+' → '+obs.quantity});
   if(moneyEq(prev.cost_cents,obs.cost_cents))changes.push({code:'price_change',label:'Supplier unit cost '+(obs.cost_cents>prev.cost_cents?'increased':'decreased'),before_cents:prev.cost_cents,after_cents:obs.cost_cents});
   if(moneyEq(prev.inbound_cents,obs.inbound_cents))changes.push({code:'shipping_change',label:'Inbound shipping changed',before_cents:prev.inbound_cents,after_cents:obs.inbound_cents});
   if(prev.quantity===0&&obs.quantity>0)changes.push({code:'restocked',label:'Supplier reports stock again'});
   if(obs.cost_cents!=null&&source.supplier_cost_cents!=null&&obs.cost_cents!==source.supplier_cost_cents)add('cost_differs','Current supplier cost differs from saved product sourcing cost.');
  }
  const price=Number.isSafeInteger(product.cents)?product.cents:null;
  const est=verified?estimate(price,obs.cost_cents,obs.inbound_cents,rules,priceRules,source.pricing_mode==='auto'&&t.product?source.markup_percent:null):null;
  if(est?.below_floor)add('profit_floor','Estimated contribution is below your configured minimum. Review selling price.','critical');
  if(est&&est.recommended_cents==null)add('price_limit','Required price exceeds supported product price.','critical');
  // No inferred availability from absent records. Preserve the last trusted observation separately.
  const trusted=verified?{quantity:obs.quantity??prev.quantity,cost_cents:obs.cost_cents??prev.cost_cents,inbound_cents:obs.inbound_cents??prev.inbound_cents,url:obs.url}:prev;
  const lastChanges=changes.length?changes:prior.last_changes||[];
  const changeTime=changes.length?now:prior.change_at??null;
  const status=t.product?.status||'pending';
  rows.push({external_id:id,title:product.title||c.title||id,product_id:t.product?.id||null,product_status:status,state,blocking,flags:notes,changes,last_changes:lastChanges,change_at:changeTime,observation:trusted,current_observation:verified?obs:null,last_seen_at:item&&verified?now:prior.last_seen_at??null,checked_at:now,store_price_cents:price,pricing_mode:source.pricing_mode||'auto',estimate:est});
 }
 return rows;
}
