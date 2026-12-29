import {evaluateFeed,defaults} from './inventory-rules.mjs';
import {monitorFeed,monitorDefaults} from './inventory-monitor.mjs';
const mk=(id,title,make,brand,type,cost,quantity,condition='new')=>({external_id:id,title,vehicle_make:make,part_brand:brand,part_type:type,condition,cost,inbound_shipping:0,quantity,supplier_url:'https://example.invalid/'+id});
export function monitorDemo(monitorRules=monitorDefaults,pricing=defaults){
 const initial={source_key:'725-monitor-demo',source_name:'Synthetic monitoring test',demo:true,complete_snapshot:true,items:[
  mk('d1','Suzuki Vertex piston kit (demo)','Suzuki','Vertex','piston kit',228.77,5),
  mk('d2','Honda KYB fork pair (demo)','Honda','KYB','fork pair',450,1,'used'),
  mk('d3','KTM WP rear shock (demo)','KTM','WP','rear shock',600,6),
  mk('d4','Yamaha OEM crankshaft (demo)','Yamaha','Yamaha','crankshaft',320,3),
  mk('d5','Kawasaki Showa front forks (demo)','Kawasaki','Showa','front forks',780,4,'used')
 ]};
 // Fictional products use the baseline proposed store price, with an example manual override on d3.
 const baseline=evaluateFeed(initial,pricing);
 const targets=baseline.rows.filter(r=>r.accepted).map(r=>({external_id:r.external_id,state:'draft_created',candidate:r,product:{...r.product,id:'demo-'+r.external_id,status:'active',cents:r.external_id==='d3'?69000:r.price_cents},source:{...r.source,pricing_mode:r.external_id==='d3'?'manual':'auto'}}));
 const next={...initial,items:[{...initial.items[0],quantity:1},{...initial.items[1],quantity:0,status:'sold'},{...initial.items[2],cost:680},{...initial.items[3],cost:295,quantity:8}]};
 const scan=evaluateFeed(next,pricing);
 return {demo:true,rows:monitorFeed(next,scan,targets,monitorRules,pricing),settings:monitorRules};
}
