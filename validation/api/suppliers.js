import {createClient} from '@supabase/supabase-js';
import {validateSupplier,connectionLabel,supplierGate} from '../lib/supplier-rules.mjs';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const check=r=>{if(r.error)throw Error(r.error.message);return r.data};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 try{
 const env=process.env,{SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:secret,OWNER_EMAIL:email,OWNER_USER_ID:uid}=env;
 if(!url||!pub||!secret||!email||!uid)throw fail(503,'Store configuration incomplete.');
 if(!['GET','POST'].includes(req.method))throw fail(405,'Method not allowed.');
 const origin=req.headers.origin;if(req.method==='POST'&&origin&&new URL(origin).host!==req.headers.host)throw fail(403,'Invalid origin.');
 const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('725_session='))?.slice(12);
 if(!token)throw fail(403,'Owner access required.');
 const opts={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}},db=createClient(url,secret,opts),auth=createClient(url,pub,opts);
 const {data,error}=await auth.auth.getUser(decodeURIComponent(token)),u=data?.user;
 if(error||!u?.email_confirmed_at||u.id!==uid||u.email?.toLowerCase()!==email.toLowerCase())throw fail(403,'Owner access required.');
 if(req.method==='GET'){
  const profiles=check(await db.rpc('get_725_suppliers'));
  return res.json({profiles:profiles.map(p=>({...p,connection:connectionLabel(p,env),sourcing_block:supplierGate(p)}))});
 }
 let x;try{x=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{throw fail(400,'Invalid JSON.')}
 let p;try{p=validateSupplier(x?.profile)}catch(e){throw fail(400,e.message)}
 const record={...p,updated_at:new Date().toISOString()};
 if(x.create===true){
  const r=await db.from('supplier_profiles').insert(record);
  if(r.error?.code==='23505')throw fail(409,'Supplier key already exists. Edit the existing supplier.');check(r);
 }else{
  if(typeof x.expected_updated_at!=='string')throw fail(400,'Refresh the supplier profile before editing.');
  const r=check(await db.from('supplier_profiles').update(record).eq('source_key',p.source_key).eq('updated_at',x.expected_updated_at).select('source_key').maybeSingle());
  if(!r)throw fail(409,'Profile changed or does not exist. Refresh and try again.');
 }
 return res.json({ok:true});
 }catch(e){console.error('Supplier management:',e.status||500,e.message);return res.status(e.status||500).json({error:e.status?e.message:'Supplier management unavailable. Check database setup.'})}
}
