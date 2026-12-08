import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, highestIds, fictionalExamples, missingExamples, duplicateHostIds, restoreComparisons } from '../public/placement-calculator.js';
const host = () => ({id:'fictional-a',name:'Fictional Host A',traffic:100,days:5,rate:10,price:2,cost:0.8,commission:10,travel:10});
test('fictional acceptance: commission changes contribution, not revenue',()=>{
 const a = host();
 assert.deepEqual(calculate(a),{units:50,margin:1.2,revenue:100,productCosts:40,commissionCost:10,travel:10,contribution:40});
 const b=calculate({...a,commission:20});
 assert.equal(b.revenue,100); assert.equal(b.commissionCost,20); assert.equal(b.contribution,30);
});
test('invalid assumptions are incomplete, and valid zeros and losses are retained',()=>{
 for (const patch of [{traffic:''},{traffic:-1},{traffic:Infinity},{days:8},{days:2.5},{rate:101},{commission:-1},{commission:' '},{cost:null},{price:true},{travel:'oops'}]) assert.equal(calculate({...host(),...patch}),null);
 assert.equal(calculate({...host(),rate:0}).contribution,-10);
 assert.equal(calculate({...host(),commission:100}).contribution,-50);
 assert.equal(calculate({...host(),traffic:0,days:0,rate:0,price:0,cost:0,commission:0,travel:0}).contribution,0);
 assert.equal(calculate({...host(),price:1,cost:2}).margin,-1);
});
test('highest contribution updates across hosts, ties, losses and incomplete inputs',()=>{
 const a=host(), b={...host(),id:'b',name:'Fictional Host B',commission:15};
 assert.deepEqual(highestIds([a,b]),['fictional-a']);
 assert.deepEqual(highestIds([{...a,commission:20},b]),['b']);
 assert.deepEqual(highestIds([a,{...b,commission:10}]),['fictional-a','b']);
 assert.deepEqual(highestIds([{...a,rate:0},{...b,rate:0,travel:20}]),['fictional-a']);
 assert.deepEqual(highestIds([{...a,traffic:''},{...b,name:' '}]),[]);
 assert.deepEqual(highestIds([]),[]);
});
test('fractional expectations retain precision; fictional examples are explicitly labeled',()=>{
 assert.equal(calculate({...host(),traffic:3,days:1,rate:50}).units,1.5);
 const samples=fictionalExamples();
 assert.equal(samples.length,2); assert.notEqual(samples[0].id,samples[1].id);
 for (const sample of samples) {assert.equal(sample.fictional,true);assert.match(sample.name,/Fictional/);assert.ok(calculate(sample));}
});

test('reloading examples recognizes legacy names and edited examples with stable keys', () => {
 const [a,b] = fictionalExamples();
 const {example, ...legacyA} = a;
 assert.deepEqual(missingExamples([legacyA]).map(row => row.example), ['b']);
 assert.deepEqual(missingExamples([legacyA,{...b,name:'Renamed example',travel:12}]), []);
});

test('matching manual scenarios are excluded while different assumptions can tie', () => {
 const a = {...host(), name:' Main  Office '};
 const duplicate = {...a,id:'duplicate',name:'main office',cost:'0.80'};
 const scenario = {...a,id:'scenario',cost:0.6,travel:20};
 assert.deepEqual([...duplicateHostIds([a,duplicate,scenario])], ['duplicate']);
 assert.deepEqual(highestIds([a,duplicate,scenario]), [a.id,scenario.id]);
});

test('ties match the displayed cents for negative estimates', () => {
 const a = {...host(),rate:0,travel:1.004};
 const b = {...a,id:'b',travel:1.005};
 assert.deepEqual(highestIds([a,b]), [a.id]);
});

test('restore preserves edits and drafts, skips repeated imports, and rejects malformed backups', () => {
 const a = host();
 const edited = {...a,travel:'12'};
 const draft = {...a,id:'draft',name:'',days:''};
 const backup = rows => JSON.stringify({format:'vending-scout-placement',version:1,entries:rows});
 const restored = restoreComparisons([edited],backup([a,draft]));
 assert.equal(restored.length,3);
 assert.deepEqual(restored[0],edited);
 assert.notEqual(restored[1].id,a.id);
 assert.equal(restored[1].travel,a.travel);
 assert.equal(restored[2].days,'');
 assert.deepEqual(restoreComparisons(restored,backup([a,draft])),restored);
 assert.throws(() => restoreComparisons([edited],backup([a,{...draft,travel:{}}])),/Invalid comparison/);
 assert.throws(() => restoreComparisons([],backup([a,a])),/Invalid comparison/);
 assert.throws(() => restoreComparisons([],'{}'),/Unsupported/);
 assert.equal(edited.travel,'12');
});
