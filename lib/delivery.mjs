const validDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function referenceEta(text,zip,today=new Date().toISOString().slice(0,10)){
 const m=String(text||'').match(/^Reference ZIP (\d{5}): (\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/);
 if(!m||m[1]!==zip||!validDate(m[2])||!validDate(m[3])||m[2]>m[3]||m[3]<today)return null;
 return {kind:'reference',from:m[2]<today?today:m[2],to:m[3]};
}
export function shippingAddress(x,state,zip){
 if(x.delivery_method==='pickup')return {method:'pickup'};
 if(x.delivery_method!=='ship')throw Error('Choose shipping or local pickup.');
 const field=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
 const line1=field(x.address1,160),line2=field(x.address2,160),city=field(x.shipping_city,100),country=state==='OTHER'?field(x.shipping_country,80):'US';
 if(!line1||!city||!state||!zip||!country)throw Error('Enter your complete shipping address.');
 return {method:'ship',line1,line2,city,state,zip,country};
}
const cache=new Map();
export function rateAllowed(raw,now=Date.now()){
 const ip=String(raw).split(',')[0].trim().slice(0,100);
 for(const [key,v] of cache)if(v.until<=now)cache.delete(key);
 if(!cache.has(ip)&&cache.size>=2000)return false;
 const entry=cache.get(ip)||{count:0,until:now+60000};if(entry.count>=6)return false;
 entry.count++;cache.set(ip,entry);return true;
}
