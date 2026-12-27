import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
const db=new PGlite()
try{
await db.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;create schema storage;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb);
create table auth.sessions(id uuid,user_id uuid,user_agent text,created_at timestamptz,not_after timestamptz);
create table auth.mfa_factors(user_id uuid,status text);
create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{"aal":"aal1"}'::jsonb $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid,bucket_id text,name text,created_at timestamptz);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
alter table storage.objects enable row level security;`)
for(const f of ['schema','migration-v4-all','migration-v5-lists','migration-v6-communities','migration-v7','migration-v9','migration-v10','migration-v11']){
 console.log(f);await db.exec(fs.readFileSync('supabase/'+f+'.sql','utf8').replace(/^create extension if not exists pg_cron;|^select cron.schedule.*$/gm,''))
}
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222'
await db.exec(fs.readFileSync('supabase/migration-v13.sql','utf8'))
await db.exec(fs.readFileSync('supabase/migration-v13-zero.sql','utf8'))
const scalar=async sql=>(await db.query('select '+sql+' as x')).rows[0].x
const uid=async u=>db.exec("set test.uid='"+u+"'")
const market=async(args='')=>scalar('number_market('+args+')')
const fail=async(args,e)=>{try{await market(args);throw Error('missing restriction')}catch(err){if(!err.message.includes(e))throw err}}
await db.exec("insert into auth.users(id) values ('"+a+"'),('"+b+"')")
await uid(a)
await db.exec("update public.profiles set number=0 where id='"+a+"'")
const n=(await market()).main
if(n!==0)throw Error("zero missing")
await fail("'sell',"+n+",15",'mfa')
await db.exec(`create or replace function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal','aal2','amr',jsonb_build_array(jsonb_build_object('method','totp','timestamp',extract(epoch from now())::bigint))) $$;`)
const ticket=(await market("'sell',"+n+",15")).mine[0].ticket
const buy="'buy',"+n+",15,'"+ticket+"'"
await fail(buy,'changed')
await uid(b)
const old=(await market()).main
await fail("'sell',"+n+",15",'not yours')
await fail(buy,'funds')
await db.exec("insert into number_internal.club(id,points) values('"+b+"',50)")
const got=await market(buy)
if(got.main!==old||got.points!==35||got.mine.length!==2)throw Error('purchase')
await fail(buy,'changed')
if((await market("'activate',"+n)).main!==n)throw Error('activation')
await uid(a)
const seller=await market()
if(seller.points!==15||seller.main===n||seller.mine.length!==1)throw Error('seller')
console.log('PASS ownership, MFA, purchase, balance, replay, activation, history',await scalar('number_unread()'))
await db.exec("insert into public.posts(user_id,body) values('"+a+"','test') ;grant usage on schema auth to authenticated;grant select on all tables in schema public to authenticated;set role authenticated")
const post=await scalar('(select id from public.posts limit 1)')
await db.exec("insert into public.post_marks(post_id,kind) values ('"+post+"','like'),('"+post+"','save')")
const metrics=()=>scalar("(select row_to_json(t) from post_metrics(array['"+post+"'::uuid]) t)")
if(!(await metrics()).saved)throw Error('bookmark')
await uid(b)
const m=await metrics()
if(m.saved||m.liked||m.likes!=1)throw Error('bookmark privacy')
await db.exec('reset role')
await market("'sell',"+old+",8")
await fail("'activate',"+old,'listed')
const listed=(await market()).mine.find(x=>x.n===old)
await market("'cancel',"+old+",null,'"+listed.ticket+"'")
await uid(a)
await fail("'buy',"+old+",8,'"+listed.ticket+"'",'changed')
await db.exec("update public.profiles set number=number_internal.allocate() where id='"+a+"'")
console.log('PASS saved posts privacy, likes, cancel and activation lock')


}catch(e){console.error(e.message,e.where,e.position);process.exitCode=1}
await db.close()



