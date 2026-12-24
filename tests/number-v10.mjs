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
await db.exec(`select number_hub('${a}','unblock'); select number_hub('${b}','status','hello');select number_hub('${b}','skin','2');reset role;`)
for(let i=0;i<2;i++)await db.exec(fs.readFileSync('./supabase/migration-v9.sql','utf8'))
const assert=async sql=>{if(!(await q('select ('+sql+') as ok')).ok)throw Error(sql)}
await assert(`(select following from follow_counts('${a}'))=0`)
await assert(`(select count(*) from public.follows where relation_type='community')=1`)
await db.exec('set role authenticated')
await assert("jsonb_array_length(number_chats())=1")
await assert(`number_thread('${a}')->'items'->0->>'body'='hello'`)
await db.exec(`select number_thread('${a}',null,(number_thread('${a}')->'items'->0->>'id')::bigint);select number_story_write('testing');`)
await assert("number_chats()->0->>'unread'='0'")
await db.exec(`set app.uid='${a}'`)
await assert(`jsonb_array_length(number_stories('${b}'))=1`)
await db.exec(`select number_hub('${b}','block')`)
await assert(`jsonb_array_length(number_stories('${b}'))=0 and number_chats()='[]'::jsonb`)
await reject(`select number_thread('${b}')`)
await db.exec(`select number_hub('${b}','unblock');set app.uid='${b}';update public.profiles set is_private=true where id='${b}';set app.uid='${a}';`)
await assert(`number_stories('${b}')='[]'::jsonb`)
await db.exec("reset role;update number_internal.stories set stamp=now()-interval '25 hours';set role anon")
await reject("select number_chats()")
await reject("select number_stories()")
await db.exec(`reset role;set app.uid='${b}'`)
await assert("number_stories()='[]'::jsonb")
await db.exec("alter table auth.users add column raw_user_meta_data jsonb;alter table storage.objects add column created_at timestamptz default now();")
for(let i=0;i<2;i++)await db.exec(fs.readFileSync('./supabase/migration-v10.sql','utf8'))
const cid=(await q("select id from public.profiles where kind='community' limit 1")).id
const grant="select add_community_admin('"+cid+"',"+m.b+")"
await db.exec("set app.uid='"+a+"'")
await reject(grant)
await db.exec("insert into public.follows(follower,following) values('"+b+"','"+cid+"');"+grant)
await assert("exists(select from public.community_members where user_id='"+b+"' and role='admin')")
await db.exec("delete from public.follows where follower='"+b+"' and following='"+cid+"'")
await assert("not exists(select from public.community_members where user_id='"+b+"' and role='admin')")
await db.exec("set role authenticated;select number_club('daily');select number_club('daily');")
await assert("number_club()->>'points'='10'")
await reject("select post_clip('no','')")
await db.exec("reset role;insert into storage.objects values('number-clips','"+a+"/test.mp4',now());select post_clip('"+a+"/test.mp4','');set app.uid='"+b+"';select number_club('ask','"+a+"','Hi');set app.uid='"+a+"'")
await assert("number_club()->'events'->0->>'num' is null")
await assert("exists(select from public.number_signal where uid='"+a+"')")
await assert("can_read_clip('"+a+"/test.mp4')")
console.log('PASS v10')
}catch(e){console.error(e.message,e.detail,e.where,e.position);process.exitCode=1}finally{await db.close()}