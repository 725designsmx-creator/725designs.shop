import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
const cats=['Engine','Transmission & Drivetrain','Suspension','Brakes','Electrical','Exhaust & Intake','Chassis & Body','Wheels & Tires','Custom Parts','Other'];
const clean=(v,max=500)=>String(v??'').trim().slice(0,max);
const statuses=['new','contacted','completed','cancelled'];
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split(/=(.*)/s).slice(0,2)).filter(v=>v.length===2));
const cookie=(token,maxAge)=>'725_owner='+encodeURIComponent(token)+'; Max-Age='+maxAge+'; Path=/; HttpOnly; Secure; SameSite=Strict';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const checked=result=>{if(result.error)throw Error(result.error.message);return result.data};
function body(req){return typeof req.body==='string'?JSON.parse(req.body):req.body||{}}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 try {
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:publicKey,SUPABASE_SERVICE_ROLE_KEY:secret,OWNER_EMAIL:ownerEmail}=process.env;
 if(!url||!publicKey||!secret||!ownerEmail)throw fail(503,'Store configuration is incomplete.');
 const opts={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};
 const db=createClient(url,secret,opts),auth=createClient(url,publicKey,opts);
 let route=String(req.query.route||'').replace(/^\//,'');
 if(route==='router')route='';
 const method=req.method;
 const origin=req.headers.origin;
 if(method!=='GET'&&origin&&new URL(origin).host!==req.headers.host)throw fail(403,'Invalid origin.');
 const token=cookies(req)['725_owner'];let owner=false;
 if(token){try{const {data:{user}}=await auth.auth.getUser(decodeURIComponent(token));owner=!!user&&user.email?.toLowerCase()===ownerEmail.toLowerCase()}catch{}}
 const needOwner=()=>{if(!owner)throw fail(403,'Owner login required.')};
 if(route==='me'&&method==='GET')return res.json({owner});
 if(route==='owner/login'&&method==='POST'){
 const x=body(req);if(clean(x.email).toLowerCase()!==ownerEmail.toLowerCase())throw fail(401,'Invalid email or password.');
 const {data,error}=await auth.auth.signInWithPassword({email:clean(x.email),password:String(x.password||'')});
 if(error||!data.session)throw fail(401,'Invalid email or password.');
 res.setHeader('Set-Cookie',cookie(data.session.access_token,data.session.expires_in));return res.json({owner:true});
 }
 if(route==='owner/logout'&&method==='POST'){res.setHeader('Set-Cookie',cookie('',0));return res.json({ok:true})}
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
 checked(await db.from('products').upsert({id,title,category,condition,fitment,description,cents,stock,status,photo:photo||null}));return res.json({id});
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
 if(route==='admin/requests'&&method==='GET'){needOwner();const data=checked(await db.from('requests').select('*').order('created_at',{ascending:false}));return res.json(data.map(r=>({...r,items:JSON.stringify(r.items)})))}
 if(route==='admin/requests'&&method==='POST'){needOwner();const x=body(req);if(!statuses.includes(x.status))throw fail(400,'Invalid status.');checked(await db.from('requests').update({status:x.status}).eq('id',clean(x.id)));return res.json({ok:true})}
 throw fail(404,'Not found.');
 }catch(err){console.error(err.status||500,err.message);return res.status(err.status||500).json({error:err.status?err.message:'Something went wrong. Please try again.'})}
}
