import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { command } from '../src/backend/commands'
import { restoreSession } from '../src/backend/session'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import type { Command, Snapshot } from '../src/shared/contract'
const work = (id: number) => ({ id, type:'illust',title:'Example',user:{name:'Artist'},tags:[],image_urls:{medium:'https://i.pximg.net/example.jpg',large:'https://i.pximg.net/example.jpg'},create_date:new Date().toISOString(),width:100,height:100,total_bookmarks:id,total_view:100,x_restrict:0 })
const page = (ids: number[], offset: number|null = null) => Response.json({illusts:ids.map(work),next_url:offset===null?null:'https://app-api.pixiv.net/v1/search/illust?offset='+offset})
async function library(fetch: (url:URL)=>Promise<Response>|Response, savedDirectory?: string, restoring: boolean | (()=>boolean) = false) {
 const directory=savedDirectory || mkdtempSync(join(tmpdir(),'dekki-indexing-'))
 const store=new Store(directory)
 const api=new Pixiv(async op=>restoring&&op==='read'?'saved-refresh':null,()=>{}, {fetch:async input=>String(input).includes('/auth/token')?typeof restoring==='function'&&restoring()?Promise.reject(new TypeError('offline')):Response.json({access_token:'fake',refresh_token:'fake',expires_in:3600}):fetch(new URL(String(input))),sleep:async()=>{}}, {read:()=>store.backoff(),write:until=>store.setBackoff(until)})
 if(!restoring)await api.authorize('fake','fake')
 const crawler=new Crawler(store,api,()=>{})
 const services={store,api,crawler,images:new Images(store,join(directory,'cache'),()=>{}),changed:()=>{}}
 return {directory,startup:()=>restoreSession(services),run:(c:Command)=>command(c,services),snapshot:()=>command({op:'snapshot'},services) as Promise<Snapshot>,close:(retain=false)=>{crawler.stop();store.close();if(!retain)rmSync(directory,{recursive:true,force:true})}}
}
test('opening an unfinished paused Deck preserves explicit pause and historical coverage',async()=>{
 const app=await library(()=>page([1],30))
 try {
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'job',deck,action:'pause'})
  await app.run({op:'search',tags:['example']})
  const d=(await app.snapshot()).decks[0]!
  assert.equal(d.state,'paused');assert.equal(d.completeness,'Indexing');assert.equal(d.freshness,'checking')
 }finally{app.close()}
})
async function until(check:()=>Promise<boolean>) { const end=performance.now()+5000;while(performance.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,20))}assert.fail('observable state did not settle') }
test('failed automatic catch-up retains Complete coverage and cards while reporting stale freshness',async()=>{
 let requests=0
 const app=await library(()=>++requests===1?page([1]):new Response('bad',{status:400}))
 try {
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'view',deck})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='error')
  const d=(await app.snapshot()).decks[0]!
  assert.equal(d.completeness,'Complete');assert.equal(d.freshness,'stale');assert.equal(d.count,1);assert.equal(d.failure,'protocol');assert.equal(d.retryAt,null)
 }finally{app.close()}
})
test('after restart catch-up runs before unfinished history, deduplicates arrivals and resumes the exact saved offset',async()=>{
 const urls:URL[]=[]
 const response=(url:URL)=>{urls.push(url);return urls.length===1?page([1,2],30):urls.length===2?page([2,3]):page([4])}
 let app=await library(response)
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'job',deck,action:'pause'})
  const directory=app.directory;app.close(true)
  app=await library(response,directory)
  assert.equal((await app.snapshot()).decks[0]!.state,'paused')
  await app.run({op:'search',tags:['example']})
  await app.run({op:'job',deck,action:'resume'})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  assert.equal(urls.length,3)
  assert.equal(urls[1]!.searchParams.get('start_date'),new Date(Date.now()-86400000).toISOString().slice(0,10))
  assert.equal(urls[1]!.searchParams.get('offset'),'0')
  assert.equal(urls[2]!.searchParams.get('start_date'),'1970-01-01')
  assert.equal(urls[2]!.searchParams.get('offset'),'30')
  const d=(await app.snapshot()).decks[0]!
  assert.equal(d.count,4);assert.equal(d.completeness,'Complete');assert.equal(d.freshness,'current');assert.ok(d.lastChecked)
 }finally{app.close()}
})

test('account rate-limit hints longer than an hour survive restart and block a different new Deck',async()=>{
 let calls=0
 let app=await library(()=>{calls++;return new Response('',{status:429,headers:{'retry-after':'7200'}})})
 try{
  await assert.rejects(app.run({op:'search',tags:['first']}),error=>(error as any).kind==='throttle'&&(error as any).retry>7_000_000)
  const directory=app.directory
  app.close(true)
  app=await library(()=>{calls++;return page([2])},directory)
  await assert.rejects(app.run({op:'search',tags:['second']}),error=>(error as any).kind==='throttle'&&(error as any).retry>7_000_000)
  assert.equal(calls,1);assert.equal((await app.snapshot()).decks.length,0)
 }finally{app.close()}
})
test('pausing an in-flight final page keeps the Deck paused after the atomic commit',async()=>{
 let release!:(r:Response)=>void
 let started!:()=>void
 const requested=new Promise<void>(r=>{started=r})
 let calls=0
 const app=await library(()=>++calls===1?page([1],30):new Promise<Response>(r=>{release=r;started()}))
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await requested
  await app.run({op:'job',deck,action:'pause'})
  release(page([2]))
  await until(async()=>(await app.snapshot()).decks[0]!.count===2)
  const d=(await app.snapshot()).decks[0]!
  assert.equal(d.state,'paused');assert.equal(d.completeness,'Complete')
 }finally{app.close()}
})
test('saturated catch-up at daily granularity remains Partial and stale with an actionable reason',async()=>{
 let calls=0
 const ranges:URL[]=[]
 const app=await library(url=>{ranges.push(url);return ++calls===1?page([1]):page([2],5000)})
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'view',deck})
  const end=Date.now()+25000
  let d=(await app.snapshot()).decks[0]!
  while(d.state!=='idle'&&Date.now()<end){await new Promise(r=>setTimeout(r,50));d=(await app.snapshot()).decks[0]!}
  assert.ok(ranges.every(url=>url.searchParams.get('end_date')!>url.searchParams.get('start_date')!),'even daily logical windows use non-zero-width API requests')
  assert.equal(d.state,'idle');assert.equal(d.completeness,'Partial');assert.equal(d.freshness,'stale');assert.match(d.reason||'',/saturat|incomplete/i);assert.equal(d.count,2)
 }finally{app.close()}
})

test('catch-up appends genuinely new membership to Custom order and preserves visits, ordering and checkpoints on reopen',async()=>{
 let calls=0
 let app=await library(()=>++calls===1?page([1,2]):page([2,3]))
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'reorder',deck,work:'1',before:'2'})
  await app.run({op:'view',deck})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  // A second visit establishes the first visit as the cutoff; only the arrival is new.
  await app.run({op:'view',deck})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  let d=(await app.snapshot()).decks[0]!
  assert.equal(d.newCount,1);assert.equal(d.sort,'custom')
  const directory=app.directory;app.close(true)
  app=await library(()=>page([2,3]),directory)
  d=(await app.snapshot()).decks[0]!
  assert.equal(d.newCount,1);assert.equal(d.sort,'custom');assert.equal(d.count,3);assert.equal(d.freshness,'current')
  const result=await app.run({op:'works',deck,offset:0,limit:20}) as any
  assert.deepEqual(result.works.map((w:any)=>w.id),['1','2','3'])
  assert.deepEqual(result.works.filter((w:any)=>w.isNew).map((w:any)=>w.id),['3'])
 }finally{app.close()}
})
test('offline paging preserves cards and resumes its committed offset automatically after backoff',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()})
 const offsets:string[]=[]
 const app=await library(url=>{offsets.push(url.searchParams.get('offset')!);if(offsets.length===1)return page([1],30);if(offsets.length===2)throw new TypeError('offline');return page([2])})
 try{
  await app.run({op:'search',tags:['example']})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='backoff')
  const offline=(await app.snapshot()).decks[0]!
  assert.equal(offline.count,1);assert.equal(offline.failure,'offline');assert.ok(offline.retryAt!>Date.now())
  t.mock.timers.tick(120000)
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  assert.deepEqual(offsets,['0','30','30']);assert.equal((await app.snapshot()).decks[0]!.count,2)
 }finally{app.close()}
})
test('opening a Deck cannot clear a login failure or destroy its saved page checkpoint',async()=>{
 let calls=0
 const app=await library(()=>++calls===1?page([1],30):calls===2?new Response('',{status:401}):page([2]))
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await until(async()=>(await app.snapshot()).decks[0]!.state==='needs-login')
  await app.run({op:'view',deck})
  const d=(await app.snapshot()).decks[0]!
  assert.equal(d.state,'needs-login');assert.equal(d.failure,'auth');assert.equal(d.retryAt,null);assert.equal(d.completeness,'Indexing');assert.equal(d.count,1);assert.match(d.reason||'',/sign in/i)
 }finally{app.close()}
})

test('Retry immediately clears a local failure delay but cannot bypass the persisted account throttle',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()})
 let calls=0
 const app=await library(()=>{
  calls++
  if(calls===1)return page([1],30)
  if(calls===2)return new Response('',{status:400})
  if(calls===3)return new Response('',{status:429,headers:{'retry-after':'7200'}})
  return page([2])
 })
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await until(async()=>(await app.snapshot()).decks[0]!.state==='error')
  await app.run({op:'job',deck,action:'resume'})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='backoff')
  assert.equal(calls,3,'Retry reached Pixiv immediately instead of waiting for a local protocol delay')
  await app.run({op:'job',deck,action:'resume'})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='backoff')
  assert.equal(calls,3,'Retry cannot issue another HTTP request during account backoff')
  t.mock.timers.tick(7200001)
  await app.run({op:'job',deck,action:'resume'})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  assert.equal(calls,4);assert.equal((await app.snapshot()).decks[0]!.count,2)
 }finally{app.close()}
})

test('successful startup restoration resumes saved login-blocked work without clearing an explicit pause',async()=>{
 let calls=0
 let app=await library(()=>++calls===1?page([1],30):calls===2?page([2],30):new Response('',{status:401}))
 try{
  const paused=await app.run({op:'search',tags:['paused']}) as {deck:string}
  await app.run({op:'job',deck:paused.deck,action:'pause'})
  const blocked=await app.run({op:'search',tags:['blocked']}) as {deck:string}
  await until(async()=>(await app.snapshot()).decks.find(d=>d.id===blocked.deck)!.state==='needs-login')
  const directory=app.directory;app.close(true)
  app=await library(()=>page([3]),directory,true)
  await app.startup()
  assert.notEqual((await app.snapshot()).decks.find(d=>d.id===blocked.deck)!.state,'needs-login')
  await until(async()=>(await app.snapshot()).decks.find(d=>d.id===blocked.deck)!.state==='idle')
  const snapshot=await app.snapshot()
  assert.equal(snapshot.session,'Signed in')
  assert.equal(snapshot.decks.find(d=>d.id===blocked.deck)!.count,2)
  assert.equal(snapshot.decks.find(d=>d.id===paused.deck)!.state,'paused')
 }finally{app.close()}
})

test('offline startup recovers previously login-blocked work automatically once saved-credential restoration can reach Pixiv',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()})
 let calls=0,offline=true
 let app=await library(()=>++calls===1?page([1],30):new Response('',{status:401}))
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await until(async()=>(await app.snapshot()).decks[0]!.state==='needs-login')
  const directory=app.directory;app.close(true)
  app=await library(()=>page([2]),directory,()=>offline)
  await app.startup()
  assert.notEqual((await app.snapshot()).decks[0]!.state,'needs-login')
  await until(async()=>(await app.snapshot()).decks[0]!.state==='backoff')
  assert.equal((await app.snapshot()).decks[0]!.count,1)
  offline=false;t.mock.timers.tick(120000)
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  const snapshot=await app.snapshot()
  assert.equal(snapshot.session,'Signed in');assert.equal(snapshot.decks[0]!.count,2);assert.equal(snapshot.decks[0]!.id,deck)
 }finally{app.close()}
})

for (const status of [408, 503]) for (const catchup of [false, true]) {
 test(`HTTP ${status} during ${catchup ? 'catch-up' : 'historical paging'} retains data and retries automatically`, async t => {
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const offsets:string[]=[]
  const app=await library(url=>{
   offsets.push(url.searchParams.get('offset')!)
   if(offsets.length===1)return page([1],catchup?null:30)
   if(offsets.length===2)return new Response('temporarily unavailable',{status})
   return page([2])
  })
  try {
   const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
   if(catchup)await app.run({op:'view',deck})
   await until(async()=>(await app.snapshot()).decks[0]!.state==='backoff')
   const paused=(await app.snapshot()).decks[0]!
   assert.equal(paused.count,1)
   assert.equal(paused.completeness,catchup?'Complete':'Indexing')
   if(catchup)assert.equal(paused.freshness,'stale')
   await new Promise(resolve=>setTimeout(resolve,1600))
   assert.equal(offsets.length,2,'the retry deadline prevents immediate repeated requests')
   t.mock.timers.tick(120000)
   await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
   const recovered=(await app.snapshot()).decks[0]!
   assert.equal(recovered.count,2);assert.equal(recovered.completeness,'Complete');assert.equal(recovered.freshness,'current')
   assert.deepEqual(offsets,catchup?['0','0','0']:['0','30','30'])
  } finally {app.close()}
 })
}


test('rate-limit metadata is machine-readable, durable and clears after healthy progress', async t => {
 t.mock.timers.enable({apis:['Date'],now:Date.now()})
 let calls=0
 let app=await library(()=>++calls===1?page([1],30):new Response('',{status:429,headers:{'retry-after':'7200'}}))
 try {
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  const healthy=(await app.snapshot()).decks[0]!
  assert.equal(healthy.failure,null);assert.equal(healthy.retryAt,null)
  await until(async()=>(await app.snapshot()).decks[0]!.state==='backoff')
  const limited=(await app.snapshot()).decks[0]!
  assert.equal(limited.failure,'throttle')
  assert.ok(limited.retryAt!>=Date.now()+7_199_000)
  const directory=app.directory;app.close(true)
  app=await library(()=>page([2]),directory)
  const reopened=(await app.snapshot()).decks[0]!
  assert.equal(reopened.failure,'throttle');assert.equal(reopened.retryAt,limited.retryAt)
  t.mock.timers.tick(7_200_001)
  await app.run({op:'job',deck,action:'resume'})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  const recovered=(await app.snapshot()).decks[0]!
  assert.equal(recovered.failure,null);assert.equal(recovered.retryAt,null);assert.equal(recovered.count,2)
 } finally {app.close()}
})
