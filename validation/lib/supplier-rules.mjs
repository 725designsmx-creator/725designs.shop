const text=(v,n,required=false)=>{if(typeof v!=='string'||v.length>n||required&&!v.trim())throw Error('Invalid text field.');return v.trim()};
const choice=(v,allowed,label)=>{if(!allowed.includes(v))throw Error('Invalid '+label);return v};
export const validKey=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(v);
export function validateSupplier(raw){
 if(!raw||!validKey(raw.source_key)||raw.source_key==='725-test'||raw.source_key==='725-monitor-demo')throw Error('Use a stable lowercase supplier key (letters, numbers, hyphens or underscores).');
 let website=text(raw.website??'',500);
 if(website){let u;try{u=new URL(website)}catch{}if(!u||u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.'))throw Error('Supplier website must be a valid HTTPS address.');website=u.href}
 const commercial_mode=choice(raw.commercial_mode,['resale','affiliate'],'business model');
 const connector=choice(raw.connector,['none','manual_json','authorized_feed','ebay_api'],'connection type');
 if(connector==='ebay_api'&&raw.source_key!=='ebay')throw Error('The planned eBay connector is reserved for the ebay supplier key.');
 if(typeof raw.catalog_rights!=='boolean')throw Error('Confirm listing data permission explicitly.');
 return {source_key:raw.source_key,name:text(raw.name,120,true),website,commercial_mode,connector,approval_status:choice(raw.approval_status,['planned','pending','approved','paused'],'approval status'),catalog_rights:raw.catalog_rights,shipping_policy:choice(raw.shipping_policy,['per_listing','shop_first','supplier_direct','shop_only'],'fulfillment policy'),contact:text(raw.contact??'',200),notes:text(raw.notes??'',2000)}
}
export function supplierGate(profile,{configured=false}={}){
 if(!profile)return 'Register this supplier in Supplier management before staging real inventory.';
 if(profile.approval_status!=='approved')return 'Supplier is not approved for sourcing. Update its profile after approval.';
 if(profile.commercial_mode!=='resale')return 'Affiliate-only suppliers cannot be staged as store-owned resale products.';
 if(!profile.catalog_rights)return 'Confirm rights to use supplier listing data in its profile.';
 if(profile.connector==='none')return 'Select an authorized sourcing method first.';
 if(configured&&profile.connector!=='authorized_feed')return 'The configured JSON feed requires the Authorized JSON feed connection type.';
 return null;
}
export function applySupplierProfile(feed,profile){
 if(!profile||feed.demo===true)return feed;
 const defaultOrigin=profile.shipping_policy==='supplier_direct'?'supplier':'shop';
 return {...feed,source_name:profile.name,items:feed.items.map(i=>{
  if(!i||typeof i!=='object')return i;
  return {...i,shipping_origin:profile.shipping_policy==='shop_only'?'shop':['shop','supplier'].includes(i.shipping_origin)?i.shipping_origin:defaultOrigin};
 })};
}
export function connectionLabel(profile,env){
 if(profile.connector==='ebay_api')return env.EBAY_CLIENT_ID&&env.EBAY_CLIENT_SECRET?'eBay new-parts preview configured (not verified)':'eBay credentials not configured';
 if(profile.connector==='authorized_feed')return env.INVENTORY_FEED_AUTHORIZED==='true'&&!!env.INVENTORY_FEED_URL&&env.INVENTORY_FEED_SOURCE_KEY===profile.source_key?'JSON feed configured (not verified)':'JSON feed not configured for this supplier';
 if(profile.connector==='manual_json')return 'Manual authorized JSON import';
 return 'Not connected';
}
