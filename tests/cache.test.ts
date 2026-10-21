import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs'
import { mkdir, unlink } from 'node:fs/promises'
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
async function library(options:{directory?:string;fetch?:typeof fetch;unlink?:typeof unlink;palette?:(file:string)=>Promise<string>}={}) {
 const directory=options.directory||mkdtempSync(join(tmpdir(),'dekki-cache-'))
 const cache=join(directory,'cache');await mkdir(cache,{recursive:true})
 const store=new Store(directory)
 const api=new Pixiv(async()=>null,()=>{}, {fetch:async input=>String(input).includes('/auth/token')?Response.json({access_token:'fake',refresh_token:'fake',expires_in:3600}):Response.json({illusts:[work(1),work(2),work(3)],next_url:null}),sleep:async()=>{}})
 await api.authorize('fake','fake')
 const images=new Images(store,cache,()=>{}, {fetch:options.fetch||(()=>{throw Error('offline')}),unlink:options.unlink||unlink,palette:options.palette|| (async file=>{const {dominant}=await sharp(file).stats();return `rgb(${dominant.r} ${dominant.g} ${dominant.b})`})})
 const crawler=new Crawler(store,api,()=>{},()=>{})
 const services={store,api,crawler,images,changed:()=>{}}
 return {directory,cache,init:()=>images.init(),run:(c:Command)=>{validate(c);return command(c,services)},image:(work:string,kind:'thumb'|'full'|'original'='thumb')=>imageRequest({work,page:0,kind},{images}),snapshot:()=>command({op:'snapshot'},services) as Promise<Snapshot>,close:async(retain=false)=>{crawler.stop();images.stop();while(!images.idle||!crawler.idle)await new Promise(r=>setTimeout(r,5));store.close();if(!retain)rmSync(directory,{recursive:true,force:true})}}
}
const originals:typeof fetch=async()=>new Response(new Uint8Array(60*1024*1024))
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
