import assert from 'node:assert/strict';
import {compareEquivalent,buildEbayClient} from '../lib/ebay-browse.mjs';
import {defaults} from '../lib/inventory-rules.mjs';
const row=(n,mpn,brand,bundle,price,shipping)=>({accepted:true,part_number:mpn,brand,bundle,model_match:true,inbound_shipping:shipping,item_price_cents:price,landed_cents:price+(shipping??0)*100,supplier_url:'https://www.ebay.com/itm/'+n,title:'Honda CRF450R OEM cylinder head'});
const records=[row(1,'12010-MEN-A70','Honda','bare',20000,20),row(2,'12010-MEN-A70','Honda','bare',40000,0),row(3,'12010-MEN-A70','Honda','loaded',90000,10),row(4,'12010-MEN-A90','Honda','bare',80000,0),row(5,'12010-MEN-A70','Honda','bare',8000,null),row(6,'12010-MEN-A70','Vertex','bare',80000,0),{...row(7,'12010-MEN-A70','Honda','bare',90000,0),model_match:false},row(8,'','Honda','bare',10000,0)];
const [group]=compareEquivalent(records,'Honda','cylinder head','CRF450R',{fee_percent:3,extra_cost_dollars:5,min_profit_dollars:25,min_margin_percent:12});
assert.equal(group.offers,2);assert.equal(group.low.landed_cents,22000);assert.equal(group.high.item_price_cents,40000);assert.equal(group.target_cents,40000);assert.equal(group.gross_spread_cents,18000);assert.equal(group.estimated_contribution_cents,16300);assert.equal(group.meets_floor,true);
assert.equal(compareEquivalent([records[0],records[2]],'Honda','cylinder head','CRF450R').length,0);
const sorts=[];
const id=n=>'v1|'+n+'|0';
const base={title:'Honda CRF450R OEM bare cylinder head',conditionId:'1000',buyingOptions:['FIXED_PRICE'],shippingOptions:[{shippingCostType:'FIXED',shippingCost:{value:'20.00',currency:'USD'}}]};
const item=(n,price)=>({...base,itemId:id(n),price:{value:price,currency:'USD'}});
const mock=async(uri)=>{
 const u=new URL(uri);
 if(u.pathname.endsWith('/token'))return Response.json({access_token:'fake',expires_in:7200});
 if(u.pathname.endsWith('/search')){const sort=u.searchParams.get('sort')||'';sorts.push(sort);assert.match(u.searchParams.get('filter'),/conditionIds:\{1000\}/);assert.match(u.searchParams.get('q'),/12010-MEN-A70/);return Response.json({total:10,itemSummaries:sort==='price'?[item(1,'200.00')]:sort==='-price'?[item(2,'400.00')]:[item(1,'200.00'),item(2,'400.00')]});}
 const n=decodeURIComponent(u.pathname.split('/').at(-1)).split('|')[1];
 return Response.json({...item(n,n==='1'?'200.00':'400.00'),brand:'Honda',mpn:'12010-MEN-A70',estimatedAvailabilities:[{estimatedAvailabilityStatus:'IN_STOCK',estimatedAvailableQuantity:2}],seller:{username:'never-return'}});
};
const preview=buildEbayClient({EBAY_CLIENT_ID:'mock',EBAY_CLIENT_SECRET:'mock'},mock);
const result=await preview({make:'Honda',type:'cylinder head',model:'CRF450R',mpn:'12010-MEN-A70',compare:true},defaults);
assert.deepEqual(sorts.sort(),['','-price','price'].sort());assert.equal(result.checked,2);assert.equal(result.comparisons.length,1);assert.equal(result.comparisons[0].target_cents,40000);assert.equal(result.comparisons[0].low.landed_cents,22000);assert.equal(result.preview_only,true);assert.ok(!JSON.stringify(result).includes('never-return'));
console.log('PASS: both price extremes, exact part-number grouping, brand/bundle/model separation, lowest delivered cost, highest competitor item price, fee estimate, and no seller data.');
