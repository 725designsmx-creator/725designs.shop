import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
// Load ES module independent of the host project's package.json.
const source=readFileSync(new URL('../api/ebay-deletion.js',import.meta.url),'utf8');
const {buildHandler}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const env={EBAY_VERIFICATION_TOKEN:'a'.repeat(48),EBAY_NOTIFICATION_ENDPOINT:'https://725designs.shop/api/ebay-deletion',EBAY_CLIENT_ID:'mock',EBAY_CLIENT_SECRET:'mock',SUPABASE_URL:'https://mock.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'mock'};
const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
let writes=0,failWrite=false,tokenCalls=0;
const mock=async(u,opts)=>{
 const url=String(u);
 if(url.endsWith('/oauth2/token')){tokenCalls++;return Response.json({access_token:'mock',expires_in:7200})}
 if(url.endsWith('/public_key/test-key'))return Response.json({key:publicKey.export({type:'spki',format:'pem'})});
 if(url.includes('/rest/v1/ebay_account_deletion_queue?')){const row=JSON.parse(opts.body);assert.equal(row.ebay_user_id,'test-id');assert.equal(row.event_hash.length,64);assert.equal(Object.keys(row).length,4);if(failWrite)return new Response('',{status:500});writes++;return new Response(null,{status:201})}
 throw Error('unexpected URL');
};
const handler=buildHandler(env,mock);
async function invoke(method,query={},body={},headers={}){let status,output;await handler({method,query,body,headers},{setHeader(){},status(n){status=n;return this},json(x){output=x;return x}});return {status,output}}
assert.equal((await invoke('GET')).status,400);
const got=await invoke('GET',{challenge_code:'example'});
assert.equal(got.status,200);assert.equal(got.output.challengeResponse,createHash('sha256').update('example'+env.EBAY_VERIFICATION_TOKEN+env.EBAY_NOTIFICATION_ENDPOINT).digest('hex'));
assert.equal((await invoke('PUT')).status,405);
assert.equal((await invoke('POST')).status,401);
const payload={metadata:{topic:'MARKETPLACE_ACCOUNT_DELETION'},notification:{notificationId:'test-notification',data:{userId:'test-id'}}};
const signature=sign('sha1',Buffer.from(JSON.stringify(payload)),privateKey).toString('base64');
const headers={'x-ebay-signature':Buffer.from(JSON.stringify({kid:'test-key',signature})).toString('base64')};
assert.equal((await invoke('POST',{}, {...payload,notification:{...payload.notification,data:{userId:'altered'}}},headers)).status,401);
assert.equal(writes,0);
assert.equal((await invoke('POST',{},payload,headers)).status,200);assert.equal(writes,1);
failWrite=true;assert.equal((await invoke('POST',{},payload,headers)).status,503);assert.equal(tokenCalls,1);
console.log('PASS: challenge hash, method guard, signature required, altered payload rejected, valid event queued, failed database write not acknowledged; OAuth/public-key cache reused.');
