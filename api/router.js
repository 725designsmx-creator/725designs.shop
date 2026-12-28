import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
const cats=['Engine','Transmission & Drivetrain','Suspension','Brakes','Electrical','Exhaust & Intake','Chassis & Body','Wheels & Tires','Custom Parts','Other'];
const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
const statuses=['new','contacted','completed','cancelled'];
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split(/=(.*)/s).slice(0,2)).filter(v=>v.length===2));
const cookie=(token,maxAge)=>'725_session='+encodeURIComponent(token)+'; Max-Age='+maxAge+'; Path=/; HttpOnly; Secure; SameSite=Strict';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const checked=result=>{if(result.error)throw Error(result.error.message);return result.data};
function body(req){return typeof req.body==='string'?JSON.parse(req.body):req.body||{}}

const yearMin=1960,yearMax=()=>new Date().getFullYear()+1;
const uuidRx=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const normVehicle=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
function vehicleFields(v){const type=String(v?.type||''),make=String(v?.make||'').trim(),model=String(v?.model||'').trim();if(!['Dirt bike','ATV'].includes(type)||!normVehicle(make)||make.length>50||!normVehicle(model)||model.length>80)throw fail(400,'Enter a valid vehicle type, make and model.');return {type,make,model}}
function vehicleYear(v){if(!Number.isInteger(v)||v<yearMin||v>yearMax())throw fail(400,'Enter a valid vehicle year.');return v}
function validateGarage(raw){if(!Array.isArray(raw?.vehicles)||raw.vehicles.length>15)throw fail(400,'Garage can hold up to 15 vehicles.');const seenIds=new Set(),seenVehicles=new Set();const vehicles=raw.vehicles.map(v=>{const id=String(v?.id||'');if(!uuidRx.test(id)||seenIds.has(id))throw fail(400,'Invalid garage vehicle.');seenIds.add(id);const f=vehicleFields(v),year=vehicleYear(v.year),key=[f.type,year,normVehicle(f.make),normVehicle(f.model)].join('|');if(seenVehicles.has(key))throw fail(400,'Vehicle already exists in your garage.');seenVehicles.add(key);return {id,...f,year}});const active=raw.active==null?null:String(raw.active);if(active!==null&&!seenIds.has(active))throw fail(400,'Selected vehicle is not in your garage.');return {vehicles,active}}
function validateFitment(raw){const mode=String(raw?.mode||'');if(!['unknown','universal','specific'].includes(mode)||!Array.isArray(raw.vehicles)||raw.vehicles.length>12)throw fail(400,'Invalid compatibility settings.');if(mode!=='specific'){if(raw.vehicles.length)throw fail(400,'Unexpected vehicle fitment rules.');return {mode,vehicles:[]}}if(!raw.vehicles.length)throw fail(400,'Add at least one confirmed vehicle.');return {mode,vehicles:raw.vehicles.map(v=>{const f=vehicleFields(v),yearFrom=vehicleYear(v.yearFrom),yearTo=vehicleYear(v.yearTo);if(yearFrom>yearTo)throw fail(400,'Fitment year range is reversed.');return {...f,yearFrom,yearTo}})}}

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try {
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:publicKey,SUPABASE_SERVICE_ROLE_KEY:secret,OWNER_EMAIL:ownerEmail,OWNER_USER_ID:ownerId}=process.env;
 if(!url||!publicKey||!secret||!ownerEmail)throw fail(503,'Store configuration is incomplete.');
 const opts={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};
 const db=createClient(url,secret,opts),auth=createClient(url,publicKey,opts);
 let route=String(req.query.route||'').replace(/^\//,'');
 if(route==='router')route='';
 const method=req.method;
 const origin=req.headers.origin;
 if(method!=='GET'&&origin&&new URL(origin).host!==req.headers.host)throw fail(403,'Invalid origin.');
 const isOwner=u=>!!u&&!!ownerId&&u.id===ownerId&&u.email?.toLowerCase()===ownerEmail.toLowerCase()&&!!u.email_confirmed_at;
 const token=cookies(req)['725_session'];let user=null;
 if(token){try{const {data:{user:verified},error}=await auth.auth.getUser(decodeURIComponent(token));if(!error&&verified?.email_confirmed_at)user=verified}catch{}}
 const owner=isOwner(user);
 const account=u=>({signedIn:!!u,owner:isOwner(u),email:u?.email||null});
 const needOwner=()=>{if(!owner)throw fail(403,'Owner login required.')};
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
 if(error)console.warn('Password recovery email request:',error.code||error.status||'provider_error');
 // Always return the same response, irrespective of whether the account exists.
 return res.json({ok:true});
 }
 if(route==='account/reset-password'&&method==='POST'){
 const x=body(req),email=clean(x.email,254).toLowerCase(),token=String(x.code||'').trim(),password=String(x.password||'');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{6}$/.test(token))throw fail(400,'Enter your email and six-digit recovery code.');
 if(password.length<8||password.length>128)throw fail(400,'Choose a password of 8–128 characters.');
 // Supabase verifies the recovery code against the named address; it owns expiry and rate limiting.
 // Use only the session returned by that verification, never the service-role client or a caller-provided user ID.
 const recover=createClient(url,publicKey,opts);
 const {data:recovery,error:verifyError}=await recover.auth.verifyOtp({email,token,type:'recovery'});
 if(verifyError||!recovery?.session||!recovery.user?.email_confirmed_at)throw fail(401,'That code is invalid or expired. Request a new code and try again.');
 const {data:verified,error:sessionError}=await recover.auth.getUser(recovery.session.access_token);
 if(sessionError||!verified?.user||verified.user.id!==recovery.user.id||verified.user.email?.toLowerCase()!==email||!verified.user.email_confirmed_at)throw fail(401,'That code is invalid or expired. Request a new code and try again.');
 const {error:updateError}=await recover.auth.updateUser({password});
 if(updateError){try{await recover.auth.signOut({scope:'local'})}catch{}throw fail(400,'Password could not be updated. Choose a different password and request a new code.');}
 try{await recover.auth.signOut({scope:'global'})}catch{}
 res.setHeader('Set-Cookie',[cookie('',0),'725_owner=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict']);
 return res.json({ok:true});
 }
 if(route==='account/signup'&&method==='POST'){
 const x=body(req),email=clean(x.email,254).toLowerCase(),password=String(x.password||'');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<8||password.length>128)throw fail(400,'Enter a valid email and a password of 8–128 characters.');
 if(email===ownerEmail.toLowerCase())return res.json({ok:true});
 const {error}=await auth.auth.signUp({email,password});
 if(error){if(error.status===429)throw fail(429,'Too many requests. Please wait and try again.');if(error.code==='signup_disabled')throw fail(400,'Account creation is temporarily unavailable.');if(!['user_already_exists','email_exists'].includes(error.code))throw fail(400,'Unable to create an account. Check your email and password and try again.');}
 return res.json({ok:true});
 }
 if((route==='account/login'||route==='owner/login')&&method==='POST'){
 const x=body(req),email=clean(x.email,254),password=String(x.password||'');
 if(!email||!password||password.length>128)throw fail(400,'Enter your email and password.');
 const {data,error}=await auth.auth.signInWithPassword({email,password});
 if(error||!data.session||!data.user?.email_confirmed_at)throw fail(401,'Invalid email or password, or email not confirmed.');
 if(route==='owner/login'&&!isOwner(data.user))throw fail(403,'Owner access is not available for this account.');
 res.setHeader('Set-Cookie',cookie(data.session.access_token,data.session.expires_in));return res.json(account(data.user));
 }
 if((route==='account/logout'||route==='owner/logout')&&method==='POST'){res.setHeader('Set-Cookie',[cookie('',0),'725_owner=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict']);return res.json({ok:true})}
 if(route==='products'&&method==='GET'){
 let q=db.from('products').select('*').order('created_at',{ascending:false});
 if(!(owner&&req.query.admin))q=q.eq('status','active').gt('stock',0);
 return res.json(checked(await q));
 }
 if(route==='admin/photo'&&method==='POST'){
 needOwner();const x=body(req);const mime=clean(x.mime),ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[mime];
 if(!ext||typeof x.base64!=='string'||x.base64.length>5100000)throw fail(400,'Choose a JPG, PNG or WebP under 3.7 MB.');
 const bytes=Buffer.from(x.base64,'base64');if(bytes.length>3700000||!bytes.length)throw fail(400,'Invalid photo size.');
 const key=randomUUID()+'.'+ext;checked(await db.storage.from('parts').upload(key,bytes,{contentType:mime,upsert:false}));
 const {data}=db.storage.from('parts').getPublicUrl(key);return res.json({photo:data.publicUrl});
 }
 if(route==='admin/products'&&method==='POST'){
 needOwner();const x=body(req),title=clean(x.title,100),category=clean(x.category),condition=clean(x.condition),fitment=clean(x.fitment,200),description=clean(x.description,3000),cents=Number(x.cents),stock=Number(x.stock),status=clean(x.status),id=clean(x.id)||randomUUID(),photo=clean(x.photo,2000);
 if(!title||!cats.includes(category)||!['New','Used'].includes(condition)||!Number.isInteger(cents)||cents<0||cents>100000000||!Number.isInteger(stock)||stock<0||stock>10000||!['active','draft','sold'].includes(status)||condition==='Used'&&stock>1)throw fail(400,'Check listing fields; used parts must be listed individually.');
 if(photo&&!photo.startsWith(url.replace(/\/$/,'')+'/storage/v1/object/public/parts/'))throw fail(400,'Invalid photo URL.');
 const payload={id,title,category,condition,fitment,description,cents,stock,status,photo:photo||null};if(Object.hasOwn(x,'fitment_rules'))payload.fitment_rules=validateFitment(x.fitment_rules);checked(await db.from('products').upsert(payload));return res.json({id});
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
 for(const [id,quantity] of counts){const p=checked(await db.from('products').select('*').eq('id',id).maybeSingle());if(!p||p.status!=='active'||p.stock<quantity)throw fail(409,'One or more parts are unavailable.');if(p.condition==='Used'&&!x.asIs)throw fail(400,'Please acknowledge the used-part as-is terms.');items.push({id:p.id,title:p.title,condition:p.condition,cents:p.cents,quantity});total+=p.cents*quantity;}
 }else if(!details)throw fail(400,'Enter your service and vehicle details.');
 const id=randomUUID();checked(await db.from('requests').insert({id,kind,name,email,phone,details,items,total}));return res.status(201).json({id});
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
 if(route==='admin/requests'&&method==='GET'){needOwner();const data=checked(await db.from('requests').select('*').order('created_at',{ascending:false}));return res.json(data.map(r=>({...r,items:JSON.stringify(r.items)})))}
 if(route==='admin/requests'&&method==='POST'){needOwner();const x=body(req);if(!statuses.includes(x.status))throw fail(400,'Invalid status.');checked(await db.from('requests').update({status:x.status}).eq('id',clean(x.id)));return res.json({ok:true})}
 throw fail(404,'Not found.');
 }catch(err){console.error(err.status||500,err.message);return res.status(err.status||500).json({error:err.status?err.message:'Something went wrong. Please try again.'})}
}
