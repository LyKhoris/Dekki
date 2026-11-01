import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { command, imageRequest } from '../src/backend/commands'
import { Store } from '../src/backend/store'
import { Pixiv } from '../src/backend/pixiv'
import { Crawler } from '../src/backend/crawler'
import { Images } from '../src/backend/images'
import { defaults, validate, type Command, type Snapshot, type WorkPage } from '../src/shared/contract'
const work=(id:number)=>({id,type:'illust',title:'Example',user:{name:'Artist'},tags:[],image_urls:{medium:`https://i.pximg.net/${id}_thumb.jpg`,large:`https://i.pximg.net/${id}_full.jpg`},meta_single_page:{original_image_url:`https://i.pximg.net/${id}_original.jpg`},create_date:new Date().toISOString(),width:100,height:100,total_bookmarks:id,total_view:100,x_restrict:0})
async function library(options:{directory?:string;ids?:number[];fetch?:typeof fetch;unlink?:typeof unlink;palette?:(file:string)=>Promise<string>;nativePalette?:boolean}={}) {
 const directory=options.directory||mkdtempSync(join(tmpdir(),'dekki-cache-'))
 const cache=join(directory,'cache');await mkdir(cache,{recursive:true})
 const store=new Store(directory)
 const api=new Pixiv(async()=>null,()=>{}, {fetch:async input=>String(input).includes('/auth/token')?Response.json({access_token:'fake',refresh_token:'fake',expires_in:3600}):Response.json({illusts:(options.ids||[1,2,3]).map(work),next_url:null}),sleep:async()=>{}})
 await api.authorize('fake','fake')
 const images=new Images(store,cache,()=>{}, options.nativePalette ? undefined : {fetch:options.fetch||(()=>{throw Error('offline')}),unlink:options.unlink||unlink,palette:options.palette|| (async file=>{const {dominant}=await sharp(file).stats();return `rgb(${dominant.r} ${dominant.g} ${dominant.b})`})})
 const crawler=new Crawler(store,api,()=>{})
 const services={store,api,crawler,images,changed:()=>{}}
 return {directory,cache,init:()=>images.init(),run:(c:Command)=>{validate(c);return command(c,services)},image:(work:string,kind:'thumb'|'full'|'original'='thumb')=>imageRequest({work,page:0,kind},{images}),snapshot:()=>command({op:'snapshot'},services) as Promise<Snapshot>,close:async(retain=false)=>{crawler.stop();images.stop();while(!images.idle||!crawler.idle)await new Promise(r=>setTimeout(r,5));store.close();if(!retain)rmSync(directory,{recursive:true,force:true})}}
}
const bytes=(value:Uint8Array)=>new Response(new ReadableStream({start(controller){controller.enqueue(value);controller.close()}}))
const originals:typeof fetch=async()=>bytes(new Uint8Array(60*1024*1024))
test('failed eviction preserves tracked bytes and metadata, then a later retry actually removes the file',async()=>{
 let deny=true
 const app=await library({fetch:originals,unlink:async path=>{if(deny){const e=new Error('denied') as NodeJS.ErrnoException;e.code='EACCES';throw e}return unlink(path)}})
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  const first=await app.image('1','original');await app.image('2','original')
  await assert.rejects(app.run({op:'preferences',value:{...defaults,cacheGiB:0.1}}),/free space|permissions|storage/i)
  assert.ok(existsSync(first),'a failed unlink must not claim the file disappeared')
  deny=false
  await app.run({op:'preferences',value:{...defaults,cacheGiB:0.1}})
  assert.equal(readdirSync(app.cache).filter(f=>!f.endsWith('.part')).length,1,'retry still knows which excess file to remove')
  assert.equal(((await app.run({op:'works',deck,offset:0,limit:20})) as WorkPage).total,3)
 }finally{await app.close()}
})
async function until(check:()=>boolean|Promise<boolean>){const end=performance.now()+2500;while(performance.now()<end){if(await check())return;await new Promise(r=>setTimeout(r,20))}assert.fail('durable image recovery did not settle')}
test('missing-thumbnail access retains a durable recovery job across offline failure and reopen',async()=>{
 const png=await sharp({create:{width:2,height:2,channels:3,background:'#c04060'}}).png().toBuffer()
 let online=true
 let app=await library({fetch:async()=>{if(!online)throw Error('offline');return bytes(png)}})
 try{
  await app.run({op:'search',tags:['example']})
  const first=await app.image('1')
  await unlink(first);online=false
  await assert.rejects(app.image('1'),/offline/)
  const directory=app.directory;await app.close(true)
  online=true;app=await library({directory,fetch:async()=>bytes(png)})
  await app.init()
  await until(()=>existsSync(first))
  assert.equal((await app.snapshot()).decks[0]!.count,3)
 }finally{await app.close()}
})
test('interrupted palette work completes from the cached thumbnail without refetch or repeated decoding',async()=>{
 const png=await sharp({create:{width:2,height:2,channels:3,background:'#c04060'}}).png().toBuffer()
 let downloads=0,extractions=0
 const app=await library({fetch:async()=>{downloads++;return bytes(png)},palette:async()=>{if(++extractions===1)throw Error('interrupted decode');return 'rgb(192 64 96)'}})
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await assert.rejects(app.image('1'),/interrupted/)
  await app.image('1')
  const works=await app.run({op:'works',deck,offset:0,limit:20}) as WorkPage
  assert.equal(works.works.find(w=>w.id==='1')!.palette,'rgb(192 64 96)')
  await app.image('1')
  assert.equal(downloads,1);assert.equal(extractions,2,'a completed palette is reused on later accesses')
 }finally{await app.close()}
})
test('shared cached art and global Keep survive budget pressure, and unkeep promptly reapplies the evictable budget',async()=>{
 let downloads=0
 const app=await library({fetch:async(...args)=>{downloads++;return originals(...args)}})
 try{
  const first=await app.run({op:'search',tags:['first']}) as {deck:string}
  await app.run({op:'keep',work:'1',value:true});await app.run({op:'keep',work:'2',value:true})
  const one=await app.image('1','original');await app.image('2','original')
  const second=await app.run({op:'search',tags:['second']}) as {deck:string}
  assert.equal(await app.image('1','original'),one);assert.equal(downloads,2,'Deck membership shares the same artwork bytes')
  await app.run({op:'preferences',value:{...defaults,cacheGiB:0.1}})
  assert.equal(readdirSync(app.cache).length,2,'protected bytes can exceed the evictable budget')
  for(const deck of [first.deck,second.deck])assert.equal(((await app.run({op:'works',deck,offset:0,limit:20})) as WorkPage).works.find(w=>w.id==='1')!.kept,true)
  await app.run({op:'keep',work:'1',value:false});await app.run({op:'keep',work:'2',value:false})
  assert.equal(readdirSync(app.cache).length,1,'newly evictable artwork immediately returns to the budget')
  assert.equal((await app.snapshot()).decks.every(d=>d.count===3),true)
 }finally{await app.close()}
})

for (const obstruction of ['file', 'missing'] as const) test(`a ${obstruction} cache folder reports storage recovery while metadata survives and a later retry succeeds`,async()=>{
 const png=await sharp({create:{width:2,height:2,channels:3,background:'#c04060'}}).png().toBuffer()
 const app=await library({fetch:async()=>bytes(png)})
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  rmSync(app.cache,{recursive:true})
  if(obstruction==='file')await writeFile(app.cache,'not a directory')
  await assert.rejects(app.image('1'),/free space.*permissions/i)
  assert.equal(((await app.run({op:'works',deck,offset:0,limit:20})) as WorkPage).total,3)
  if(obstruction==='file')await unlink(app.cache)
  await mkdir(app.cache)
  assert.ok(existsSync(await app.image('1')))
 }finally{await app.close()}
})
test('shutdown waits for in-flight eviction accounting before closing the durable library',async()=>{
 let release!:()=>void,started!:()=>void
 const gated=new Promise<void>(r=>{release=r}),removing=new Promise<void>(r=>{started=r})
 let block=false
 const app=await library({fetch:originals,unlink:async path=>{if(block){started();await gated}return unlink(path)}})
 let closing:Promise<void>|undefined
 try{
  await app.run({op:'search',tags:['example']})
  await app.image('1','original');await app.image('2','original');block=true
  const changing=app.run({op:'preferences',value:{...defaults,cacheGiB:0.1}})
  await removing
  closing=app.close(true)
  const settled=Promise.all([changing,closing])
  await new Promise(r=>setImmediate(r));release()
  await settled
 }finally{release?.();if(closing)await closing;else await app.close(true);rmSync(app.directory,{recursive:true,force:true})}
})

test('cached-thumbnail palette recovery shares the bounded image-processing slots',async()=>{
 const png=await sharp({create:{width:2,height:2,channels:3,background:'#c04060'}}).png().toBuffer()
 let interrupted=true,active=0,peak=0
 const app=await library({ids:[1,2,3,4],fetch:async()=>bytes(png),palette:async()=>{
  if(interrupted)throw Error('interrupted')
  active++;peak=Math.max(peak,active)
  await new Promise(r=>setTimeout(r,20));active--
  return 'rgb(192 64 96)'
 }})
 try{
  await app.run({op:'search',tags:['example']})
  for(const id of ['1','2','3','4'])await assert.rejects(app.image(id),/interrupted/)
  interrupted=false
  await Promise.all(['1','2','3','4'].map(id=>app.image(id)))
  assert.ok(peak<=3,'recovery must not fan out unbounded concurrent decoding')
 }finally{await app.close()}
})


test('thumbnail indexing publishes three cached art swatches through Work and Deck queries',async t=>{
 const pixels=Buffer.alloc(30*10*3)
 for(let pixel=0;pixel<300;pixel++){
  const color=pixel%30<10?[20,24,32]:pixel%30<20?[112,128,144]:[220,40,72]
  color.forEach((value,channel)=>{pixels[pixel*3+channel]=value})
 }
 const png=await sharp(pixels,{raw:{width:30,height:10,channels:3}}).png().toBuffer()
 let downloads=0
 t.mock.method(globalThis,'fetch',async()=>{downloads++;return bytes(png)})
 const app=await library({ids:[1],nativePalette:true})
 try{
  const {deck}=await app.run({op:'search',tags:['example']}) as {deck:string}
  await app.image('1')
  const first=await app.run({op:'works',deck,offset:0,limit:20}) as WorkPage
  const palette=first.works[0]!.palette!
  const swatches=palette.match(/rgb\(\d+ \d+ \d+\)/g)!
  assert.equal(swatches.length,3,'deep, dominant and accent are available without renderer image analysis')
  const deep=swatches[0]!.match(/\d+/g)!.map(Number)
  const accent=swatches[2]!.match(/\d+/g)!.map(Number)
  assert.ok(Math.max(...deep)<70,'deep swatch comes from the dark region')
  assert.ok(accent[0]!>160&&accent[1]!<90,'accent retains the bright red artwork region')
  assert.equal((await app.snapshot()).decks[0]!.palette,palette)
  await app.image('1')
  assert.equal(downloads,1,'repeat access reuses thumbnail and its cached palette')
 }finally{await app.close()}
})
