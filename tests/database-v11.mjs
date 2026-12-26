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
await db.exec(`insert into auth.users(id) values ('${a}'),('${b}');set test.uid='${b}';select number_security(null,'-----BEGIN PGP PUBLIC KEY BLOCK-----','-----BEGIN PGP PRIVATE KEY BLOCK-----');set test.uid='${a}';select number_security();select number_hub('${b}','message','N11:-----BEGIN PGP MESSAGE-----'||repeat('x',700));select number_thread('${b}');select number_chats();select number_devices();`)
console.log('chat ok')
for(const [sql,err] of [[`select number_hub('${b}','message','plain')`,'encrypted chat required'],[`set test.uid='${b}';select number_security('{"dm":"none","stories":"none","swaps":"none"}');set test.uid='${a}';select number_hub('${b}','message','N11:-----BEGIN PGP MESSAGE-----')`,'privacy'],[`insert into auth.mfa_factors values('${a}','verified');select number_security()`,'verify identity']]){
try{await db.exec(sql);throw Error('missing check')}catch(e){if(!e.message.includes(err))throw e;console.log(err,'ok')}
}
}catch(e){console.error(e.message,e.detail,e.where,e.position,e.query?.slice(Math.max(0,+e.position-80),+e.position+80));process.exitCode=1}
await db.close()

