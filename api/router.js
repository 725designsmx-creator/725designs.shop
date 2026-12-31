import {handleBuildGarage} from '../lib/build-garage.mjs';
import {createClient} from '@supabase/supabase-js';
import {randomUUID,randomBytes,createHmac,timingSafeEqual,createCipheriv,createDecipheriv} from 'node:crypto';
export const config={api:{bodyParser:false}};
import {referenceEta,shippingAddress,rateAllowed} from '../lib/delivery.mjs';
const cats=['Engine','Transmission & Drivetrain','Suspension','Brakes','Electrical','Exhaust & Intake','Chassis & Body','Wheels & Tires','Custom Parts','Other'];
const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
const statuses=['new','contacted','completed','cancelled'];
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split(/=(.*)/s).slice(0,2)).filter(v=>v.length===2));
const cookie=(token,maxAge)=>'725_session='+encodeURIComponent(token)+'; Max-Age='+maxAge+'; Path=/; HttpOnly; Secure; SameSite=Strict';
const fail=(status,message)=>Object.assign(new Error(message),{status});
// An encrypted, short-lived signup-only cookie. Never accepted as a shop login session.
const signupCookie=(payload,age)=>'725_signup_flow='+payload+'; Max-Age='+age+'; Path=/api/router; HttpOnly; Secure; SameSite=Strict';
const signupKey=secret=>createHmac('sha256',secret).update('725-signup-flow-v1').digest();
function sealSignup(data,secret){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',signupKey(secret),iv);
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
}
function readSignup(req,secret){
 try{
  const raw=cookies(req)['725_signup_flow'];if(!raw||raw.length>4000)return null;
  const buf=Buffer.from(raw,'base64url');if(buf.length<29)return null;
  const decipher=createDecipheriv('aes-256-gcm',signupKey(secret),buf.subarray(0,12));
  decipher.setAuthTag(buf.subarray(12,28));const data=JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)),decipher.final()]).toString('utf8'));
  if(!Number.isFinite(data.exp)||data.exp<=Date.now()||!['code','password'].includes(data.stage))return null;
  return data;
 }catch{return null}
}
function setSignup(res,data,secret){res.setHeader('Set-Cookie',signupCookie(sealSignup(data,secret),Math.max(1,Math.ceil((data.exp-Date.now())/1000))));}

// Auth diagnostics contain no email addresses, passwords, OTPs, tokens, or raw error text.
const safeAuthCode=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v)?v:null;
function authDiag(reference,stage,error,flags={}){
 const status=Number(error?.status);
 console.info('[725-auth]',JSON.stringify({reference,stage,status:Number.isFinite(status)?status:null,code:safeAuthCode(error?.code),name:safeAuthCode(error?.name),...flags}));
}
const authTemporary=error=>!error?false: Number(error.status)>=500||Number(error.status)===0||error.name==='AuthRetryableFetchError'||error.name==='AuthUnknownError';
const withReference=(message,reference)=>message+' (Ref: '+reference+')';

const checked=result=>{if(result.error)throw Error(result.error.message);return result.data};
function productDetailText(value,max,label){
 if(typeof value!=='string'||value.length>max)throw fail(400,label+' must be text of up to '+max+' characters.');
 return value.trim();
}
function validateSpecifications(value){
 if(!Array.isArray(value)||value.length>30)throw fail(400,'Enter up to 30 product specifications.');
 const seen=new Set();
 return value.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw fail(400,'Invalid specification.');
  const label=productDetailText(row.label,80,'Specification name'),value=productDetailText(row.value,240,'Specification value'),key=label.toLowerCase().replace(/\s+/g,' ');
  if(!label||!value||seen.has(key))throw fail(400,'Give each specification a unique name and a value.');
  seen.add(key);return {label,value};
 });
}
function body(req){return typeof req.body==='string'?JSON.parse(req.body):req.body||{}}

const yearMin=1960,yearMax=()=>new Date().getFullYear()+1;
const uuidRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const normVehicle=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function vehicleFields(v){const type=String(v?.type||''),make=String(v?.make||'').trim(),model=String(v?.model||'').trim();if(!['Dirt bike','ATV'].includes(type)||!normVehicle(make)||make.length>50||!normVehicle(model)||model.length>80)throw fail(400,'Enter a valid vehicle type, make and model.');return {type,make,model}}
function vehicleYear(v){if(!Number.isInteger(v)||v<yearMin||v>yearMax())throw fail(400,'Enter a valid vehicle year.');return v}
function validateGarage(raw){if(!Array.isArray(raw?.vehicles)||raw.vehicles.length>15)throw fail(400,'Garage can hold up to 15 vehicles.');const seenIds=new Set(),seenVehicles=new Set();const vehicles=raw.vehicles.map(v=>{const id=String(v?.id||'');if(!uuidRx.test(id)||seenIds.has(id))throw fail(400,'Invalid garage vehicle.');seenIds.add(id);const f=vehicleFields(v),year=vehicleYear(v.year),key=[f.type,year,normVehicle(f.make),normVehicle(f.model)].join('|');if(seenVehicles.has(key))throw fail(400,'Vehicle already exists in your garage.');seenVehicles.add(key);return {id,...f,year}});const active=raw.active==null?null:String(raw.active);if(active!==null&&!seenIds.has(active))throw fail(400,'Selected vehicle is not in your garage.');return {vehicles,active}}
function validateFitment(raw){const mode=String(raw?.mode||'');if(!['unknown','universal','specific'].includes(mode)||!Array.isArray(raw.vehicles)||raw.vehicles.length>12)throw fail(400,'Invalid compatibility settings.');if(mode!=='specific'){if(raw.vehicles.length)throw fail(400,'Unexpected vehicle fitment rules.');return {mode,vehicles:[]}}if(!raw.vehicles.length)throw fail(400,'Add at least one confirmed vehicle.');return {mode,vehicles:raw.vehicles.map(v=>{const f=vehicleFields(v),yearFrom=vehicleYear(v.yearFrom),yearTo=vehicleYear(v.yearTo);if(yearFrom>yearTo)throw fail(400,'Fitment year range is reversed.');return {...f,yearFrom,yearTo}})}}

const oemVehicleKey=v=>[v.type,v.year,normVehicle(v.make),normVehicle(v.model)].join('|');
function oemText(v,max,label,required=false){if(typeof v!=='string'&&v!=null)throw fail(400,'Invalid '+label+'.');const s=String(v??'').trim();if(s.length>max||required&&!s)throw fail(400,'Enter a valid '+label+'.');return s}
function oemURL(v,label,local=false){const s=oemText(v,2000,label);if(!s)return '';if(local&&/^\/oem-diagrams\/[a-zA-Z0-9_./-]+\.(png|jpe?g|webp)$/i.test(s)&&!s.includes('..')&&!s.includes('//'))return s;try{const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||!u.hostname.includes('.'))throw Error();return u.href}catch{throw fail(400,label+' must use HTTPS'+(local?' or /oem-diagrams/...':'')+'.')}}
function validateOEMAssembly(x){
 if(!x||typeof x!=='object'||Array.isArray(x))throw fail(400,'Invalid assembly.');
 const v={...vehicleFields(x),year:vehicleYear(x.year)};
 const title=oemText(x.title,150,'assembly name',true),assembly_key=oemText(x.key,100,'assembly key',true);
 if(!/^[a-z0-9][a-z0-9_-]*$/.test(assembly_key))throw fail(400,'Assembly key must contain lowercase letters, numbers, hyphens or underscores only.');
 const source=oemText(x.source,150,'source/provider name',true),source_url=oemURL(x.source_url,'Source link'),diagram_url=oemURL(x.diagram_url,'Diagram URL',true);
 if(!diagram_url)throw fail(400,'A licensed diagram URL is required.');
 if(!Array.isArray(x.parts)||!x.parts.length||x.parts.length>250)throw fail(400,'Provide 1–250 parts for each assembly.');
 const parts=x.parts.map(p=>{
 if(!p||typeof p!=='object'||Array.isArray(p))throw fail(400,'Invalid part row.');
 const ref=oemText(p.ref,20,'reference number',true),number=oemText(p.number,80,'OEM part number',true),description=oemText(p.description,220,'part description',true),qty=p.qty==null?null:p.qty;
 if(qty!==null&&(!Number.isInteger(qty)||qty<1||qty>9999))throw fail(400,'Quantity must be a positive integer or null.');
 let x=p.x==null?null:p.x,y=p.y==null?null:p.y;
 if((x===null)!==(y===null)||x!==null&&(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>100||y<0||y>100))throw fail(400,'Hotspots need both x and y coordinates between 0 and 100, or both null.');
 const supplier_url=oemURL(p.supplier_url,'Supplier link'),supplier=oemText(p.supplier,80,'supplier name'),affiliate=p.affiliate===true;
 if((supplier_url&&!supplier)||(!supplier_url&&(supplier||affiliate)))throw fail(400,'Provide a supplier name and link together. Affiliate links require both.');
 return {ref,number,description,qty,x,y,supplier,supplier_url,affiliate};
 });
 return {...v,vehicle_key:oemVehicleKey(v),assembly_key,title,source,source_url,diagram_url,parts,updated_at:new Date().toISOString()};
}
const oemSummary='id,type,year,make,model,assembly_key,title,source,updated_at';
function publicOEMRow(r){return {id:r.id,type:r.type,year:r.year,make:r.make,model:r.model,key:r.assembly_key,title:r.title,source:r.source,source_url:r.source_url,diagram_url:r.diagram_url,parts:r.parts,updated_at:r.updated_at}}

const specialOrder=p=>p.fulfillment_type==='special_order';
const productLimit=p=>specialOrder(p)?0:Math.min(p.stock,100);
const publicProductFields='id,title,category,condition,fitment,description,cents,stock,status,photo,fitment_rules,created_at,fulfillment_type,order_limit,lead_time,part_number,shipping_type,shipping_eta,specifications,detailed_description,technical_advice';
const sourceFields='product_id,supplier_name,supplier_url,supplier_cost_cents,inbound_shipping_cents,sourcing_notes,pricing_mode,markup_percent,backup_suppliers';
async function fetchSources(db,ids){const result=[];for(let i=0;i<ids.length;i+=100)result.push(...checked(await db.from('product_sources').select(sourceFields).in('product_id',ids.slice(i,i+100))));return result}
const US_DESTINATIONS=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY OTHER'.split(' '));
function estimatedTax(subtotal,state){return state==='MA'?Math.round(subtotal*625/10000):null}
function publicListing(p){const {fulfillment_type,order_limit,stock,...rest}=p;return {...rest,stock:specialOrder(p)?null:stock,request_limit:productLimit(p)}}

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try {
 const chunks=[];let size=0;for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>6000000)throw fail(413,'Request too large.');chunks.push(b)}const raw=Buffer.concat(chunks);if(raw.length&&String(req.query.route)!=='checkout/webhook'){try{req.body=JSON.parse(raw.toString())}catch{throw fail(400,'Invalid JSON.')}}
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:publicKey,SUPABASE_SERVICE_ROLE_KEY:secret,OWNER_EMAIL:ownerEmail,OWNER_USER_ID:ownerId}=process.env;
 if(!url||!publicKey||!secret||!ownerEmail)throw fail(503,'Store configuration is incomplete.');
 const opts={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};
 const db=createClient(url,secret,opts),auth=createClient(url,publicKey,opts);
 let route=String(req.query.route||'').replace(/^\//,'');
 if(route==='router')route='';
 if(/^(?:oem|admin\/oem|inventory-agent|suppliers)(?:\/|$)/.test(route))throw fail(410,'This feature has been retired.');
 const method=req.method;
 const origin=req.headers.origin;
 if(method!=='GET'&&origin&&new URL(origin).host!==req.headers.host)throw fail(403,'Invalid origin.');
 const isOwner=u=>!!u&&!!ownerId&&u.id===ownerId&&u.email?.toLowerCase()===ownerEmail.toLowerCase()&&!!u.email_confirmed_at;
 const token=cookies(req)['725_session'];let user=null;
 if(token){try{const {data:{user:verified},error}=await auth.auth.getUser(decodeURIComponent(token));if(!error&&verified?.email_confirmed_at)user=verified}catch{}}
 const owner=isOwner(user);
 const account=u=>({signedIn:!!u,owner:isOwner(u),email:u?.email||null,accountId:u?.id||null});
 const needOwner=()=>{if(!owner)throw fail(403,'Owner login required.')};
 if(route==='admin/build-garage'){needOwner();return await handleBuildGarage({req,res,db,user,method,body:body(req)});}
 // Customer builds are scoped to the verified session, never an ID supplied in a request body.
 if(route==='account/build-garage'){
  if(!user)throw fail(401,'Sign in to access your build garage.');
  // Reject stale tabs after an account switch. File URLs use the verified session plus scoped file ID.
  if(!(method==='GET'&&req.query.file)&&req.headers['x-garage-account']!==user.id)throw fail(403,'Your garage session changed. Reopen your build garage.');
  return await handleBuildGarage({req,res,db,user,method,body:body(req)});
 }
 if(route==='checkout/session'&&method==='POST'){
 const key=process.env.STRIPE_SECRET_KEY;if(!key?.startsWith('sk_test_'))throw fail(503,'Sandbox checkout is not configured.');
 const shipping=process.env.CHECKOUT_TEST_SHIPPING_CENTS;if(!/^\d+$/.test(shipping||'')||Number(shipping)>100000)throw fail(503,'Configure the sandbox shipping rate first.');
 const x=body(req),email=clean(x.email,254);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!Array.isArray(x.items)||!x.items.length||x.items.length>30)throw fail(400,'Enter a valid email and cart.');
 const counts=new Map();for(const i of x.items){if(!uuidRx.test(i.id)||!Number.isInteger(i.quantity)||i.quantity<1||i.quantity>100)throw fail(400,'Invalid cart item.');counts.set(i.id,(counts.get(i.id)||0)+i.quantity)}
 const f=new URLSearchParams({mode:'payment',customer_email:email,success_url:'https://www.725designs.shop/?checkout=success#cart',cancel_url:'https://www.725designs.shop/#cart','automatic_tax[enabled]':'true','shipping_address_collection[allowed_countries][0]':'US','metadata[order_id]':randomUUID(),'shipping_options[0][shipping_rate_data][type]':'fixed_amount','shipping_options[0][shipping_rate_data][display_name]':'Sandbox standard shipping','shipping_options[0][shipping_rate_data][fixed_amount][amount]':shipping,'shipping_options[0][shipping_rate_data][fixed_amount][currency]':'usd'});
 let n=0;for(const [id,quantity] of counts){const p=checked(await db.from('products').select(publicProductFields).eq('id',id).maybeSingle());if(!p||p.status!=='active'||specialOrder(p)||quantity>productLimit(p)||p.cents<1)throw fail(409,'Part unavailable or quantity exceeds limit.');if(p.condition==='Used'&&!x.asIs)throw fail(400,'Accept used part terms.');const k='line_items['+n+++']';f.set(k+'[quantity]',quantity);f.set(k+'[price_data][currency]','usd');f.set(k+'[price_data][unit_amount]',p.cents);f.set(k+'[price_data][tax_behavior]','exclusive');f.set(k+'[price_data][product_data][name]',p.title);f.set(k+'[price_data][product_data][tax_code]','txcd_99999999');f.set(k+'[price_data][product_data][metadata][part_id]',id);}
 const result=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/x-www-form-urlencoded'},body:f});const s=await result.json();if(!result.ok){console.error('Stripe checkout',s.error?.code,s.error?.message);throw fail(502,'Stripe checkout could not start. Check Stripe logs.');}return res.json({url:s.url});
 }
 if(route==='checkout/webhook'&&method==='POST'){
 const key=process.env.STRIPE_SECRET_KEY,secret=process.env.STRIPE_WEBHOOK_SECRET;if(!key?.startsWith('sk_test_')||!secret)throw fail(503,'Sandbox webhook not configured.');
 const parts=String(req.headers['stripe-signature']||'').split(',').map(s=>s.split('=')),t=parts.find(p=>p[0]==='t')?.[1];if(!/^\d+$/.test(t||'')||Math.abs(Date.now()/1000-Number(t))>300)throw fail(400,'Invalid webhook timestamp.');const expected=createHmac('sha256',secret).update(t+'.').update(raw).digest();if(!parts.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/i.test(v)&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw fail(400,'Invalid webhook signature.');
 const event=JSON.parse(raw.toString());if(event.livemode||!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))return res.json({ok:true});const s=event.data.object;if(s.payment_status!=='paid')return res.json({ok:true});const id=s.metadata?.order_id;if(!uuidRx.test(id||''))return res.json({ok:true});
 const response=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(s.id)+'/line_items?limit=100&expand%5B%5D=data.price.product',{headers:{Authorization:'Bearer '+key}});if(!response.ok)throw fail(502,'Stripe line items unavailable.');const lines=await response.json();const items=[];for(const l of lines.data){const pid=l.price.product.metadata.part_id;const p=checked(await db.from('products').select(publicProductFields).eq('id',pid).maybeSingle());const src=(await fetchSources(db,[pid]))[0];items.push({id:pid,title:l.description,cents:l.price.unit_amount,quantity:l.quantity,condition:p?.condition||'',fulfillment_type:p?.fulfillment_type||'in_stock',part_number:p?.part_number||'',source_at_request:src?.supplier_url||''});}
 const customer=s.customer_details||{},shipping=s.collected_information?.shipping_details||s.shipping_details||{},a=shipping.address||customer.address||{};const result=await db.from('requests').insert({id,kind:'purchase',name:shipping.name||customer.name||'Sandbox customer',email:customer.email||s.customer_email||'',phone:customer.phone||'',details:'SANDBOX PAID — DO NOT FULFILL. Stripe session '+s.id+'; shipping cents '+(s.total_details?.amount_shipping||0)+'; total paid cents '+s.amount_total,items,total:s.amount_subtotal,shipping_state:a.state||'',shipping_zip:a.postal_code||'',estimated_tax_cents:s.total_details?.amount_tax||0,shipping_address:{address1:a.line1||'',address2:a.line2||'',city:a.city||'',state:a.state||'',zip:a.postal_code||'',country:a.country||'US',method:'ship'}});if(result.error&&result.error.code!=='23505')throw Error(result.error.message);return res.json({ok:true});
 }
 if(route==='me'&&method==='GET')return res.json(account(user));
 if(route==='account/garage'&&(method==='GET'||method==='POST')){
 if(!user)throw fail(401,'Sign in to access your account garage.');
 if(method==='GET'){const row=checked(await db.from('customer_garages').select('state').eq('user_id',user.id).maybeSingle());return res.json(row?.state||{vehicles:[],active:null})}
 const state=validateGarage(body(req));checked(await db.from('customer_garages').upsert({user_id:user.id,state,updated_at:new Date().toISOString()},{onConflict:'user_id'}));return res.json(state);
 }
 if(route==='account/forgot-password'&&method==='POST'){
 const x=body(req),email=clean(x.email,254).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Enter a valid email address.');
 // Supabase sends the recovery OTP using the configured Reset Password email template.
 const {error}=await auth.auth.resetPasswordForEmail(email);
 authDiag(randomUUID().slice(0,8),'recovery_request_finished',error,{accepted:!error});
 // Always return the same response, irrespective of whether the account exists.
 return res.json({ok:true});
 }
 if(route==='account/reset-password'&&method==='POST'){
 const reference=randomUUID().slice(0,8);
 const x=body(req),email=clean(x.email,254).toLowerCase(),token=String(x.code||'').trim(),password=String(x.password||'');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{6}$/.test(token))throw fail(400,'Enter your email and six-digit recovery code.');
 if(password.length<8||password.length>128)throw fail(400,'Choose a password of 8–128 characters.');
 // The recovery OTP must be verified by Supabase before any password update.
 // Request-local client: no service role credential and no recovery token is sent to the browser.
 const recover=createClient(url,publicKey,opts);
 authDiag(reference,'recovery_verify_started',null);
 const {data:recovery,error:verifyError}=await recover.auth.verifyOtp({email,token,type:'recovery'});
 authDiag(reference,'recovery_verify_finished',verifyError,{hasSession:!!recovery?.session,hasUser:!!recovery?.user,confirmed:!!recovery?.user?.email_confirmed_at});
 if(verifyError){
  if(authTemporary(verifyError))throw fail(503,withReference('The password recovery service could not be reached. Please try again shortly.',reference));
  if(Number(verifyError.status)===429)throw fail(429,withReference('Too many verification attempts. Wait before requesting a fresh code.',reference));
  throw fail(401,withReference('The recovery code was rejected. Request one new code and use the most recent email.',reference));
 }
 // verifyOtp already verifies the email and returns the authenticated recovery session.
 // Check both returned user objects. Avoid a second getUser HTTP request that could
 // fail after the one-time code has been consumed.
 const verified=recovery?.user,sessionUser=recovery?.session?.user;
 if(!recovery?.session?.access_token||!verified?.id||!sessionUser?.id||verified.id!==sessionUser.id||verified.email?.toLowerCase()!==email||sessionUser.email?.toLowerCase()!==email||!verified.email_confirmed_at){
  authDiag(reference,'recovery_session_rejected',null,{sameUser:!!verified?.id&&verified.id===sessionUser?.id,emailMatches:verified?.email?.toLowerCase()===email,confirmed:!!verified?.email_confirmed_at});
  throw fail(401,withReference('The code did not establish a verified recovery session. Contact the store owner if this continues.',reference));
 }
 const {error:updateError}=await recover.auth.updateUser({password});
 authDiag(reference,'recovery_update_finished',updateError,{updated:!updateError});
 if(updateError){
  try{await recover.auth.signOut({scope:'local'})}catch{}
  if(updateError.code==='same_password')throw fail(400,withReference('Choose a new password different from the old one. Request a fresh code before retrying.',reference));
  if(updateError.code==='weak_password')throw fail(400,withReference('Choose a stronger password. Request a fresh code before retrying.',reference));
  throw fail(authTemporary(updateError)?503:400,withReference('The code was verified, but Supabase could not update the password. Request a fresh code before retrying.',reference));
 }
 try{await recover.auth.signOut({scope:'global'})}catch{}
 res.setHeader('Set-Cookie',[cookie('',0),'725_owner=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',signupCookie('',0)]);
 return res.json({ok:true});
 }
 if(route==='account/signup'&&method==='POST'){
 const email=clean(body(req).email,254).toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Enter a valid email address.');
 // Supabase password signup uses a unique server-generated placeholder. The customer
 // chooses their own password only after verifying the email. Never return the placeholder.
 let pendingId=null;
 if(email!==ownerEmail.toLowerCase()){
  const {data,error}=await auth.auth.signUp({email,password:randomBytes(32).toString('base64url')+'aA1!'});
  if(data?.session){try{await auth.auth.signOut({scope:'local'})}catch{}throw fail(503,'Account verification is not configured. Please contact 725 Designs.');}
  if(error){
   if(Number(error.status)===429)throw fail(429,'Too many requests. Please wait and try again.');
   if(authTemporary(error))throw fail(503,'Account service unavailable. Try again shortly.');
   if(error.code==='signup_disabled')throw fail(400,'Account creation is temporarily unavailable.');
   if(!['user_already_exists','email_exists'].includes(error.code))throw fail(400,'Unable to send a confirmation code. Try again shortly.');
  }
  const u=data?.user;
  // Confirmed accounts may return an obfuscated user; never grant them signup password setup.
  if(!error&&u?.id&&u.id!==ownerId&&!u.email_confirmed_at&&u.email?.toLowerCase()===email&&Array.isArray(u.identities)&&u.identities.length>0)pendingId=u.id;
 }
 setSignup(res,{stage:'code',email,id:pendingId,exp:Date.now()+15*60*1000},secret);
 return res.json({ok:true});
 }
 if(route==='account/signup/resend'&&method==='POST'){
 const email=clean(body(req).email,254).toLowerCase(),flow=readSignup(req,secret);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fail(400,'Enter a valid email address.');
 if(!flow||flow.stage!=='code'||flow.email!==email)throw fail(401,'Start signup again to request a fresh code.');
 if(flow.id&&email!==ownerEmail.toLowerCase()&&flow.id!==ownerId){
  const {error}=await auth.auth.resend({type:'signup',email});
  authDiag(randomUUID().slice(0,8),'signup_resend_finished',error,{accepted:!error});
  if(authTemporary(error))throw fail(503,'Email service temporarily unavailable. Try again shortly.');
  if(Number(error?.status)===429)throw fail(429,'Please wait before requesting another code.');
 }
 setSignup(res,{...flow,exp:Date.now()+15*60*1000},secret);
 return res.json({ok:true});
 }
 if(route==='account/signup/verify'&&method==='POST'){
 const x=body(req),email=clean(x.email,254).toLowerCase(),token=String(x.code||'').trim(),reference=randomUUID().slice(0,8);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{6}$/.test(token))throw fail(400,'Enter your email and six-digit confirmation code.');
 const flow=readSignup(req,secret);
 if(!flow||flow.stage!=='code'||flow.email!==email)throw fail(401,'Start signup again and use the newest confirmation code.');
 if(!flow.id||flow.id===ownerId||email===ownerEmail.toLowerCase())throw fail(401,'Invalid or expired confirmation code.');
 const verify=createClient(url,publicKey,opts);
 const {data,error}=await verify.auth.verifyOtp({email,token,type:'email'});
 authDiag(reference,'signup_verify_finished',error,{hasSession:!!data?.session,confirmed:!!data?.user?.email_confirmed_at});
 if(error){
  if(authTemporary(error))throw fail(503,'Verification service unavailable. Try again shortly.');
  if(Number(error.status)===429)throw fail(429,'Too many attempts. Wait before trying again.');
  throw fail(401,'Invalid or expired confirmation code. Use the newest code or request another.');
 }
 const u=data?.user,su=data?.session?.user;
 const valid=!!data?.session?.access_token&&!!data?.session?.refresh_token&&u?.id===flow.id&&u.id===su?.id&&u.email?.toLowerCase()===email&&su.email?.toLowerCase()===email&&!!u.email_confirmed_at;
 if(!valid){if(data?.session){try{await verify.auth.signOut({scope:'local'})}catch{}}throw fail(401,'Could not confirm the account. Request a new code.');}
 // Keep only the verification session refresh credential, encrypted in an HttpOnly
 // setup cookie. It cannot authenticate any ordinary store or Build Garage route.
 setSignup(res,{stage:'password',id:u.id,email,refresh:data.session.refresh_token,exp:Date.now()+10*60*1000},secret);
 return res.json({ok:true});
 }
 if(route==='account/signup/status'&&method==='GET'){
 const flow=readSignup(req,secret);
 return res.json(flow?{stage:flow.stage,email:flow.email}:{stage:null});
 }
 if(route==='account/signup/password'&&method==='POST'){
 const flow=readSignup(req,secret),password=String(body(req).password||'');
 if(password.length<8||password.length>128)throw fail(400,'Choose a password of 8–128 characters.');
 if(!flow||flow.stage!=='password'||!flow.refresh||!flow.id||flow.id===ownerId||flow.email===ownerEmail.toLowerCase())throw fail(401,'Your password setup expired. Use Forgot password to finish setting your password.');
 const setup=createClient(url,publicKey,opts);
 // Refresh rotates the verified signup session's credential and authenticates the user.
 const {data,error}=await setup.auth.refreshSession({refresh_token:flow.refresh});
 if(error){
  if(authTemporary(error))throw fail(503,'Password setup temporarily unavailable. Try again shortly.');
  if(Number(error.status)===429)throw fail(429,'Please wait before trying again.');
  res.setHeader('Set-Cookie',signupCookie('',0));throw fail(401,'Your password setup expired. Use Forgot password to finish setting your password.');
 }
 const u=data?.user,su=data?.session?.user;
 if(!data?.session?.refresh_token||!data?.session?.access_token||u?.id!==flow.id||su?.id!==flow.id||u.email?.toLowerCase()!==flow.email||su.email?.toLowerCase()!==flow.email||!u.email_confirmed_at){
  if(data?.session){try{await setup.auth.signOut({scope:'local'})}catch{}}
  res.setHeader('Set-Cookie',signupCookie('',0));throw fail(401,'Your password setup could not be verified. Use Forgot password.');
 }
 // Preserve the rotated, still time-limited setup credential if a password is rejected.
 setSignup(res,{...flow,refresh:data.session.refresh_token},secret);
 const {error:updateError}=await setup.auth.updateUser({password});
 if(updateError){
  if(authTemporary(updateError))throw fail(503,'Could not save your password. Try again shortly.');
  if(updateError.code==='weak_password')throw fail(400,'Choose a stronger password.');
  if(updateError.code==='same_password')throw fail(400,'Choose a different password.');
  throw fail(400,'Could not set your password. Try another password or use Forgot password.');
 }
 // Revoke the signup-only session and clear the setup cookie. Normal login still uses a password.
 try{await setup.auth.signOut({scope:'local'})}catch{}
 res.setHeader('Set-Cookie',signupCookie('',0));
 return res.json({ok:true});
 }
 if((route==='account/login'||route==='owner/login')&&method==='POST'){
 const reference=randomUUID().slice(0,8);
 const x=body(req),email=clean(x.email,254).toLowerCase(),password=String(x.password||'');
 if(!email||!password||password.length>128)throw fail(400,'Enter your email and password.');
 authDiag(reference,'login_started',null);
 const {data,error}=await auth.auth.signInWithPassword({email,password});
 authDiag(reference,'login_finished',error,{hasSession:!!data?.session,confirmed:!!data?.user?.email_confirmed_at,owner:isOwner(data?.user)});
 if(error||!data?.session||!data?.user?.email_confirmed_at){
  if(authTemporary(error))throw fail(503,withReference('The sign-in service could not be reached. Try again shortly.',reference));
  if(Number(error?.status)===429)throw fail(429,withReference('Too many sign-in attempts. Please wait before trying again.',reference));
  throw fail(401,withReference('Invalid email or password, or email not confirmed.',reference));
 }
 if(route==='owner/login'&&!isOwner(data.user))throw fail(403,'Owner access is not available for this account.');
 res.setHeader('Set-Cookie',[cookie(data.session.access_token,data.session.expires_in),signupCookie('',0)]);return res.json(account(data.user));
 }
 if((route==='account/logout'||route==='owner/logout')&&method==='POST'){res.setHeader('Set-Cookie',[cookie('',0),'725_owner=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict',signupCookie('',0)]);return res.json({ok:true})}
 if(route==='products'&&method==='GET'){
 const admin=owner&&req.query.admin==='1';
 let q=db.from('products').select(publicProductFields).order('created_at',{ascending:false});
 if(!admin)q=q.eq('status','active').eq('fulfillment_type','in_stock').gt('stock',0);
 const rows=checked(await q);
 if(!admin)return res.json(rows.map(publicListing));
 const ids=rows.filter(specialOrder).map(p=>p.id);
 const sources=await fetchSources(db,ids);
 const byId=new Map(sources.map(x=>[x.product_id,x]));
 return res.json(rows.map(p=>({...p,source:byId.get(p.id)||null})));
 }
 if(route==='shipping/eta'&&method==='POST'){
 const x=body(req),rawZip=String(x.zip||'').trim(),zip=rawZip.slice(0,5),ids=Array.isArray(x.ids)?[...new Set(x.ids)]:[];
 if(!/^\d{5}(?:-\d{4})?$/.test(rawZip)||!ids.length||ids.length>8||ids.some(id=>typeof id!=='string'||!uuidRx.test(id)))throw fail(400,'Enter a valid US ZIP and up to eight products.');
 if(!rateAllowed(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown'))throw fail(429,'Please wait before checking delivery again.');
 const rows=checked(await db.from('products').select('id,title,status,shipping_eta').in('id',ids).eq('status','active').eq('fulfillment_type','in_stock').gt('stock',0));
 const results=rows.map(p=>({id:p.id,...(referenceEta(p.shipping_eta,zip)||{kind:'confirm'})}));
 return res.json({results});
 }
 if(route==='admin/photo'&&method==='POST'){
 needOwner();const x=body(req);const mime=clean(x.mime),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'}[mime];
 if(!ext||typeof x.base64!=='string'||x.base64.length>5100000)throw fail(400,'Choose a JPG, PNG, WebP or AVIF under 3.7 MB.');
 const bytes=Buffer.from(x.base64,'base64');if(bytes.length>3700000||!bytes.length)throw fail(400,'Invalid photo size.');
 const key=randomUUID()+'.'+ext;checked(await db.storage.from('parts').upload(key,bytes,{contentType:mime,upsert:false}));
 const {data}=db.storage.from('parts').getPublicUrl(key);return res.json({photo:data.publicUrl});
 }
 if(route==='admin/products'&&method==='POST'){
 needOwner();const x=body(req),title=clean(x.title,100),category=clean(x.category),condition=clean(x.condition),fitment=clean(x.fitment,200),description=clean(x.description,3000),cents=Number(x.cents),stock=Number(x.stock),status=clean(x.status),id=clean(x.id)||randomUUID(),photo=clean(x.photo,2000);
 if(!title||!cats.includes(category)||!['New','Used'].includes(condition)||!Number.isInteger(stock)||stock<0||stock>10000||!['active','draft','sold'].includes(status)||condition==='Used'&&stock>1)throw fail(400,'Check listing fields; used parts must be listed individually.');
 if(photo&&!photo.startsWith(url.replace(/\/$/,'')+'/storage/v1/object/public/parts/'))throw fail(400,'Invalid photo URL.');
 if(x.fulfillment_type&&x.fulfillment_type!=='in_stock')throw fail(400,'Only your own in-stock inventory can be listed.');
 if(!uuidRx.test(id))throw fail(400,'Invalid listing ID.');
 const fulfillment_type='in_stock',order_limit=1,lead_time='',part_number=clean(x.part_number,100);
 const source=null,sellingCents=cents;
 if(!Number.isInteger(sellingCents)||sellingCents<0||sellingCents>100000000)throw fail(400,'Enter a valid selling price.');
 const shipping_type=clean(x.shipping_type,80),shipping_eta=clean(x.shipping_eta,160);
 const payload={id,title,category,condition,fitment,description,cents:sellingCents,stock,status,photo:photo||null,fulfillment_type,order_limit,lead_time,part_number,shipping_type,shipping_eta};
 if(Object.hasOwn(x,'fitment_rules'))payload.fitment_rules=validateFitment(x.fitment_rules);
 if(Object.hasOwn(x,'specifications'))payload.specifications=validateSpecifications(x.specifications);
 if(Object.hasOwn(x,'detailed_description'))payload.detailed_description=productDetailText(x.detailed_description,12000,'Detailed description');
 if(Object.hasOwn(x,'technical_advice'))payload.technical_advice=productDetailText(x.technical_advice,12000,'Technical advice');
 checked(await db.rpc('save_725_product_details',{product_data:payload,source_data:source}));return res.json({id});
 }
 if(route==='admin/products/delete'&&method==='POST'){
 needOwner();const id=clean(body(req).id,64);
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))throw fail(400,'Invalid listing.');
 const modelResult=await db.from('product_models').select('object_path').eq('product_id',id).maybeSingle();
 // Model feature is optional; missing table is safe because there is no attachment to cascade.
 if(modelResult.error&&!['42P01','PGRST205'].includes(modelResult.error.code))throw Error(modelResult.error.message);
 const model=modelResult.error?null:modelResult.data;
 // The model table has ON DELETE CASCADE. Keep purchase/service request snapshots intact.
 const deleted=checked(await db.from('products').delete().eq('id',id).select('id').maybeSingle());
 if(!deleted)throw fail(404,'Listing no longer exists.');
 let warning;
 if(model?.object_path){try{const result=await db.storage.from('product-models').remove([model.object_path]);if(result.error)throw Error(result.error.message)}catch(e){console.warn('Deleted listing model cleanup failed:',e.message);warning='The old STL file could not be removed from storage.'}}
 // Do not remove photo objects: other listings or historical material may use them.
 return res.json({ok:true,...(warning?{warning}:{})});
 }
 if(route==='requests'&&method==='POST'){
 const x=body(req),kind=clean(x.kind),name=clean(x.name,100),email=clean(x.email,200),phone=clean(x.phone,60),details=clean(x.details,3000);
 if(!name||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!['purchase','service'].includes(kind))throw fail(400,'Provide a name and valid email.');
 const items=[];let total=0;
 if(kind==='purchase'){
 if(!Array.isArray(x.items)||!x.items.length||x.items.length>30)throw fail(400,'Your cart is empty or too large.');
 const counts=new Map();for(const i of x.items){const key=clean(i.id),q=Number(i.quantity);if(!Number.isInteger(q)||q<1||q>100)throw fail(400,'Invalid quantity.');counts.set(key,(counts.get(key)||0)+q)}
 for(const [id,quantity] of counts){const p=checked(await db.from('products').select('*').eq('id',id).maybeSingle());if(!p||p.status!=='active'||specialOrder(p)||!Number.isInteger(quantity)||quantity>productLimit(p))throw fail(409,'One or more parts are unavailable or exceed the request quantity limit.');if(specialOrder(p)&&x.availabilityAcknowledged!==true&&x.specialOrderAcknowledged!==true)throw fail(400,'Please acknowledge that availability and delivery estimates will be confirmed before payment.');if(p.condition==='Used'&&!x.asIs)throw fail(400,'Please acknowledge the used-part as-is terms.');items.push({id:p.id,title:p.title,condition:p.condition,cents:p.cents,quantity,fulfillment_type:p.fulfillment_type||'in_stock',lead_time:specialOrder(p)?p.lead_time:'',part_number:p.part_number||'',shipping_type:p.shipping_type||'',shipping_eta:p.shipping_eta||''});total+=p.cents*quantity;}
 }else if(!details)throw fail(400,'Enter your service and vehicle details.');
 let shipping_state='',shipping_zip='',estimated_tax_cents=null,shipping_address=null;
 if(kind==='purchase'){
 shipping_state=clean(x.shipping_state,10).toUpperCase();shipping_zip=clean(x.shipping_zip,20);
 if(shipping_state&&!US_DESTINATIONS.has(shipping_state))throw fail(400,'Choose a valid shipping destination.');
 if(shipping_zip&&shipping_state&&shipping_state!=='OTHER'&&!/^\d{5}(?:-\d{4})?$/.test(shipping_zip))throw fail(400,'Enter a valid US shipping ZIP code.');
 estimated_tax_cents=estimatedTax(total,shipping_state);
 if(x.delivery_method)try{shipping_address=shippingAddress(x,shipping_state,shipping_zip)}catch(e){throw fail(400,e.message)}
 // Snapshot only the owner-entered link, never a seller account or raw API payload.
 const savedSources=await fetchSources(db,items.filter(i=>i.fulfillment_type==='special_order').map(i=>i.id));
 const sourceMap=new Map(savedSources.map(s=>[s.product_id,s]));
 for(const i of items){const src=sourceMap.get(i.id);if(src?.supplier_url)i.source_at_request=src.supplier_url;}
 }
 const id=randomUUID();checked(await db.from('requests').insert({id,kind,name,email,phone,details,items,total,shipping_state,shipping_zip,estimated_tax_cents,shipping_address}));return res.status(201).json({id});
 }
  if(route==='oem/assemblies'&&method==='GET'){
  const v={...vehicleFields({type:req.query.type,make:req.query.make,model:req.query.model}),year:vehicleYear(Number(req.query.year))};
  const rows=checked(await db.from('oem_assemblies').select(oemSummary).eq('vehicle_key',oemVehicleKey(v)).order('title',{ascending:true}).limit(500));
  return res.json(rows);
 }
 if(route==='oem/assembly'&&method==='GET'){
  const id=clean(req.query.id,64);if(!uuidRx.test(id))throw fail(400,'Invalid assembly ID.');
  const r=checked(await db.from('oem_assemblies').select('*').eq('id',id).maybeSingle());if(!r)throw fail(404,'Assembly not found.');
  return res.json(publicOEMRow(r));
 }
 if(route==='admin/oem'&&method==='GET'){
  needOwner();const rows=checked(await db.from('oem_assemblies').select(oemSummary).order('updated_at',{ascending:false}).limit(500));return res.json(rows);
 }
 if(route==='admin/oem'&&method==='POST'){
  needOwner();const x=body(req);if(x.rights!==true)throw fail(400,'Confirm publication rights before importing.');
  if(!Array.isArray(x.assemblies)||!x.assemblies.length||x.assemblies.length>20||JSON.stringify(x).length>2500000)throw fail(400,'Import 1–20 assemblies and keep each batch under 2.5 MB.');
  const rows=x.assemblies.map(validateOEMAssembly),keys=new Set();
  for(const r of rows){const k=r.vehicle_key+'|'+r.assembly_key;if(keys.has(k))throw fail(400,'Duplicate vehicle/assembly key in import.');keys.add(k)}
  checked(await db.from('oem_assemblies').upsert(rows,{onConflict:'vehicle_key,assembly_key'}));return res.json({ok:true,count:rows.length});
 }
 if(route==='admin/oem/delete'&&method==='POST'){
  needOwner();const id=clean(body(req).id,64);if(!uuidRx.test(id))throw fail(400,'Invalid assembly ID.');
  checked(await db.from('oem_assemblies').delete().eq('id',id));return res.json({ok:true});
 }

 if(route==='admin/projects'&&(method==='GET'||method==='POST')){
  needOwner();
  if(method==='GET'){
   const rows=checked(await db.from('shop_projects').select('*').order('updated_at',{ascending:false}));
   return res.json(rows);
  }
  const x=body(req),id=clean(x.id,64),title=clean(x.title,150),customer_name=clean(x.customer_name,100),customer_email=clean(x.customer_email,254).toLowerCase(),customer_phone=clean(x.customer_phone,60),vehicle=clean(x.vehicle,150),category=clean(x.category,60),status=clean(x.status,40),due_date=clean(x.due_date,20)||null,source_request_id=clean(x.source_request_id,64)||null;
  const validStatuses=['new','awaiting_approval','scheduled','in_progress','waiting_parts','completed','cancelled','archived'];
  const validCategories=['Repair / service','Engine rebuild','Custom fabrication','3D design / printing','Parts order','Other'];
  if(!title||!customer_name)throw fail(400,'Enter a project name and customer name.');
  if(customer_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer_email))throw fail(400,'Enter a valid customer email.');
  if(!validStatuses.includes(status)||!validCategories.includes(category))throw fail(400,'Choose a valid status and job type.');
  if(id&&!uuidRx.test(id)||source_request_id&&!uuidRx.test(source_request_id))throw fail(400,'Invalid project or request ID.');
  if(due_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(due_date)||due_date<'1900-01-01'||due_date>'2200-12-31'||!Number.isFinite(Date.parse(due_date))||new Date(due_date).toISOString().slice(0,10)!==due_date))throw fail(400,'Enter a valid target date.');
  const estimate_cents=x.estimate_cents==null?null:x.estimate_cents;
  if(estimate_cents!==null&&(!Number.isSafeInteger(estimate_cents)||estimate_cents<0||estimate_cents>100000000))throw fail(400,'Enter a valid estimate.');
  const payload={title,customer_name,customer_email,customer_phone,vehicle,category,status,due_date,estimate_cents,description:clean(x.description,5000),notes:clean(x.notes,5000),source_request_id,updated_at:new Date().toISOString()};
  if(source_request_id){const request=checked(await db.from('requests').select('id').eq('id',source_request_id).maybeSingle());if(!request)throw fail(400,'The original request no longer exists.');}
  const result=id?await db.from('shop_projects').update(payload).eq('id',id).select('*').maybeSingle():await db.from('shop_projects').insert(payload).select('*').single();
  if(result.error?.code==='23505')throw fail(409,'A project already exists for this request. Find it in the Projects list.');
  const project=checked(result);if(!project)throw fail(404,'Project not found.');
  return res.status(id?200:201).json(project);
 }
 if(route==='admin/requests'&&method==='GET'){needOwner();const data=checked(await db.from('requests').select('*').order('created_at',{ascending:false}));const ids=[...new Set(data.flatMap(r=>Array.isArray(r.items)?r.items.filter(i=>i.fulfillment_type==='special_order').map(i=>i.id).filter(id=>uuidRx.test(id)):[]))];const sources=await fetchSources(db,ids);const lookup=new Map(sources.map(x=>[x.product_id,x]));return res.json(data.map(r=>({...r,items:JSON.stringify(Array.isArray(r.items)?r.items.map(i=>({...i,...(i.fulfillment_type==='special_order'?{current_source:lookup.get(i.id)||null}:{})})):r.items)})))}
 if(route==='admin/requests'&&method==='POST'){needOwner();const x=body(req);if(!statuses.includes(x.status))throw fail(400,'Invalid status.');checked(await db.from('requests').update({status:x.status}).eq('id',clean(x.id)));return res.json({ok:true})}
 throw fail(404,'Not found.');
 }catch(err){console.error(err.status||500,err.message);return res.status(err.status||500).json({error:err.status?err.message:'Something went wrong. Please try again.'})}
}
