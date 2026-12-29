// Optional local Git merge: add one script tag, preserving every existing page and other changes.
import fs from 'node:fs';
const path=process.argv[2]||'public/index.html';
const text=fs.readFileSync(path,'utf8');
if(text.includes('/ebay-inventory.js'))throw Error('Already installed; no changes made.');
if(!text.includes('id="agentFeedInfo"')||!text.includes('function renderAgentPreview(')||text.split('</body>').length!==2)throw Error('Inventory-agent anchors missing; no changes made.');
fs.writeFileSync(path,text.replace('</body>','<script src="/ebay-inventory.js"></script>\n</body>'));
