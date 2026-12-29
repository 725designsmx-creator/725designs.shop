import {createClient} from '@supabase/supabase-js';
import {timingSafeEqual} from 'node:crypto';
import {evaluateFeed,validateSettings,defaults} from '../lib/inventory-rules.mjs';
import {monitorFeed,monitorDefaults,validateMonitorSettings} from '../lib/inventory-monitor.mjs';
import {monitorDemo} from '../lib/monitor-demo.mjs';
import {supplierGate,applySupplierProfile,validKey} from '../lib/supplier-rules.mjs';
import {previewEbay} from '../lib/ebay-browse.mjs';
const fail=(status,message)=>Object.assign(new Error(message),{status});
const check=r=>{if(r.error)throw Error(r.error.message);return r.data};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const body=req=>typeof req.body==='string'?JSON.parse(req.body):req.body||{};
const authHeader=(header,secret)=>{if(!secret||secret.length<24||typeof header!=='string')return false;const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b)};
async function getRules(db){const r=check(await db.from('inventory_agent_settings').select('rules').eq('id',1).single());return validateSettings(r?.rules||defaults)}
function evaluate(x,rules){try{return evaluateFeed(x,rules)}catch(e){throw fail(400,e.message)}}
async function getMonitorRules(db){const r=check(await db.from('inventory_agent_monitor_settings').select('rules').eq('id',1).single());return validateMonitorSettings(r?.rules||monitorDefaults)}
async function getSupplier(db,key){return check(await db.from('supplier_profiles').select('*').eq('source_key',key).maybeSingle())}
async function prepareFeed(db,feed,rules,stage=false,configured=false){
 const initial=evaluate(feed,rules);
 if(stage&&initial.source_key==='ebay')throw fail(409,'eBay is read-only until sourcing permission and deletion processing are verified.');
 if(initial.demo||initial.source_key==='725-test'){if(stage)throw fail(400,'Demo feeds can be previewed only.');return {feed,scan:initial}}
 const profile=await getSupplier(db,initial.source_key),block=supplierGate(profile,{configured});
 if(stage&&block)throw fail(409,block);
 const shaped=applySupplierProfile(feed,profile);
 return {feed:shaped,scan:{...evaluate(shaped,rules),supplier_block:block}};
}
async function stage(db,feed,rules,configured=false){
 const prepared=await prepareFeed(db,feed,rules,true,configured);feed=prepared.feed;const scan=prepared.scan;
 const now=new Date().toISOString();
 const [targets,monitorRules]=await Promise.all([db.rpc('get_725_monitor_targets',{feed_key:scan.source_key}),getMonitorRules(db)]);
 const existing=check(targets);if(existing.length>1000)throw fail(409,'This source has more than 1,000 tracked candidates. Contact the administrator before scanning.');
 const snapshots=monitorFeed(feed,scan,existing,monitorRules,rules,now);
 const blocked=new Set(snapshots.filter(r=>r.blocking).map(r=>r.external_id));
 const candidates=scan.rows.filter(x=>x.accepted&&!blocked.has(x.external_id));
 const n=check(await db.rpc('commit_725_monitor_scan',{feed_key:scan.source_key,candidates,snapshots,scanned_at:now}));
 const alerts=snapshots.filter(r=>r.flags.length||r.changes.length).length;
 check(await db.from('inventory_agent_runs').insert({source_key:scan.source_key,accepted:scan.accepted,rejected:scan.rejected,status:'ok',detail:n+' pending candidates staged or refreshed. '+snapshots.length+' tracked; '+alerts+' flagged. No products modified.'}));
 return {...scan,staged:n,monitored:snapshots.length,alerts};
}
const feedReady=env=>env.INVENTORY_FEED_AUTHORIZED==='true'&&!!env.INVENTORY_FEED_URL&&validKey(env.INVENTORY_FEED_SOURCE_KEY);
async function scanConfiguredFeed(env,db,rules){
 if(!feedReady(env))throw fail(503,'No authorized supplier feed is configured.');
 const sourceKey=env.INVENTORY_FEED_SOURCE_KEY;const block=supplierGate(await getSupplier(db,sourceKey),{configured:true});if(block)throw fail(409,block);
 let link;try{link=new URL(env.INVENTORY_FEED_URL);if(link.protocol!=='https:'||link.username||link.password)throw Error()}catch{throw fail(503,'Configured supplier feed must be a valid HTTPS URL.')}
 try{const res=await fetch(link,{redirect:'error',headers:{accept:'application/json',...(env.INVENTORY_FEED_TOKEN?{Authorization:'Bearer '+env.INVENTORY_FEED_TOKEN}:{})},signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error('Supplier returned HTTP '+res.status);const len=Number(res.headers.get('content-length'));if(len>2000000)throw Error('Feed exceeds 2 MB');const reader=res.body?.getReader();if(!reader)throw Error('Empty supplier feed');const chunks=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>2000000){await reader.cancel();throw Error('Feed exceeds 2 MB')}chunks.push(Buffer.from(value))}const feed=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(String(feed.source_key||'').trim().toLowerCase()!==sourceKey)throw Error('Feed source key mismatch');return await stage(db,feed,rules,true)}catch(err){try{await db.from('inventory_agent_runs').insert({source_key:sourceKey,status:'error',detail:'Scan failed; no automatic publication. Check feed access, schema and logs.'})}catch{}throw fail(502,'Supplier feed scan failed. Check authorization, format and connectivity. No products were published.')}
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 try{
 const env=process.env,{SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:secret,OWNER_EMAIL:email,OWNER_USER_ID:uid}=env;
 if(!url||!pub||!secret||!email||!uid)throw fail(503,'Store configuration incomplete.');
 const opts={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}},db=createClient(url,secret,opts),auth=createClient(url,pub,opts),action=String(req.query.action||'');
 const origin=req.headers.origin;if(req.method!=='GET'&&origin&&new URL(origin).host!==req.headers.host)throw fail(403,'Invalid origin.');
 if(action==='scheduled'){
  if(req.method!=='POST'||!authHeader(req.headers.authorization,env.INVENTORY_AGENT_SECRET))throw fail(403,'Schedule authorization required.');
  const result=await scanConfiguredFeed(env,db,await getRules(db));return res.json({accepted:result.accepted,rejected:result.rejected,staged:result.staged,monitored:result.monitored,alerts:result.alerts});
 }
 const token=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith('725_session='))?.slice(12);
 if(!token)throw fail(403,'Owner access required.');
 const {data,error}=await auth.auth.getUser(decodeURIComponent(token));const u=data?.user;
 if(error||!u?.email_confirmed_at||u.id!==uid||u.email?.toLowerCase()!==email.toLowerCase())throw fail(403,'Owner access required.');
 if(req.method==='GET'&&action==='monitor_overview'){
  const [rules,rows]=await Promise.all([getMonitorRules(db),db.from('inventory_agent_monitor').select('candidate_id,source_key,snapshot,checked_at,reviewed_at,inventory_agent_candidates!inner(state,product_id)').in('inventory_agent_candidates.state',['pending','draft_created']).order('checked_at',{ascending:false}).limit(500)]);
  return res.json({rules,rows:check(rows).filter(r=>r.inventory_agent_candidates.state==='pending'||r.inventory_agent_candidates.product_id)});
 }
 if(req.method==='GET'&&action==='overview'){
  const [rules,candidates,runs]=await Promise.all([getRules(db),db.from('inventory_agent_candidates').select('*').order('updated_at',{ascending:false}).limit(150),db.from('inventory_agent_runs').select('*').order('created_at',{ascending:false}).limit(20)]);
  return res.json({rules,candidates:check(candidates),runs:check(runs),feedConfigured:feedReady(env)});
 }
 if(req.method!=='POST')throw fail(405,'Method not allowed.');
 const x=body(req);
 if(action==='ebay_preview'){return res.json(await previewEbay(x,await getRules(db),await getMonitorRules(db)));}
 if(action==='settings'){let rules;try{rules=validateSettings(x.rules)}catch(e){throw fail(400,e.message)}check(await db.from('inventory_agent_settings').upsert({id:1,rules,updated_at:new Date().toISOString()}));return res.json({rules})}
 if(action==='preview'||action==='stage'){
  if(JSON.stringify(x).length>2000000)throw fail(400,'Use a feed under 2 MB.');
  if(action==='stage'&&x.rights!==true)throw fail(400,'Confirm you have rights to reuse the supplier feed.');
  if(action==='preview')return res.json((await prepareFeed(db,x.feed,await getRules(db))).scan);
  return res.json(await stage(db,x.feed,await getRules(db)));
 }
 if(action==='scan'){return res.json(await scanConfiguredFeed(env,db,await getRules(db)))}
 if(action==='monitor_settings'){let rules;try{rules=validateMonitorSettings(x.rules)}catch(e){throw fail(400,e.message)}check(await db.from('inventory_agent_monitor_settings').upsert({id:1,rules,updated_at:new Date().toISOString()}));return res.json({rules})}
 if(action==='monitor_demo'){const rules=await getRules(db),monitorRules=await getMonitorRules(db);return res.json(monitorDemo(monitorRules,rules))}
 if(action==='monitor_ack'){
  if(!uuid.test(String(x.id||''))||typeof x.checked_at!=='string')throw fail(400,'Invalid observation.');
  const r=check(await db.from('inventory_agent_monitor').update({reviewed_at:new Date().toISOString()}).eq('candidate_id',x.id).eq('checked_at',x.checked_at).select('candidate_id').maybeSingle());
  if(!r)throw fail(409,'Scan changed; refresh before marking reviewed.');return res.json({ok:true});
 }
 if(action==='draft'||action==='dismiss'){
  const id=String(x.id||'');if(!uuid.test(id))throw fail(400,'Invalid candidate.');
  if(action==='draft'){const candidate=check(await db.from('inventory_agent_candidates').select('source_key').eq('id',id).maybeSingle());if(!candidate)throw fail(404,'Candidate not found.');const block=supplierGate(await getSupplier(db,candidate.source_key));if(block)throw fail(409,block);const observation=check(await db.from('inventory_agent_monitor').select('snapshot').eq('candidate_id',id).maybeSingle());if(observation?.snapshot?.blocking)throw fail(409,'This candidate failed its latest supplier check. Rescan and verify availability.');const product_id=check(await db.rpc('create_725_agent_draft',{candidate_id:id}));return res.json({product_id})}
  const row=check(await db.from('inventory_agent_candidates').update({state:'dismissed',updated_at:new Date().toISOString()}).eq('id',id).eq('state','pending').select('id').maybeSingle());if(!row)throw fail(409,'Candidate is no longer pending.');return res.json({ok:true});
 }
 throw fail(404,'Not found.');
 }catch(e){console.error('Inventory agent:',e.status||500,e.message);return res.status(e.status||500).json({error:e.status?e.message:'Inventory agent unavailable. Check settings and database setup.'})}
}
