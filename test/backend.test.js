import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,ALLOWED_ORIGIN} from '../supabase/functions/workouts/handler.js';
import {summarize,today,yearOf} from '../supabase/functions/workouts/domain.js';
import {createApi} from '../client-api.js';
function fixture(){
 const rows=new Map();let date='2026-11-27';
 const store={authenticate:async token=>token==='valid-session'?{participant_id:'person1'}:null,today:async()=>date,list:async()=>[...rows.values()],byKey:async key=>[...rows.values()].find(x=>x.request_key===key),get:async id=>rows.get(id),insert:async v=>{const old=[...rows.values()].find(x=>x.request_key===v.request_key);if(old)return old.id;const id=crypto.randomUUID();rows.set(id,{...v,id,created_at:new Date().toISOString()});return id;},update:async(id,v)=>rows.set(id,{...rows.get(id),...v}),remove:async id=>rows.delete(id)};
 const handler=createHandler(store);
 const transport=async(url,opts)=>handler(new Request(url,{...opts,headers:{...opts.headers,origin:ALLOWED_ORIGIN}}));
 return {api:createApi('https://example.com/functions/v1/workouts',transport,async()=>'valid-session'),rows,handler,store,setDate:v=>date=v};
}
const valid=()=>({participant_id:'person1',activity_type:'йога',activity_date:'2026-11-27',comment:'<img src=x onerror=alert(1)>',request_key:crypto.randomUUID()});
test('two independent clients see the same saved data and repeated creation is idempotent',async()=>{const f=fixture(),v=valid();const a=await f.api('/api/workouts','POST',v);const b=await f.api('/api/workouts','POST',v);assert.equal(a.id,b.id);const state=await f.api('/api/state');assert.equal(state.workouts.length,1);assert.equal(state.today,'2026-11-27');assert.equal(state.workouts[0].comment,v.comment);});
test('concurrent retries create one row',async()=>{const f=fixture(),v=valid();const r=await Promise.all([f.api('/api/workouts','POST',v),f.api('/api/workouts','POST',v)]);assert.equal(r[0].id,r[1].id);assert.equal(f.rows.size,1);});
test('invalid dates and fields rejected without persisting',async()=>{const f=fixture();for(const changes of [{activity_date:'2026-11-22'},{activity_date:'2026-11-28'},{activity_date:'2026-02-30'},{comment:'x'.repeat(301)},{activity_type:'другое',custom_activity:''},{participant_id:'outsider'}])await assert.rejects(f.api('/api/workouts','POST',{...valid(),...changes}));assert.equal(f.rows.size,0);});
test('owner/current week restrictions and deletion',async()=>{const f=fixture(),v=valid(),{id}=await f.api('/api/workouts','POST',v);await assert.rejects(f.api('/api/workouts/'+id,'DELETE',{participant_id:'person2'}));await f.api('/api/workouts/'+id,'PUT',{...v,activity_type:'бег'});assert.equal(f.rows.get(id).activity_type,'бег');f.setDate('2026-11-30');await assert.rejects(f.api('/api/workouts/'+id,'PUT',v));await assert.rejects(f.api('/api/workouts/'+id,'DELETE',v));f.setDate('2026-11-27');await f.api('/api/workouts/'+id,'DELETE',v);assert.equal(f.rows.size,0);});
test('disallowed origins, malformed JSON and methods',async()=>{const {handler}=fixture();assert.equal((await handler(new Request('https://example.com',{method:'POST',headers:{origin:'https://other.com'},body:'{}'}))).status,403);assert.equal((await handler(new Request('https://example.com',{method:'POST',body:'{'}))).status,400);assert.equal((await handler(new Request('https://example.com'))).status,405);assert.equal((await handler(new Request('https://example.com',{method:'OPTIONS'}))).status,204);});
test('database failures never leak infrastructure details or report success',async()=>{const f=fixture();f.store.today=async()=>{throw Error('SECRET database password');};await assert.rejects(f.api('/api/state'),error=>!error.message.includes('SECRET'));});
test('client sends no keys or cookies and refuses missing configuration',async()=>{await assert.rejects(createApi('')('/api/state'));let opts;await createApi('https://example.com',async(url,o)=>{opts=o;return new Response('{"ok":true}');})('/api/state');assert.deepEqual(opts.headers,{'Content-Type':'application/json'});assert.equal(opts.credentials,'omit');});
test('Tyumen boundary, absent weeks, penalties, cross-year and ties',()=>{assert.equal(today(new Date('2026-11-29T19:00:00Z')),'2026-11-30');assert.equal(yearOf('2026-12-28'),2027);for(const count of [0,1,2,3]){const rows=Array.from({length:count},()=>({participant_id:'person1',activity_date:'2026-11-10'}));const state=summarize(rows,'2026-11-30');assert.equal(state.weeks[0].people[0].fine,count<2?100:0);assert.equal(state.weeks.at(-1).people[0].fine,null);assert.equal(state.weeks.filter(w=>w.closed).length,3);assert.equal(state.weeks[0].people[0].success,count>=2);}const tie=summarize(['person1','person2'].flatMap(participant_id=>[1,2].map(()=>({participant_id,activity_date:'2026-11-10'}))),'2026-11-16');assert.equal(tie.weeks[0].people[0].success,tie.weeks[0].people[1].success);});

test('anonymous clients cannot read or write; choosing another profile does not grant access',async()=>{
 const f=fixture();
 for(const action of ['state','create','delete']){
  const response=await f.handler(new Request('https://example.com',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,data:valid()})}));
  assert.equal(response.status,401);
 }
 await assert.rejects(f.api('/api/workouts','POST',{...valid(),participant_id:'person2'}),/свой профиль/);
 assert.equal(f.rows.size,0);
});
test('revoked membership blocks an otherwise valid session',async()=>{
 const f=fixture();f.store.authenticate=async()=>null;await assert.rejects(f.api('/api/state'));
});
