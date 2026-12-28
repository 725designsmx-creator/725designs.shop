// Deterministic inventory selection and price proposal. No scraping or generated fitment claims.
export const defaults={min_cost:50,max_cost:5000,markup_under100:30,markup_under250:25,markup_under500:20,markup_500plus:15};
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
const labels=['Honda','Suzuki','KTM','Kawasaki','Yamaha','Husqvarna','GasGas','Can-Am','Polaris'];
export const makes=Object.freeze(labels);
const makeMap=new Map(labels.map(x=>[norm(x),x]));makeMap.set('husky','Husqvarna');
const trusted=new Set([...labels,'Husky','Vertex','Wiseco','ProX','Hot Cams','Athena','JE Pistons','CP Pistons','Wossner','KYB','Kayaba','Showa','WP','Öhlins','Ohlins','Fox','Elka','Works Connection','Race Tech','Precision Concepts','Hinson','Rekluse','Kibblewhite','Millennium Technologies','Cylinder Works','Wrench Rabbit'].map(norm)); 
const engine=['complete engine','engine assembly','engine','cylinder','cylinder kit','cylinder head','head assembly','piston kit','piston','crankshaft','crankshaft assembly','engine rebuild kit','top end kit','bottom end kit','engine cases','crankcase','camshaft','camshaft kit','clutch assembly','transmission assembly'];
const suspension=['fork','fork assembly','front fork','front forks','fork pair','rear shock','shock absorber','shock assembly','shock','fork cartridge','cartridge kit','suspension kit','suspension assembly','swingarm','a arm set','a arms','shock set'];
const categories=new Map([...engine.map(x=>[norm(x),'Engine']),...suspension.map(x=>[norm(x),'Suspension'])]);
const str=(v,n=200)=>String(v??'').trim().slice(0,n);
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v);
const usd=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1000000?Math.round(v*100):null;
export function validateSettings(x={}){const result={};for(const [k,n] of Object.entries(defaults)){const v=Number(x[k]??n);if(!Number.isFinite(v)||!Number.isInteger(v)||v<0||v>(k.includes('markup')?500:100000))throw Error('Invalid '+k);result[k]=v}if(result.min_cost>result.max_cost)throw Error('Minimum cost cannot exceed maximum cost.');return result}
export function priceFor(landedCents,s){const markup=landedCents<10000?s.markup_under100:landedCents<25000?s.markup_under250:landedCents<50000?s.markup_under500:s.markup_500plus;return {markup,price_cents:Math.round(landedCents*(100+markup)/10000)*100}}
function url(v,demo){try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.')||(!demo&&(/\.invalid$/.test(u.hostname)||u.hostname==='example.com')))return null;return u.href}catch{return null}}
export function evaluateFeed(feed,settings=defaults){
 const config=validateSettings(settings);
 if(!feed||typeof feed!=='object'||!Array.isArray(feed.items)||(feed.items.length<1&&feed.complete_snapshot!==true)||feed.items.length>100)throw Error('Feed must contain 1–100 items (or an explicitly complete empty snapshot).');
 const source_key=str(feed.source_key,80).toLowerCase(),source_name=str(feed.source_name,150),demo=feed.demo===true;
 if(!/^[a-z0-9][a-z0-9_-]*$/.test(source_key)||!source_name)throw Error('A stable source_key and supplier name are required.');
 const seen=new Set();
 const rows=feed.items.map((i,index)=>{
  const title=str(i?.title,100)||'Untitled item',external_id=str(i?.external_id,100),reasons=[],make=makeMap.get(norm(i?.vehicle_make)),brand=str(i?.part_brand,80),category=categories.get(norm(i?.part_type)),condition=String(i?.condition??'').toLowerCase()==='new'?'New':String(i?.condition??'').toLowerCase()==='used'?'Used':null;
  if(!i||typeof i!=='object'||!str(i.title,100))reasons.push('Missing title');
  if(!external_id||!make||!trusted.has(norm(brand))||!category||!condition){if(!external_id)reasons.push('Missing stable external ID');if(!make)reasons.push('Vehicle make not approved');if(!trusted.has(norm(brand)))reasons.push('Parts brand unknown or not approved');if(!category)reasons.push('Not an approved large engine/suspension part');if(!condition)reasons.push('Condition must be New or Used')}
  if(external_id&&seen.has(external_id))reasons.push('Duplicate external ID in feed');if(external_id)seen.add(external_id);
  const cost=usd(i?.cost),inbound=i?.inbound_shipping==null?null:usd(i.inbound_shipping),supplier_url=url(i?.supplier_url,demo);
  if(cost===null)reasons.push('Missing or invalid supplier cost');
  if(i?.inbound_shipping!=null&&inbound===null)reasons.push('Invalid inbound shipping cost');
  const landed=cost===null?null:cost+(inbound??0);
  if(landed!==null&&(landed<config.min_cost*100||landed>config.max_cost*100))reasons.push('Outside configured cost range');
  if(['sold','ended','unavailable','out_of_stock'].includes(String(i?.status??'').toLowerCase()))reasons.push('Supplier reports listing unavailable');
  if(!integer(i?.quantity)||i.quantity<1||i.quantity>10000)reasons.push('Unavailable or quantity not confirmed');
  if(!supplier_url)reasons.push('Missing/invalid authorized supplier link');
  const pricing=landed===null?null:priceFor(landed,config);
  if(pricing&&pricing.price_cents>100000000)reasons.push('Calculated price exceeds product limit');
  if(reasons.length)return {index,title,external_id,accepted:false,reasons};
  // Explicit provider fitment only; absence or invalid details is not inferred from the title.
  const type=i.vehicle_type,model=str(i.model,80),from=i.year_from,to=i.year_to;
  const exact=['Dirt bike','ATV'].includes(type)&&model&&integer(from)&&integer(to)&&from>=1960&&to<=new Date().getFullYear()+1&&from<=to;
  const fitment_rules=exact?{mode:'specific',vehicles:[{type,make,model,yearFrom:from,yearTo:to}]}:{mode:'unknown',vehicles:[]};
  const fitment=exact?[from===to?from:from+'–'+to,make,model].join(' '):make+' — exact model/year to be verified';
  const product={title,category,condition,fitment,description:str(i.description,3000),part_number:str(i.part_number,100),stock:0,status:'draft',photo:null,cents:pricing.price_cents,fulfillment_type:'special_order',order_limit:Math.min(condition==='Used'?1:10,i.quantity),lead_time:str(i.lead_time,160)||'Estimated ship date confirmed before payment.',shipping_type:str(i.shipping_type,80),shipping_eta:str(i.shipping_eta,160),fitment_rules};
  const shipping_origin=/babbitt/i.test(source_name)||i.shipping_origin!=='supplier'?'Ship to shop first':'Supplier direct';
  const source={supplier_name:source_name,supplier_url,supplier_cost_cents:cost,inbound_shipping_cents:inbound,sourcing_notes:'Agent candidate. Shipping origin: '+shipping_origin+'. Confirm supplier price, identity, availability and fitment before publishing.',pricing_mode:'auto',markup_percent:pricing.markup,backup_suppliers:[]};
  return {index,title,external_id,accepted:true,make,brand,part_type:str(i.part_type,80),category,condition,quantity:i.quantity,landed_cents:landed,price_cents:pricing.price_cents,markup:pricing.markup,fitment_confidence:exact?'Provider-supplied exact model/year':'Verify fitment',shipping_origin,product,source};
 });
 return {source_key,source_name,demo,settings:config,rows,accepted:rows.filter(r=>r.accepted).length,rejected:rows.filter(r=>!r.accepted).length};
}
