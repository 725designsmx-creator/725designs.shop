// Private personal builds. The caller must have passed router.js verified-account or owner guard.
// Every query is also scoped to the verified account ID. No public table or bucket access.
import {randomUUID} from 'node:crypto';
const PHASES=['Planning','Teardown','Fabrication','Assembly','Testing','Completed','On hold'];
const SECTIONS=['tasks','parts','expenses','specs','journal','labor'];
const CATEGORIES=['Photo & video','Receipt','CAD / STL','Document'];
const SYSTEMS=['General','Frame & chassis','Engine','Transmission','Drivetrain & axles','Suspension','Steering','Brakes','Fuel system','Cooling','Electrical','Body & paint','Interior','Wheels & tires','Fabrication','Other'];
const BUCKET='owner-build-files';
const MAX_FILE=25*1024*1024;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_TYPES=new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm','application/pdf']);
const fail=(status,message)=>Object.assign(Error(message),{status});
const checked=r=>{if(r.error){console.error('Build garage storage/database error:',r.error.code||r.error.name||'unknown');throw fail(500,'Garage storage could not complete the request. Verify the garage SQL setup and try again.')}return r.data};
const normalizeType=type=>SAFE_TYPES.has(type)?type:'application/octet-stream';
const idOf=(v,label='ID')=>{if(typeof v!=='string'||!UUID.test(v))throw fail(400,'Invalid '+label+'.');return v};
function str(v,max,label,required=false){if(typeof v!=='string'||v.length>max||required&&!v.trim())throw fail(400,'Enter a valid '+label+'.');return v.trim()}
function normalizeFile(r){return {id:r.id,buildId:r.build_id,name:r.name,type:r.mime_type,category:r.category,system:r.system||"General",partId:r.part_id||null,size:r.size_bytes,created:r.created_at}}
const normalizeBuild=r=>({...r.data,id:r.id,revision:r.revision,updated:r.updated_at});
function validDate(s){if(s==='')return '';if(!/^\d{4}-\d{2}-\d{2}$/.test(s))throw fail(400,'Invalid date.');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)throw fail(400,'Invalid date.');return s}
function validateCustomSystems(value){
 if(value===undefined)return [];
 if(!Array.isArray(value)||value.length>40)throw fail(400,'A build can have up to 40 custom systems.');
 const seen=new Set(['all','all systems',...SYSTEMS.map(v=>v.toLowerCase())]);
 return value.map(v=>{
  const name=str(v,48,'system name',true);
  if(/[\x00-\x1f\x7f]/.test(name)||seen.has(name.toLowerCase()))throw fail(400,'Use a unique system name.');
  seen.add(name.toLowerCase());return name;
 });
}
export function validateBuild(x){
 if(!x||typeof x!=='object'||Array.isArray(x)||!x.sections||typeof x.sections!=='object')throw fail(400,'Invalid build record.');
 if(!PHASES.includes(x.phase)||typeof x.budget!=='number'||!Number.isFinite(x.budget)||x.budget<0||x.budget>1e8)throw fail(400,'Enter a valid phase and budget.');
 const data={name:str(x.name,110,'build name',true),vehicle:str(x.vehicle,150,'vehicle'),description:str(x.description,10000,'description'),phase:x.phase,budget:x.budget,targetDate:validDate(str(x.targetDate,10,'target date')),cover:x.cover===''?'':idOf(x.cover,'cover'),customSystems:validateCustomSystems(x.customSystems),sections:{}};
 for(const section of SECTIONS){
  const list=x.sections[section];
  if(!Array.isArray(list)||list.length>2500)throw fail(400,'Invalid '+section+' records.');
  const seen=new Set();
  data.sections[section]=list.map(e=>{
   if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).length>35)throw fail(400,'Invalid record.');
   const id=idOf(e.id,'record ID');if(seen.has(id))throw fail(400,'Duplicate record ID.');seen.add(id);
   const out=Object.create(null);
   for(const [key,val] of Object.entries(e)){
    if(!/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/.test(key)||['constructor','prototype','__proto__'].includes(key)||typeof val!=='string'||val.length>12000)throw fail(400,'Invalid record field.');
    if(['quantity','estimated','actual','hours','estimatedShipping','actualShipping','taxRate'].includes(key)&&val!==''&&(!Number.isFinite(Number(val))||Number(val)<0||Number(val)>1e8))throw fail(400,'Invalid record amount.');
    if(key==='taxRate'&&val!==''&&Number(val)>100)throw fail(400,'Invalid tax rate.');
    if(['autoTax','taxShipping'].includes(key)&&!['true','false',''].includes(val))throw fail(400,'Invalid tax setting.');
    if(key==='date'&&val)validDate(val);
    out[key]=val;
   }
   return out;
  });
 }
 // A dependency must exist in this build and be acyclic.
 const tasks=new Map(data.sections.tasks.map(t=>[t.id,t]));
 for(const task of tasks.values()){let dep=task.depends;const visited=new Set([task.id]);while(dep){if(visited.has(dep)||!tasks.has(dep))throw fail(400,'Invalid or cyclic task dependency.');visited.add(dep);dep=tasks.get(dep).depends;}}
 if(Buffer.byteLength(JSON.stringify(data))>900000)throw fail(413,'This build exceeds the record size limit.');
 return data;
}
export async function handleBuildGarage({req,res,db,user,method,body:x}){
 const ownerId=idOf(user?.id,'owner account');
 const builds=()=>db.from('owner_builds');
 const files=()=>db.from('owner_build_files');
 const storage=db.storage.from(BUCKET);
 const scopedBuild=(id)=>builds().select('id,data,revision,updated_at').eq('owner_id',ownerId).eq('id',id).maybeSingle();
 async function requireBuild(id){const item=checked(await scopedBuild(id));if(!item)throw fail(404,'Build not found.');return item}
 async function getFile(id,buildId,ready){let q=files().select('*').eq('owner_id',ownerId).eq('id',id);if(buildId)q=q.eq('build_id',buildId);if(ready)q=q.eq('state','ready');const file=checked(await q.maybeSingle());if(!file)throw fail(404,'File not found.');return file}
 const now=()=>new Date().toISOString();
 async function allRows(makeQuery){const result=[];const page=500;for(let offset=0;;offset+=page){const batch=checked(await makeQuery().order('id',{ascending:true}).range(offset,offset+page-1));result.push(...batch);if(batch.length<page)return result;}}

 if(method==='GET'){
  if(req.query.file){
   const file=await getFile(idOf(req.query.file,'file'),null,true);await requireBuild(file.build_id);
   const options=req.query.download==='1'||file.mime_type==='application/octet-stream'?{download:file.name}:{};
   const signed=checked(await storage.createSignedUrl(file.object_path,120,options));
   if(!signed?.signedUrl)throw fail(500,'File link unavailable.');
   res.setHeader('Location',signed.signedUrl);res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');return res.status(302).end();
  }
  const result=(await allRows(()=>builds().select('id,data,revision,updated_at').eq('owner_id',ownerId))).sort((a,b)=>b.updated_at.localeCompare(a.updated_at));
  const attachments=(await allRows(()=>files().select('id,build_id,name,mime_type,category,system,part_id,size_bytes,created_at').eq('owner_id',ownerId).eq('state','ready'))).sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return res.json({builds:result.map(normalizeBuild),files:attachments.map(normalizeFile)});
 }
 if(method!=='POST')throw fail(405,'Method not allowed.');
 if(x?.action==='create'){
  const data=validateBuild(x.build);if(data.cover)throw fail(400,'Upload a cover after creating the build.');
  const row=checked(await builds().insert({id:randomUUID(),owner_id:ownerId,data,revision:1,updated_at:now()}).select('id,data,revision,updated_at').single());
  return res.json({build:normalizeBuild(row)});
 }
 const buildId=idOf(x?.id,'build');
 const ownedBuild=await requireBuild(buildId);
 if(x.action==='update'){
  if(!Number.isInteger(x.revision)||x.revision<1)throw fail(400,'Invalid build revision.');
  const previous=ownedBuild.data.customSystems||[];
  const data=validateBuild({...x.build,customSystems:x.build?.customSystems===undefined?previous:x.build.customSystems});
  // Add-only until a rename/delete workflow can migrate all related photos and records.
  if(previous.some(name=>!data.customSystems.includes(name)))throw fail(400,'Existing custom systems cannot be removed or renamed.');
  if(data.cover){const cover=await getFile(data.cover,buildId,true);if(!cover.mime_type.startsWith('image/'))throw fail(400,'Build cover must be an image.')}
  const row=checked(await builds().update({data,revision:x.revision+1,updated_at:now()}).eq('id',buildId).eq('owner_id',ownerId).eq('revision',x.revision).select('id,data,revision,updated_at').maybeSingle());
  if(!row)throw fail(409,'This build changed in another tab or device. Refresh before editing again.');
  return res.json({build:normalizeBuild(row)});
 }
 if(x.action==='uploadInit'){
  let name=str(x.name,200,'file name',true).replace(/[\r\n\x00-\x1f]/g,'').trim();
  if(!name||!CATEGORIES.includes(x.category)||!Number.isInteger(x.size)||x.size<1||x.size>MAX_FILE)throw fail(400,'Select a valid file up to 25 MB.');
  const system=x.system||'General';if(![...SYSTEMS,...(ownedBuild.data.customSystems||[])].includes(system))throw fail(400,'Invalid build system.');
  const partId=x.partId?idOf(x.partId,'part'):null;
  if(partId&&!ownedBuild.data.sections.parts.some(p=>p.id===partId&&(p.category||'General')===system))throw fail(400,'Choose a part in this build system.');
  const fileId=randomUUID(),objectPath=ownerId+'/'+buildId+'/'+fileId;
  const row={id:fileId,owner_id:ownerId,build_id:buildId,name,mime_type:normalizeType(x.type),category:x.category,system,part_id:partId,size_bytes:x.size,object_path:objectPath,state:'pending',created_at:now()};
  checked(await files().insert(row));
  try{
   const signed=checked(await storage.createSignedUploadUrl(objectPath,{upsert:false}));
   if(!signed?.signedUrl)throw fail(500,'Unable to create a file upload link.');
   return res.json({fileId,signedUrl:signed.signedUrl,contentType:row.mime_type});
  }catch(e){await files().delete().eq('id',fileId).eq('owner_id',ownerId);throw e;}
 }
 if(x.action==='uploadFinish'){
  const file=await getFile(idOf(x.fileId,'file'),buildId,false);
  if(file.state==='ready')return res.json({file:normalizeFile(file)});
  const directory=ownerId+'/'+buildId;
  const objects=checked(await storage.list(directory,{search:file.id,limit:20}));
  const obj=objects.find(o=>o.name===file.id);
  // Only list metadata after the client has finished uploading.
  if(!obj||Number(obj.metadata?.size)!==file.size_bytes)throw fail(409,'Uploaded file is incomplete or does not match its expected size.');
  const row=checked(await files().update({state:'ready'}).eq('id',file.id).eq('owner_id',ownerId).eq('build_id',buildId).eq('state','pending').select('*').maybeSingle());
  if(!row)throw fail(409,'Upload changed. Refresh and try again.');
  return res.json({file:normalizeFile(row)});
 }
 if(x.action==='uploadAbort'||x.action==='deleteFile'){
  const file=await getFile(idOf(x.fileId,'file'),buildId,false);
  if(x.action==='uploadAbort'&&file.state!=='pending')throw fail(409,'The upload is already complete.');
  checked(await storage.remove([file.object_path]));
  checked(await files().delete().eq('id',file.id).eq('owner_id',ownerId).eq('build_id',buildId));
  return res.json({ok:true});
 }
 if(x.action==='delete'){
  const items=await allRows(()=>files().select('id,object_path').eq('owner_id',ownerId).eq('build_id',buildId));
  for(let i=0;i<items.length;i+=100)checked(await storage.remove(items.slice(i,i+100).map(f=>f.object_path)));
  checked(await builds().delete().eq('id',buildId).eq('owner_id',ownerId)); // FK cascades file metadata
  return res.json({ok:true});
 }
 throw fail(400,'Unknown build garage action.');
}
