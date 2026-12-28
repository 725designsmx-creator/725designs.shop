import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const base=path.dirname(fileURLToPath(import.meta.url));
const target=process.argv[2]||'public/index.html';
let html=fs.readFileSync(target,'utf8');
const read=name=>fs.readFileSync(path.join(base,'patch',name),'utf8');
function replaceOnce(before,after){if(html.split(before).length!==2)throw Error('Expected exactly one anchor: '+before.slice(0,100));html=html.replace(before,()=>after)}
if(html.includes('id="agentMonitorPanel"'))throw Error('Monitoring UI already present.');
replaceOnce('</head><body>','<style id="inventory-monitor-style">\n'+read('monitor-style.css')+'</style>\n</head><body>');
const panelAnchor='<section class="owner-box agent-section"><h3>Recent scans</h3>';
replaceOnce(panelAnchor,read('monitor-panel.html')+panelAnchor);
replaceOnce('let agentData=null,agentBusy=false,agentVersion=0;', 'let agentData=null,agentBusy=false,agentVersion=0;\n'+read('monitor-script.js'));
replaceOnce('function clearAgent(){agentVersion++;','function clearAgent(){clearMonitor();agentVersion++;');
replaceOnce('async function loadAgent(){if(!owner)return;','async function loadAgent(){if(!owner)return;void loadMonitor();');
replaceOnce("scan.staged+' pending candidates staged or refreshed. No products published.'","scan.staged+' pending candidates staged or refreshed. '+scan.monitored+' tracked; '+scan.alerts+' flagged. No products published.'");
fs.writeFileSync(target,html);
console.log('Monitoring UI installed: '+target);
