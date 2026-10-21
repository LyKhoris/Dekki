import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { command } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import type { Command, Snapshot } from '../src/shared/contract'
const work = (id: number) => ({ id, type:'illust',title:'Example',user:{name:'Artist'},tags:[],image_urls:{medium:'https://i.pximg.net/example.jpg',large:'https://i.pximg.net/example.jpg'},create_date:'2026-10-20T00:00:00Z',width:100,height:100,total_bookmarks:id,total_view:100,x_restrict:0 })
const page = (ids: number[], offset: number|null = null) => Response.json({illusts:ids.map(work),next_url:offset===null?null:'https://app-api.pixiv.net/v1/search/illust?offset='+offset})
async function library(fetch: (url:URL)=>Promise<Response>|Response, savedDirectory?: string) {
 const directory=savedDirectory || mkdtempSync(join(tmpdir(),'dekki-indexing-'))
 const store=new Store(directory)
 const api=new Pixiv(async()=>null,()=>{}, {fetch:async input=>String(input).includes('/auth/token')?Response.json({access_token:'fake',refresh_token:'fake',expires_in:3600}):fetch(new URL(String(input))),sleep:async()=>{}}, {read:()=>store.backoff(),write:until=>store.setBackoff(until)})
 await api.authorize('fake','fake')
 const crawler=new Crawler(store,api,()=>{},()=>{})
 const services={store,api,crawler,images:new Images(store,join(directory,'cache'),()=>{}),changed:()=>{}}
 return {directory,run:(c:Command)=>command(c,services),snapshot:()=>command({op:'snapshot'},services) as Promise<Snapshot>,close:(retain=false)=>{crawler.stop();store.close();if(!retain)rmSync(directory,{recursive:true,force:true})}}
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
async function until(check:()=>Promise<boolean>) { const end=Date.now()+5000;while(Date.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,20))}assert.fail('observable state did not settle') }
test('failed automatic catch-up retains Complete coverage and cards while reporting stale freshness',async()=>{
 let requests=0
 const app=await library(()=>++requests===1?page([1]):new Response('bad',{status:503}))
 try {
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'view',deck})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='error')
  const d=(await app.snapshot()).decks[0]!
  assert.equal(d.completeness,'Complete');assert.equal(d.freshness,'stale');assert.equal(d.count,1)
 }finally{app.close()}
})
test('catch-up runs before unfinished history, deduplicates arrivals and resumes the exact saved offset',async()=>{
 const urls:URL[]=[]
 const app=await library(url=>{urls.push(url);return urls.length===1?page([1,2],30):urls.length===2?page([2,3]):page([4])})
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.run({op:'job',deck,action:'pause'})
  await app.run({op:'search',tags:['example']})
  await app.run({op:'job',deck,action:'resume'})
  await until(async()=>(await app.snapshot()).decks[0]!.state==='idle')
  assert.equal(urls.length,3)
  assert.equal(urls[1]!.searchParams.get('start_date'),'2026-10-19')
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
