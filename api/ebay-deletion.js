import {createHash,createPublicKey,verify} from 'node:crypto';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const sha256=s=>createHash('sha256').update(s).digest('hex');
const text=(v,max=512)=>typeof v==='string'&&v.length>0&&v.length<=max?v:null;
const safeResponse=async (res,code)=>{if(!res.ok)throw fail(502,code+' returned HTTP '+res.status);try{return await res.json()}catch{throw fail(502,code+' returned invalid JSON')}};
export function buildHandler(env=process.env,fetcher=fetch){
 let cachedToken=null;
 const keys=new Map();
 async function request(url,options={}){
  try{return await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(6000)})}
  catch{throw fail(502,'Upstream connection failed.')}
 }
 async function appToken(){
  if(cachedToken&&cachedToken.expires>Date.now()+60000)return cachedToken.value;
  if(!env.EBAY_CLIENT_ID||!env.EBAY_CLIENT_SECRET)throw fail(503,'eBay credentials missing.');
  const response=await request('https://api.ebay.com/identity/v1/oauth2/token',{
   method:'POST',headers:{Authorization:'Basic '+Buffer.from(env.EBAY_CLIENT_ID+':'+env.EBAY_CLIENT_SECRET).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({grant_type:'client_credentials',scope:'https://api.ebay.com/oauth/api_scope'})
  });
  const token=await safeResponse(response,'eBay OAuth');
  if(!text(token.access_token,16384)||!Number.isFinite(Number(token.expires_in)))throw fail(502,'Invalid eBay token response.');
  cachedToken={value:token.access_token,expires:Date.now()+Number(token.expires_in)*1000};return cachedToken.value;
 }
 async function keyFor(kid){
  const existing=keys.get(kid);if(existing&&existing.expires>Date.now())return existing.key;
  const response=await request('https://api.ebay.com/commerce/notification/v1/public_key/'+encodeURIComponent(kid),{headers:{Authorization:'Bearer '+await appToken(),Accept:'application/json'}});
  const value=await safeResponse(response,'eBay public key');
  if(typeof value.key!=='string'||value.key.length>10000)throw fail(502,'Invalid eBay public key response.');
  const base64=value.key.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g,'');
  let key;try{key=createPublicKey({key:Buffer.from(base64,'base64'),format:'der',type:'spki'})}catch{throw fail(502,'Invalid eBay public key.')}
  if(key.asymmetricKeyType!=='ec')throw fail(502,'Unexpected public key type.');
  if(keys.size>=32)keys.delete(keys.keys().next().value);
  keys.set(kid,{key,expires:Date.now()+3600000});return key;
 }
 async function enqueue(message){
  const url=env.SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)throw fail(503,'Deletion queue configuration missing.');
  const n=message.notification,d=n.data;
  const row={event_hash:sha256(n.notificationId),ebay_user_id:text(d.userId),ebay_username:text(d.username),ebay_eias_token:text(d.eiasToken)};
  if(!row.ebay_user_id&&!row.ebay_username&&!row.ebay_eias_token)throw fail(400,'Account identifier missing.');
  const response=await request(new URL('/rest/v1/ebay_account_deletion_queue?on_conflict=event_hash',url),{
   method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(row)
  });
  if(!response.ok)throw fail(503,'Deletion queue write failed.');
 }
 return async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  try{
   if(req.method==='GET'){
    const code=req.query?.challenge_code,token=env.EBAY_VERIFICATION_TOKEN,endpoint=env.EBAY_NOTIFICATION_ENDPOINT;
    if(!/^[A-Za-z0-9_-]{32,80}$/.test(token||'')||!endpoint||!endpoint.startsWith('https://'))throw fail(503,'Notification verification not configured.');
    if(!text(code,2048))throw fail(400,'Missing challenge code.');
    return res.status(200).json({challengeResponse:sha256(code+token+endpoint)});
   }
   if(req.method!=='POST'){res.setHeader('Allow','GET, POST');throw fail(405,'Method not allowed.')}
   const header=req.headers['x-ebay-signature'];
   if(!text(header,8192))throw fail(401,'Signature required.');
   let sig,message;
   try{sig=JSON.parse(Buffer.from(header,'base64').toString('utf8'));message=Buffer.isBuffer(req.body)?JSON.parse(req.body.toString('utf8')):typeof req.body==='string'?JSON.parse(req.body):req.body}catch{throw fail(400,'Invalid notification.')}
   const payload=JSON.stringify(message);
   if(!payload||Buffer.byteLength(payload)>65536||!message||message.metadata?.topic!=='MARKETPLACE_ACCOUNT_DELETION'||!text(message.notification?.notificationId,512)||!message.notification?.data||typeof message.notification.data!=='object')throw fail(400,'Invalid deletion notification.');
   if(!sig||!text(sig.kid,256)||!/^[A-Za-z0-9_-]+$/.test(sig.kid)||!text(sig.signature,4096))throw fail(400,'Invalid signature header.');
   const key=await keyFor(sig.kid);
   // eBay's Event Notification SDK uses SHA-1 ECDSA over the compact JSON representation.
   if(!verify('sha1',Buffer.from(payload),key,Buffer.from(sig.signature,'base64')))throw fail(401,'Signature verification failed.');
   // Acknowledge only once the verified request is durably recorded.
   await enqueue(message);
   return res.status(200).json({received:true});
  }catch(e){return res.status(e.status||500).json({error:e.status?e.message:'Notification processing unavailable.'})}
 }
}
export default buildHandler();
