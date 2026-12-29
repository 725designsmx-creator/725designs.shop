import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {validateSupplier,connectionLabel,supplierGate} from '../lib/supplier-rules.mjs';
const profile={source_key:'test',name:'Test supplier',website:'',commercial_mode:'resale',connector:'manual_json',approval_status:'approved',catalog_rights:true,shipping_policy:'shop_only',contact:'',notes:'',updated_at:'2026-12-28T12:00:00Z'};
let writes=0,conflict=false;
const db={rpc:async()=>({data:[profile]}),from(){return {insert(){writes++;return conflict?{error:{code:'23505'}}:{data:null}},update(){writes++;return this},eq(){return this},select(){return this},maybeSingle(){return {data:conflict?null:{source_key:'test'}}}}}};
const auth={auth:{getUser:async token=>({data:{user:{id:token==='owner'?'owner-id':'other',email:'owner@example.invalid',email_confirmed_at:'yes'}}})}};
const env={SUPABASE_URL:'https://test.invalid',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'secret',OWNER_EMAIL:'owner@example.invalid',OWNER_USER_ID:'owner-id'};
const source=fs.readFileSync(new URL('../api/suppliers.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export default async function handler','async function handler')+'\nhandler';
const handle=vm.runInNewContext(source,{process:{env},createClient:(url,key)=>key==='secret'?db:auth,validateSupplier,connectionLabel,supplierGate,console:{error(){}},URL});
async function req(method,token,body={},origin){let status=200,output;await handle({method,headers:{cookie:token?'725_session='+token:'',host:'test.invalid',origin},body},{setHeader(){},status(n){status=n;return this},json(x){output=x}});return {status,output}}
assert.equal((await req('GET',null)).status,403);assert.equal((await req('GET','other')).status,403);assert.equal((await req('POST','owner',{profile,create:true},'https://evil.invalid')).status,403);
const result=await req('GET','owner');assert.equal(result.output.profiles[0].connection,'Manual authorized JSON import');assert.equal(result.output.profiles[0].sourcing_block,null);
assert.equal((await req('POST','owner',{profile:{...profile,website:'bad'},create:true})).status,400);assert.equal(writes,0);
assert.equal((await req('POST','owner',{profile,create:true})).status,200);assert.equal((await req('POST','owner',{profile,expected_updated_at:profile.updated_at})).status,200);
conflict=true;assert.equal((await req('POST','owner',{profile,create:true})).status,409);assert.equal((await req('POST','owner',{profile,expected_updated_at:profile.updated_at})).status,409);
console.log('PASS: owner-only supplier API, origin protection, create/edit validation and conflicts.');
