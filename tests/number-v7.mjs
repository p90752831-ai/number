import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
try{
await db.exec(`create role authenticated; create role anon; create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.uid',true),'')::uuid$$;
create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text);create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;`)
for(const f of ['schema','migration-v4-all','migration-v5-lists','migration-v6-communities','migration-v7','migration-v7']){
if(f==='migration-v6-communities')await db.exec("alter table public.profiles drop constraint profiles_number_check;alter table public.profiles add constraint profiles_number_check check(number between 0 and 100000);")
console.log(f);await db.exec(fs.readFileSync('./supabase/'+f+'.sql','utf8'))
if(f==='migration-v6-communities')await db.exec("insert into public.profiles(id,number) values(gen_random_uuid(),0)")}
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
await db.exec(`insert into auth.users values ('${a}'),('${b}');set app.uid='${a}';select public.create_community('club');`)
const q=async s=>(await db.query(s)).rows[0]
const nums=()=>q(`select max(number) filter(where id='${a}') a,max(number) filter(where id='${b}') b,count(distinct number)::int c from public.profiles`)
const n=await nums()
await db.exec(`select number_hub('${b}','heart');select number_hub('${b}','message','hello');select number_hub('${b}','offer','${n.b}');set app.uid='${b}';`)
let r=(await q(`select number_hub('${b}') r`)).r
if(r.hearts!==1||r.inbox.length!==3)throw Error('inbox')
await db.exec(`select resolve_offer(${r.inbox.find(x=>x.kind==='offer').id},'accept','${n.a}/${n.b}');select number_discovery();select number_hub('${a}','block');`)
let m=await nums()
if(n.a!==m.b||n.b!==m.a||m.c!==4)throw Error('swap')
if(!(await q(`select number_hub('${a}','message','test') r`)).r.blocked)throw Error('block')
await db.exec(`grant usage on schema auth to authenticated; grant select,update on public.profiles to authenticated;set role authenticated;`)
async function reject(sql){let failed=false;try{await db.exec(sql)}catch{failed=true}if(!failed)throw Error('unexpected permission')}
await reject(`update public.profiles set number=777777 where id='${b}'`)
await reject('select * from number_internal.events')
await db.exec(`select number_hub('${a}','unblock'); select number_hub('${b}','status','hello');select number_hub('${b}','skin','2');reset role; insert into auth.users select gen_random_uuid() from generate_series(1,10000);`)
const stats=await q('select count(distinct number)::int total,max(number) maximum from public.profiles')
if(stats.total!==10004||stats.maximum<=10000)throw Error('pool expansion')
console.log('PASS',stats)
}catch(e){console.error(e.message,e.detail,e.where,e.position);process.exitCode=1}finally{await db.close()}