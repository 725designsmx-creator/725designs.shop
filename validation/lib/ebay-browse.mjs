// Read-only eBay Browse connector: no seller account data, item descriptions, images or storage.
import {evaluateFeed} from './inventory-rules.mjs';
export const vehicleMakes=['Honda','Suzuki','KTM','Kawasaki','Yamaha','Husqvarna'];
export const partTypes=['cylinder head','cylinder kit','piston kit','crankshaft','camshaft','complete engine','engine cases','engine rebuild kit','clutch assembly','front forks','rear shock','swingarm','a arms'];
const ROOT='https://api.ebay.com';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const clean=(v,n=100)=>typeof v==='string'?v.trim().slice(0,n):'';
const norm=s=>clean(s,200).toLowerCase().replace(/[^a-z0-9]/g,'');
const usd=p=>p?.currency==='USD'&&typeof p.value==='string'&&/^\d+(\.\d{1,2})?$/.test(p.value)&&Number(p.value)<=1000000?Number(p.value):null;
const fixed=i=>Array.isArray(i?.buyingOptions)&&i.buyingOptions.includes('FIXED_PRICE')&&!i.buyingOptions.includes('AUCTION');
const newOnly=i=>String(i?.conditionId)==='1000'&&fixed(i);
const validId=id=>typeof id==='string'&&/^v1\|\d{1,20}\|0$/.test(id);
const datePast=i=>!!i?.itemEndDate&&(!Number.isFinite(Date.parse(i.itemEndDate))||Date.parse(i.itemEndDate)<=Date.now());
const aspect=(i,names)=>{const a=i.localizedAspects?.find(a=>names.includes(norm(a.name)));return clean(a?.value,100)};
const partWords={
 'cylinder head':/\b(cylinder heads?|head assembly)\b/i,'cylinder kit':/\b(cylinder kits?|cylinder assembly|cylinder)\b/i,
 'piston kit':/\b(piston kits?|pistons?)\b/i,'crankshaft':/\b(crankshafts?|crank shaft)\b/i,
 'camshaft':/\b(camshafts?|cam shaft)\b/i,'complete engine':/\b(complete engine|engine assembly|complete motor)\b/i,
 'engine cases':/\b(engine cases?|crankcases?|crank cases?)\b/i,'engine rebuild kit':/\b(engine rebuild kits?|complete rebuild kits?)\b/i,
 'clutch assembly':/\b(clutch assembly|complete clutch|clutch kits?)\b/i,
 'front forks':/\b(front forks?|fork assembly|fork pair)\b/i,'rear shock':/\b(rear shocks?|shock absorber|shock assembly)\b/i,
 'swingarm':/\b(swingarms?|swing arms?)\b/i,'a arms':/\b(a[- ]arms?|control arms?)\b/i
};
// Reject listings obviously selling accessories, hardware, service or repair-only components.
const accessory=/\b(gaskets?|seals?|decals?|stickers?|bolts?|nuts?|bearings?|bushings?|service kit|repair service|rebuild service|for parts|not working|core charge|open box|refurbished|remanufactured|reconditioned|take off|take-off|used)\b/i;
function normalize(s,d,make,type){
 const title=clean(d?.title||s.title,200),brand=clean(d?.brand,80)||aspect(d||{},['brand','manufacturer']);
 const explicitMake=aspect(d||{},['compatiblemake','vehiclemake','make']);
 const titleMake=new RegExp('(?:^|[^a-z0-9])'+make+'(?:$|[^a-z0-9])','i').test(title);
 const makeOK=explicitMake?norm(explicitMake)===norm(make):titleMake;
 const avail=Array.isArray(d?.estimatedAvailabilities)?d.estimatedAvailabilities:[];
 // Never infer quantity from search summaries. A missing or contradictory estimate is unverified.
 const counts=avail.filter(a=>a.estimatedAvailabilityStatus==='IN_STOCK'||a.estimatedAvailabilityStatus==='LIMITED_STOCK').map(a=>a.estimatedAvailableQuantity).filter(q=>Number.isSafeInteger(q)&&q>0&&q<=10000);
 const qty=counts.length&&new Set(counts).size===1&&!avail.some(a=>a.estimatedAvailabilityStatus==='OUT_OF_STOCK')?counts[0]:null;
 const shipping=(d?.shippingOptions||s.shippingOptions||[]).filter(o=>o.shippingCostType==='FIXED').map(o=>usd(o.shippingCost)).filter(x=>x!==null);
 const cost=usd(d?.price);
 const modelPart=partWords[type].test(title)&&!accessory.test(title);
 const active=d&&newOnly(d)&&d.itemId===s.itemId&&validId(d.itemId)&&!datePast(d);
 const reasons=[];
 if(!active)reasons.push('No longer verified factory-new fixed-price listing');
 if(!makeOK)reasons.push('Vehicle make not confirmed');
 if(!modelPart)reasons.push('Part type ambiguous or accessory/service');
 if(!brand)reasons.push('Manufacturer not provided in listing details');
 if(qty===null)reasons.push('Available quantity not confirmed by eBay');
 if(cost===null)reasons.push('USD price not confirmed');
 const id=s.itemId,legacy=validId(id)?id.split('|')[1]:null;
 return {reasons,item:{external_id:id,title,vehicle_make:makeOK?make:'',part_brand:brand,part_type:modelPart?type:'',condition:active?'new':'',cost,inbound_shipping:shipping.length?Math.min(...shipping):null,quantity:qty,supplier_url:legacy?'https://www.ebay.com/itm/'+legacy:'',part_number:aspect(d||{},['mpn','manufacturerpartnumber']),shipping_origin:'shop'}};
}
export function buildEbayClient(env=process.env,fetcher=fetch){
 let token=null,pending=null;
 async function json(url,opts={},phase='eBay'){
  let resp;try{resp=await fetcher(url,{...opts,redirect:'error',signal:AbortSignal.timeout(5000)})}catch{throw fail(502,phase+' connection failed. Retry later.')}
  if(!resp.ok){
   if(resp.status===401||resp.status===403)throw fail(502,phase+' HTTP '+resp.status+': verify production credentials and Browse access.');
   if(resp.status===429)throw fail(429,'eBay rate limit reached. Try later.');
   if(resp.status===404&&phase==='Item details')return null;
   throw fail(502,phase+' returned HTTP '+resp.status+'.');
  }
  try{return await resp.json()}catch{throw fail(502,phase+' returned invalid JSON.')}
 }
 async function getToken(){
  if(token&&token.expires>Date.now()+60000)return token.value;
  if(pending)return pending;
  if(!env.EBAY_CLIENT_ID||!env.EBAY_CLIENT_SECRET)throw fail(503,'eBay production credentials are not configured.');
  pending=(async()=>{
   const body=new URLSearchParams({grant_type:'client_credentials',scope:ROOT+'/oauth/api_scope'});
   const d=await json(ROOT+'/identity/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(env.EBAY_CLIENT_ID+':'+env.EBAY_CLIENT_SECRET).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body},'OAuth');
   if(typeof d.access_token!=='string'||!Number.isFinite(Number(d.expires_in)))throw fail(502,'Invalid eBay OAuth response.');
   token={value:d.access_token,expires:Date.now()+1000*Number(d.expires_in)};return token.value;
  })();
  try{return await pending}finally{pending=null}
 }
 return async function preview({make,type,model=''},rules){
  if(!vehicleMakes.includes(make)||!partTypes.includes(type)||typeof model!=='string'||model.length>35||!/^[a-z0-9 .-]*$/i.test(model))throw fail(400,'Choose an approved make and part type; use a simple model name.');
  const headers={Authorization:'Bearer '+await getToken(),'X-EBAY-C-MARKETPLACE-ID':'EBAY_US','Accept-Language':'en-US'};
  const q=[make,model.trim(),type].filter(Boolean).join(' ');
  const url=new URL(ROOT+'/buy/browse/v1/item_summary/search');
  url.search=new URLSearchParams({q,limit:'20',filter:'conditionIds:{1000},buyingOptions:{FIXED_PRICE},itemLocationCountry:US'});
  const search=await json(url,{headers},'Browse search');
  if(!Array.isArray(search.itemSummaries)&&search.total!==0)throw fail(502,'Unexpected Browse search response.');
  const seen=new Set(),summaries=[];
  let skipped=0;
  for(const s of search.itemSummaries||[]){
   if(!newOnly(s)||!validId(s.itemId)||datePast(s)||seen.has(s.itemId)){skipped++;continue}
   seen.add(s.itemId);if(summaries.length<8)summaries.push(s);
  }
  // At most 8 item detail calls concurrently. Never follow provider-supplied arbitrary URLs.
  const records=await Promise.all(summaries.map(async s=>normalize(s,await json(ROOT+'/buy/browse/v1/item/'+encodeURIComponent(s.itemId),{headers},'Item details'),make,type)));
  const feed={source_key:'ebay',source_name:'eBay',complete_snapshot:false,items:records.map(r=>r.item)};
  const evaluated=records.length?evaluateFeed(feed,rules):{rows:[],accepted:0,rejected:0};
  const rows=evaluated.rows.map((r,index)=>{
   const {reasons,item}=records[index];
   if(reasons.length||!r.accepted)return {title:r.title,accepted:false,reasons:[...new Set([...reasons,...(r.reasons||[])])]};
   // No copied photos, descriptions, seller details, or raw provider responses.
   return {title:r.title,accepted:true,make:r.make,brand:r.brand,condition:r.condition,category:r.category,fitment_confidence:r.fitment_confidence,landed_cents:r.landed_cents,markup:r.markup,price_cents:r.price_cents,quantity:r.quantity,inbound_shipping:item.inbound_shipping,supplier_url:item.supplier_url};
  });
  return {query:q,total:Number.isSafeInteger(search.total)?search.total:0,returned:(search.itemSummaries||[]).length,skipped,checked:rows.length,accepted:rows.filter(r=>r.accepted).length,rejected:rows.filter(r=>!r.accepted).length,rows,preview_only:true,supplier_block:'Read-only eBay preview. No listings saved; resale/data-use permission and deletion workflow must be verified before staging.'};
 }
}
export const previewEbay=buildEbayClient();
