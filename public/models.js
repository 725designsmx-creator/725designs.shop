(() => {
'use strict';
const MAX=20*1024*1024, TRI=400000;
const el=(tag,props={},...children)=>{const n=document.createElement(tag);Object.assign(n,props);n.append(...children);return n};
const button=(label,click,cls='btn light')=>el('button',{type:'button',className:cls,textContent:label,onclick:click});
const message=(node,msg,error=false)=>{node.textContent=msg;node.style.color=error?'#b71e1a':''};
async function modelAPI(query='',body){
  const r=await fetch('/api/models'+query,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Model request failed.');return data;
}
function parseSTL(buffer){
  if(buffer.byteLength>MAX||buffer.byteLength<15)throw Error('Choose an STL file up to 20 MB.');
  const view=new DataView(buffer);
  let positions;
  const count=buffer.byteLength>=84?view.getUint32(80,true):0;
  if(count&&84+count*50===buffer.byteLength){
    if(count>TRI)throw Error('This model is too detailed. Export an STL with fewer than 400,000 triangles.');
    positions=new Float32Array(count*9);
    for(let i=0;i<count;i++)for(let j=0;j<9;j++)positions[i*9+j]=view.getFloat32(84+i*50+12+j*4,true);
  }else{
    const src=new TextDecoder().decode(buffer);
    if(!/^\s*solid\b/i.test(src)||!/endsolid\b/i.test(src))throw Error('This is not a valid binary or ASCII STL.');
    const re=/\bvertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/gi;
    let m,values=[];
    while((m=re.exec(src))){if(values.length>=TRI*9)throw Error('Export an STL with fewer than 400,000 triangles.');values.push(+m[1],+m[2],+m[3]);}
    if(!values.length||values.length%9)throw Error('The STL has incomplete triangles.');
    positions=new Float32Array(values);
  }
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<positions.length;i++){const v=positions[i],k=i%3;if(!Number.isFinite(v))throw Error('The STL contains invalid coordinates.');lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}
  const center=lo.map((v,i)=>(v+hi[i])/2),radius=Math.hypot(...hi.map((v,i)=>(v-lo[i])/2));
  if(!Number.isFinite(radius)||radius<=0)throw Error('The STL contains no usable geometry.');
  // Store centered, normalized positions and computed flat normals in one interleaved GPU buffer.
  const vertices=new Float32Array(positions.length*2);
  let valid=0;
  for(let i=0;i<positions.length;i+=9){
    const p=Array.from(positions.subarray(i,i+9),(v,j)=>(v-center[j%3])/radius);
    const a=[p[3]-p[0],p[4]-p[1],p[5]-p[2]],b=[p[6]-p[0],p[7]-p[1],p[8]-p[2]];
    const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=Math.hypot(...n);
    if(len<1e-15)continue;
    for(let j=0;j<3;j++){vertices.set(p.slice(j*3,j*3+3),valid);vertices.set(n.map(v=>v/len),valid+3);valid+=6;}
  }
  if(!valid)throw Error('This STL has no non-degenerate triangles.');
  return vertices.subarray(0,valid);
}
function viewer(host,vertices){
  const shell=el('div',{className:'model725-shell'}),canvas=el('canvas',{className:'model725-canvas',tabIndex:0,ariaLabel:'Interactive 3D model. Drag or use arrow keys to rotate. Plus and minus zoom.'});
  let gl,program,buffer,shaders=[],ro,disposed=false;
  const cleanup=()=>{disposed=true;ro?.disconnect();if(gl){if(buffer)gl.deleteBuffer(buffer);if(program)gl.deleteProgram(program);for(const s of shaders)gl.deleteShader(s);}};
  let yaw=-0.60,pitch=-0.45,zoom=1.0,panX=0,panY=0;
  const toolbar=el('div',{className:'model725-tools'}),hint=el('p',{className:'notice model725-hint',textContent:'Drag to rotate · Scroll or pinch to zoom · Shift-drag to pan'});
  shell.append(canvas,toolbar,hint);host.replaceChildren(shell);
  try{
    gl=canvas.getContext('webgl',{antialias:true,alpha:false,preserveDrawingBuffer:false});
    if(!gl)throw Error('3D viewing is not supported on this device. The product photos are still available.');
    function shader(type,source){const s=gl.createShader(type);shaders.push(s);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error('Unable to initialize the 3D viewer.');return s;}
    program=gl.createProgram();
    gl.attachShader(program,shader(gl.VERTEX_SHADER,`
      attribute vec3 aPos;attribute vec3 aNormal;uniform vec2 angle;uniform vec2 scale;uniform vec2 offset;varying vec3 vNormal;varying vec3 vPosition;
      vec3 rotation(vec3 p){float c=cos(angle.x),s=sin(angle.x);p=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);c=cos(angle.y);s=sin(angle.y);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}
      void main(){vec3 p=rotation(aPos);vNormal=rotation(aNormal);vPosition=p;float w=3.6-p.z;gl_Position=vec4(p.xy*scale+offset*w,-p.z,w);}
    `));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
      precision mediump float;varying vec3 vNormal;varying vec3 vPosition;
      void main(){vec3 n=normalize(vNormal);if(!gl_FrontFacing)n=-n;vec3 l=normalize(vec3(-0.5,0.8,1.0));float diffuse=max(dot(n,l),0.0);float fill=max(dot(n,normalize(vec3(0.8,-0.3,0.5))),0.0);float spec=pow(max(dot(n,normalize(l+vec3(0,0,1))),0.0),28.0);vec3 color=vec3(0.60,0.65,0.70)*(0.38+0.68*diffuse+0.22*fill)+vec3(0.27)*spec;gl_FragColor=vec4(color,1.0);}
    `));
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Unable to initialize the 3D viewer.');
    gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for(const [name,offset] of [['aPos',0],['aNormal',12]]){const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,3,gl.FLOAT,false,24,offset);}
    gl.enable(gl.DEPTH_TEST);gl.clearColor(.075,.08,.095,1);
    const angle=gl.getUniformLocation(program,'angle'),scale=gl.getUniformLocation(program,'scale'),offset=gl.getUniformLocation(program,'offset');
    function draw(){
      if(disposed||!canvas.clientWidth||!canvas.clientHeight)return;
      const dpr=Math.min(2,window.devicePixelRatio||1),w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(angle,yaw,pitch);const s=2.6*zoom;gl.uniform2f(scale,s*Math.min(1,h/w),s*Math.min(1,w/h));gl.uniform2f(offset,panX,panY);
      gl.drawArrays(gl.TRIANGLES,0,vertices.length/6);
    }
    const zoomBy=f=>{zoom=Math.max(.45,Math.min(5,zoom*f));draw();};
    const reset=()=>{yaw=-.60;pitch=-.45;zoom=1;panX=panY=0;draw();};
    toolbar.append(button('−',()=>zoomBy(.83)),button('+',()=>zoomBy(1.2)),button('Reset view',reset));
    toolbar.children[0].ariaLabel='Zoom out';toolbar.children[1].ariaLabel='Zoom in';
    const points=new Map();
    canvas.addEventListener('pointerdown',e=>{canvas.focus();canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);});
    canvas.addEventListener('pointermove',e=>{
      const old=points.get(e.pointerId);if(!old)return;
      const other=[...points].find(([id])=>id!==e.pointerId)?.[1];
      if(other){const before=Math.hypot(old[0]-other[0],old[1]-other[1]),after=Math.hypot(e.clientX-other[0],e.clientY-other[1]);if(before>0)zoomBy(after/before);}
      else if(e.shiftKey||e.buttons===2){panX+=(e.clientX-old[0])*2/canvas.clientWidth;panY-=(e.clientY-old[1])*2/canvas.clientHeight;}
      else{yaw+=(e.clientX-old[0])*.012;pitch+=(e.clientY-old[1])*.012;}
      points.set(e.pointerId,[e.clientX,e.clientY]);draw();
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>points.delete(e.pointerId));
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    canvas.addEventListener('wheel',e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0015));},{passive:false});
    canvas.addEventListener('keydown',e=>{const keys={ArrowLeft:()=>yaw-=.15,ArrowRight:()=>yaw+=.15,ArrowUp:()=>pitch-=.15,ArrowDown:()=>pitch+=.15,'+':()=>zoomBy(1.2),'=':()=>zoomBy(1.2),'-':()=>zoomBy(.83),Home:reset};if(keys[e.key]){e.preventDefault();keys[e.key]();draw();}});
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();hint.textContent='Graphics context lost. Reopen the model to retry.';});
    ro=new ResizeObserver(draw);ro.observe(canvas);draw();return cleanup;
  }catch(e){cleanup();host.replaceChildren(el('p',{className:'notice',textContent:e.message}));return ()=>{};}
}
const style=el('style',{textContent:`
.model725-shell{background:#13161a;border:1px solid #373b40;border-radius:5px;overflow:hidden;margin-bottom:14px;color:#fff}
.model725-canvas{display:block;width:100%;height:clamp(250px,42vh,430px);touch-action:none;cursor:grab;outline-offset:-3px}
.model725-canvas:active{cursor:grabbing}.model725-tools{display:flex;justify-content:center;gap:7px;padding:9px;border-top:1px solid #373b40}
.model725-tools .btn{min-height:36px;padding:7px 13px;font-size:13px}.model725-hint{text-align:center;color:#bbb;padding:0 10px 10px;font-size:12px}
.model725-viewbutton{width:100%;margin-top:8px}.model725-viewarea{margin:12px 0}.model725-admin{margin-top:22px}.model725-admin h2{margin-bottom:12px}.model725-admin .btns{flex-wrap:wrap}.model725-admin label{display:grid;gap:5px}.model725-admin .msg{overflow-wrap:anywhere}.model725-admin select,.model725-admin input{max-width:100%;width:100%}
`});document.head.append(style);
let ids=new Set(),idsReady=false,detailCleanup=()=>{},detailRun=0,currentId=null,autoPending=false;
const detailBody=document.querySelector('#detailBody');
function closeViewer(){detailRun++;detailCleanup();detailCleanup=()=>{};}
async function openModel(host,id,admin=false){
  const model=await modelAPI('?id='+encodeURIComponent(id)+(admin?'&admin=1':''));
  const r=await fetch(model.url);if(!r.ok)throw Error('Could not load the model. Try again.');
  return parseSTL(await r.arrayBuffer());
}
function attachDetail(id,auto=false){
  if(!detailBody||currentId!==id||document.querySelector('#part')?.hidden)return;
  if(auto)autoPending=true;
  if(!idsReady||!ids.has(id))return;
  const mount=detailBody.querySelector('#partModelMount'),photo=detailBody.querySelector('.part-photo');if(!mount)return;
  const existing=mount.querySelector('.model725-viewarea');
  if(existing){const toggle=existing.querySelector('.model725-viewbutton');if(autoPending&&toggle&&!toggle.dataset.open&&!toggle.disabled){autoPending=false;toggle.click()}return}
  const area=el('div',{className:'model725-viewarea'}),holder=el('div');
  const toggle=button('View 3D model',async()=>{
    if(toggle.dataset.open){closeViewer();holder.replaceChildren();if(photo)photo.hidden=false;delete toggle.dataset.open;toggle.textContent='View 3D model';return;}
    closeViewer();const run=detailRun;toggle.disabled=true;toggle.textContent='Loading 3D model…';
    try{const vertices=await openModel(holder,id);if(run!==detailRun||currentId!==id||!mount.isConnected)return;detailCleanup=viewer(holder,vertices);if(photo)photo.hidden=true;toggle.dataset.open='1';toggle.textContent='Show product photo';}
    catch(e){if(run===detailRun&&currentId===id){holder.replaceChildren(el('p',{className:'notice',textContent:e.message}));toggle.textContent='Retry 3D model';}}
    finally{if(run===detailRun&&currentId===id)toggle.disabled=false;}
  },'btn dark model725-viewbutton');
  area.append(holder,toggle);mount.append(area);
  if(autoPending){autoPending=false;toggle.click()}
}
function addBadges(){
  for(const card of document.querySelectorAll('#products .product,#latest .product')){
    const id=card.querySelector('[data-detail]')?.dataset.detail,body=card.querySelector('.product-body');
    const existing=card.querySelector('.model725-cardbutton');
    if(!ids.has(id)){existing?.remove();continue;}
    if(body&&!existing){const b=button('View 3D',e=>{e.stopPropagation();if(typeof window.detail==='function')window.detail(id,true)},'btn light model725-viewbutton model725-cardbutton');body.append(b);}
  }
}
async function refreshIDs(){try{const r=await modelAPI();ids=new Set(r.ids);idsReady=true;addBadges();if(currentId)attachDetail(currentId)}catch{/* Existing shop remains available without model storage. */}}
for(const target of ['#products','#latest']){const node=document.querySelector(target);if(node)new MutationObserver(addBadges).observe(node,{childList:true,subtree:true});}
document.addEventListener('725:product-page',e=>{const {id,auto}=e.detail;if(id!==currentId){closeViewer();currentId=id;autoPending=false}if(id)attachDetail(id,auto)});
// The base script can open a direct product link before this add-on loads.
if(!document.querySelector('#part')?.hidden){try{if(location.hash.startsWith('#part/'))currentId=decodeURIComponent(location.hash.slice(6))}catch{}}
refreshIDs();

const adminInventory=document.querySelector('#adminInventory'),form=document.querySelector('#productForm');
if(adminInventory&&form){
  const panel=el('section',{className:'panel model725-admin'}),title=el('h2',{textContent:'3D model attachments'});
  const select=el('select',{ariaLabel:'Select a saved listing'}),file=el('input',{type:'file',accept:'.stl',ariaLabel:'STL model file'}),status=el('p',{className:'msg',role:'status'}),preview=el('div');
  const info=el('p',{className:'notice',textContent:'Save your part listing first. Upload an STL preview (up to 20 MB, 400,000 triangles). Visitors can rotate the model, but anyone who can view a model may be able to copy its geometry. Use a simplified preview for proprietary parts.'});
  let inventory=[],attached=new Map(),previewCleanup=()=>{},pendingFile=null,busy=false,version=0;
  function clearPreview(){version++;previewCleanup();previewCleanup=()=>{};preview.replaceChildren();}
  const upload=button('Save model',async()=>{
    const id=select.value,f=pendingFile;if(!id||!f||busy)return;
    busy=true;sync();message(status,'Uploading model…');
    try{
      const prep=await modelAPI('',{action:'prepare',id,filename:f.name,size:f.size});
      const payload=new FormData();payload.append('cacheControl','3600');payload.append('',new Blob([f],{type:'application/octet-stream'}),f.name);
      const response=await fetch(prep.url,{method:'PUT',body:payload,headers:{'x-upsert':'false'}});
      if(!response.ok)throw Error('Upload failed. Check model storage and file size.');
      await modelAPI('',{action:'commit',id,path:prep.path,filename:f.name});
      pendingFile=null;file.value='';await load();await refreshIDs();message(status,'3D model saved.');
    }catch(e){message(status,e.message,true);}finally{busy=false;sync();}
  },'btn');
  const view=button('Preview saved model',async()=>{
    if(!select.value||busy)return;clearPreview();const run=version;message(status,'Loading saved model…');
    try{const verts=await openModel(preview,select.value,true);if(run!==version)return;previewCleanup=viewer(preview,verts);message(status,'');}catch(e){if(run===version)message(status,e.message,true);}
  });
  const remove=button('Remove model',async()=>{
    if(!select.value||busy||!confirm('Remove the 3D model from this listing?'))return;
    busy=true;sync();try{await modelAPI('',{action:'remove',id:select.value});clearPreview();await load();await refreshIDs();message(status,'Model removed.');}catch(e){message(status,e.message,true);}finally{busy=false;sync();}
  });
  function sync(){const id=select.value,has=attached.has(id);select.disabled=file.disabled=busy;upload.disabled=busy||!id||!pendingFile;view.disabled=remove.disabled=busy||!has;}
  function selected(){pendingFile=null;file.value='';clearPreview();message(status,attached.has(select.value)?'Attached: '+attached.get(select.value):select.value?'No model attached.':'Select a saved listing.');sync();}
  async function load(){const keep=select.value;try{const r=await modelAPI('?admin=1');inventory=r.products;attached=new Map(r.models.map(m=>[m.product_id,m.filename]));select.replaceChildren(el('option',{value:'',textContent:'Choose a saved part…'}),...inventory.map(p=>el('option',{value:p.id,textContent:p.title+' · '+p.category+(attached.has(p.id)?' · 3D attached':'')})));if(inventory.some(p=>p.id===keep))select.value=keep;else if(keep)selected();sync();}catch(e){message(status,e.message,true);}}
  file.onchange=async()=>{
    clearPreview();pendingFile=null;sync();const f=file.files[0];if(!f)return;const run=version;
    try{if(!/\.stl$/i.test(f.name)||f.size>MAX)throw Error('Choose an STL file up to 20 MB.');const verts=parseSTL(await f.arrayBuffer());if(run!==version)return;previewCleanup=viewer(preview,verts);pendingFile=f;message(status,'Preview loaded. Save model to attach it to the selected listing.');}
    catch(e){if(run===version){file.value='';message(status,e.message,true);}}finally{sync();}
  };
  select.onchange=selected;
  panel.append(title,el('div',{className:'form'},info,el('label',{},'Part listing',select),el('label',{},'STL file',file),el('div',{className:'btns'},upload,view,remove),status,preview));
  form.closest('.panel').after(panel);
  // Keep the attachment panel within the same inventory column.
  const parent=form.closest('.panel'),wrapper=el('div');parent.before(wrapper);wrapper.append(parent,panel);
  const originalLoad=window.loadAdmin;
  if(typeof originalLoad==='function')window.loadAdmin=async function(...args){const result=await originalLoad.apply(this,args);if(!document.querySelector('#admin')?.hidden)await load();return result;};
  const originalEdit=window.editProduct;
  if(typeof originalEdit==='function')window.editProduct=function(id){originalEdit.call(this,id);if(inventory.some(p=>p.id===id)){select.value=id;selected();}};
  const adminPage=document.querySelector('#admin');new MutationObserver(()=>{if(adminPage.hidden){clearPreview();pendingFile=null;file.value='';select.replaceChildren();inventory=[];attached.clear();sync();}else load();}).observe(adminPage,{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('725:product-deleted',e=>{if(select.value===e.detail.id){select.value='';selected()}refreshIDs()});
  if(!adminPage.hidden)load();sync();
}
})();
