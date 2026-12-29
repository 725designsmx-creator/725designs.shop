import assert from 'node:assert/strict';
import {buildEbayClient} from '../lib/ebay-browse.mjs';
import {defaults} from '../lib/inventory-rules.mjs';
const id=n=>'v1|'+n+'|0';
const fresh={title:'Honda CRF450R OEM cylinder head',conditionId:'1000',buyingOptions:['FIXED_PRICE'],price:{value:'300.00',currency:'USD'},shippingOptions:[{shippingCostType:'FIXED',shippingCost:{value:'20.00',currency:'USD'}}]};
const summary=[{...fresh,itemId:id(1)},{...fresh,itemId:id(2),conditionId:'3000'},{...fresh,itemId:id(3),conditionId:'1500'},{...fresh,itemId:id(4),buyingOptions:['FIXED_PRICE','AUCTION']},{...fresh,itemId:id(5)},{...fresh,itemId:id(6)},{...fresh,itemId:id(7)},{...fresh,itemId:id(1)},{...fresh,itemId:id(8)}];
let tokens=0,details=0,searches=0;
const makeDetail=n=>({...fresh,itemId:id(n),brand:'Honda',estimatedAvailabilities:[{estimatedAvailabilityStatus:'IN_STOCK',estimatedAvailableQuantity:3}],localizedAspects:[{name:'Compatible Make',value:'Honda'}],seller:{username:'do-not-return'},description:'do-not-return',image:{imageUrl:'https://example.invalid'}});
const mock=async(uri,opts)=>{
 const u=new URL(uri);
 if(u.pathname.endsWith('/token')){tokens++;assert.match(opts.headers.Authorization,/^Basic /);return Response.json({access_token:'private-token',expires_in:7200})}
 assert.equal(opts.headers.Authorization,'Bearer private-token');
 if(u.pathname.endsWith('/search')){searches++;assert.match(u.searchParams.get('filter'),/conditionIds:\{1000\}/);assert.equal(u.searchParams.get('q'),'Honda CRF450R cylinder head');return Response.json({total:100,itemSummaries:summary})}
 details++;const n=Number(decodeURIComponent(u.pathname.split('/').at(-1)).split('|')[1]);const d=makeDetail(n);
 if(n===5)d.conditionId='3000';
 if(n===6)d.estimatedAvailabilities=[];
 if(n===7)d.brand='Unknown offbrand';
 if(n===8)d.title='Honda CRF450R cylinder head gasket';
 return Response.json(d);
};
const preview=buildEbayClient({EBAY_CLIENT_ID:'id',EBAY_CLIENT_SECRET:'secret'},mock);
const query={make:'Honda',model:'CRF450R',type:'cylinder head'};
const result=await preview(query,defaults);
assert.equal(result.checked,5);assert.equal(result.accepted,1);assert.equal(result.rejected,4);assert.equal(result.skipped,4);
const good=result.rows.find(r=>r.accepted);assert.equal(good.condition,'New');assert.equal(good.quantity,3);assert.equal(good.landed_cents,32000);assert.equal(good.price_cents,38400);assert.equal(good.supplier_url,'https://www.ebay.com/itm/1');
assert.ok(!JSON.stringify(result).includes('do-not-return'));assert.ok(!JSON.stringify(result).includes('private-token'));
await preview(query,defaults);assert.equal(tokens,1);assert.equal(searches,2);assert.equal(details,10);
await assert.rejects(()=>preview({...query,make:'Offbrand'},defaults),/approved make/);
console.log('PASS: factory-new only, no auctions, duplicate removal, detail condition/quantity/brand recheck, no seller content or credentials, OAuth cache and markup.');
