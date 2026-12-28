import {createClient} from '@supabase/supabase-js';
import {randomUUID} from 'node:crypto';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(status,message)=>Object.assign(Error(message),{status});
const check=r=>{if(r.error)throw Error(r.error.message);return r.data};
const max=20*1024*1024;
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  try{
    const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:key,OWNER_EMAIL:email,OWNER_USER_ID:uid}=process.env;
    if(!url||!pub||!key)throw fail(503,'Model storage is not configured.');
    const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
    const db=createClient(url,key,opts), auth=createClient(url,pub,opts), bucket=db.storage.from('product-models');
    const isAdmin=String(req.query.admin||'')==='1'||req.method==='POST';
    if(isAdmin){
      if(!uid||!email)throw fail(403,'Owner access required.');
      const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('725_session='))?.slice(12);
      if(!token)throw fail(403,'Owner access required.');
      const {data,error}=await auth.auth.getUser(decodeURIComponent(token));
      const u=data?.user;
      if(error||!u?.email_confirmed_at||u.id!==uid||u.email?.toLowerCase()!==email.toLowerCase())throw fail(403,'Owner access required.');
    }
    if(req.method==='GET'){
      if(req.query.id){
        const id=String(req.query.id);if(!uuid.test(id))throw fail(400,'Invalid listing.');
        let query=db.from('products').select('id,status,stock,fulfillment_type,order_limit').eq('id',id);
        const product=check(await query.maybeSingle());
        if(!product||!isAdmin&&(product.status!=='active'||!(product.fulfillment_type==='special_order'?product.order_limit>0:product.stock>0)))throw fail(404,'Model not available.');
        const model=check(await db.from('product_models').select('object_path,filename').eq('product_id',id).maybeSingle());
        if(!model)throw fail(404,'Model not available.');
        const signed=check(await bucket.createSignedUrl(model.object_path,300));
        return res.json({url:signed.signedUrl,filename:model.filename});
      }
      if(isAdmin){
        const products=check(await db.from('products').select('id,title,category,status').order('created_at',{ascending:false}));
        const models=check(await db.from('product_models').select('product_id,filename'));
        return res.json({products,models});
      }
      const models=check(await db.from('product_models').select('product_id,products!inner(status,stock,fulfillment_type,order_limit)').eq('products.status','active'));
      return res.json({ids:models.filter(m=>m.products&&(m.products.fulfillment_type==='special_order'?m.products.order_limit>0:m.products.stock>0)).map(m=>m.product_id)});
    }
    if(req.method!=='POST')throw fail(405,'Method not allowed.');
    if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)throw fail(403,'Invalid origin.');
    const x=typeof req.body==='string'?JSON.parse(req.body):req.body||{},id=String(x.id||'');
    if(!uuid.test(id))throw fail(400,'Select a listing first.');
    if(!check(await db.from('products').select('id').eq('id',id).maybeSingle()))throw fail(404,'Listing not found.');
    if(x.action==='prepare'){
      const size=Number(x.size),filename=String(x.filename||'');
      if(!/\.stl$/i.test(filename)||!Number.isInteger(size)||size<15||size>max)throw fail(400,'Choose an STL file up to 20 MB.');
      const path=id+'/'+randomUUID()+'.stl',signed=check(await bucket.createSignedUploadUrl(path));
      return res.json({path,url:signed.signedUrl});
    }
    const previous=check(await db.from('product_models').select('object_path').eq('product_id',id).maybeSingle());
    if(x.action==='commit'){
      const path=String(x.path||''),filename=String(x.filename||'').replace(/[\x00-\x1f\x7f]/g,'').slice(-160);
      if(!path.startsWith(id+'/')||!uuid.test(path.slice(id.length+1,-4))||!path.endsWith('.stl')||!/\.stl$/i.test(filename))throw fail(400,'Invalid STL upload.');
      const name=path.slice(id.length+1);
      const files=check(await bucket.list(id,{search:name,limit:10}));
      const file=files.find(f=>f.name===name);
      if(!file||!file.metadata||file.metadata.size<15||file.metadata.size>max)throw fail(400,'Upload not found or exceeds 20 MB.');
      check(await db.from('product_models').upsert({product_id:id,object_path:path,filename,updated_at:new Date().toISOString()}));
      if(previous&&previous.object_path!==path)try{await bucket.remove([previous.object_path])}catch{}
      return res.json({ok:true});
    }
    if(x.action==='remove'){
      check(await db.from('product_models').delete().eq('product_id',id));
      if(previous)try{await bucket.remove([previous.object_path])}catch{}
      return res.json({ok:true});
    }
    throw fail(400,'Unknown action.');
  }catch(e){console.error('3D models:',e.status||500,e.message);return res.status(e.status||500).json({error:e.status?e.message:'Model storage is unavailable. Try again.'});}
}
