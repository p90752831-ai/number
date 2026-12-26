begin;
set local lock_timeout='5s';
create table number_internal.safety(
 uid uuid primary key references auth.users on delete cascade,
 dm text not null default 'all' check(dm in ('all','followers','none')),
 stories text not null default 'all' check(stories in ('all','followers','none')),
 swaps text not null default 'all' check(swaps in ('all','followers','none')),
 pub text check(length(pub)<=8192),backup text check(length(backup)<=16384)
);
alter table number_internal.safety enable row level security;
create function number_internal.allowed(viewer uuid,owner_id uuid,feature text) returns boolean language sql stable security definer set search_path='' as $$
 select viewer=owner_id or case coalesce((select case feature when 'message' then dm when 'offer' then swaps else stories end from number_internal.safety where uid=owner_id),'all')
 when 'all' then true when 'followers' then exists(select from public.follows where follower=viewer and following=owner_id and status='accepted') else false end
$$;
create function number_internal.verified() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and (coalesce(auth.jwt()->>'aal','')='aal2' or not exists(select from auth.mfa_factors where user_id=auth.uid() and status='verified'))
$$;
create function public.number_security(prefs jsonb default null, public_key text default null, encrypted_key text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if not number_internal.verified() then raise exception 'verify identity'; end if;
 insert into number_internal.safety(uid) values(me) on conflict do nothing;
 if prefs is not null then update number_internal.safety set dm=prefs->>'dm',stories=prefs->>'stories',swaps=prefs->>'swaps' where uid=me; end if;
 if public_key is not null then
  if public_key not like '-----BEGIN PGP PUBLIC KEY BLOCK-----%' or encrypted_key is null or encrypted_key not like '-----BEGIN PGP PRIVATE KEY BLOCK-----%' then raise exception 'invalid keys';end if;
  update number_internal.safety set pub=public_key,backup=encrypted_key where uid=me and pub is null;
  if not found then raise exception 'already registered';end if;
 end if;
 return (select to_jsonb(s) from number_internal.safety s where uid=me);
end $$;
create function public.number_peer_key(peer uuid) returns text language sql stable security definer set search_path='' as $$
 select pub from number_internal.safety where uid=peer and number_internal.verified() and number_internal.can_contact(auth.uid(),peer)
$$;
create function public.number_devices() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('agent',left(user_agent,180),'started',created_at,'current',id::text=auth.jwt()->>'session_id') order by created_at desc),'[]') from auth.sessions where user_id=auth.uid() and number_internal.verified() and (not_after is null or not_after>now())
$$;
revoke all on function public.number_security(jsonb,text,text),public.number_peer_key(uuid),public.number_devices() from public,anon;
grant execute on function public.number_security(jsonb,text,text),public.number_peer_key(uuid),public.number_devices() to authenticated;
alter table number_internal.events drop constraint events_body_check;
alter table number_internal.events add constraint events_body_check check(length(body)<=case when kind='message' then 10000 else 500 end);
create table number_internal.limits(uid uuid references auth.users on delete cascade,category text,slot timestamptz,n int,primary key(uid,category));
alter table number_internal.limits enable row level security;
create function number_internal.recent_mfa() returns boolean language sql stable set search_path='' as $$
 select coalesce(auth.jwt()->>'aal'='aal2' and exists(select from jsonb_array_elements(auth.jwt()->'amr') a where a->>'method' in ('totp','mfa/totp') and (a->>'timestamp')::bigint>=extract(epoch from now())-300),false)
$$;
create function number_internal.throttle() returns trigger language plpgsql security definer set search_path='' as $$
declare cat text:=tg_table_name; hits int; me uuid:=auth.uid();
begin
 if me is null then return new; end if;
 if tg_table_name='events' then
  cat:=new.kind;
  if cat in ('visit','follow','block','skin','status') then return new; end if;
  if cat in ('message','offer') and not number_internal.allowed(me,new.recipient,cat) then raise exception 'privacy';end if;
  if cat='message' and (new.body not like 'N11:-----BEGIN PGP MESSAGE-----%' or not exists(select from number_internal.safety where uid=new.recipient and pub is not null)) then raise exception 'encrypted chat required';end if;
  if cat='offer' and (not exists(select from auth.mfa_factors where user_id=me and status='verified') or not number_internal.recent_mfa()) then raise exception 'MFA required';end if;
 end if;
 if not number_internal.verified() then raise exception 'verify identity';end if;
 insert into number_internal.limits as l values(me,cat,date_trunc('minute',now()),1)
 on conflict(uid,category) do update set slot=excluded.slot,n=case when l.slot=excluded.slot then l.n+1 else 1 end returning n into hits;
 if hits>(case when cat='message' then 35 when cat='posts' then 5 else 12 end) then raise exception 'rate limited'; end if;
 return new;
end $$;
create trigger limit_actions before insert on number_internal.events for each row execute function number_internal.throttle();
create trigger limit_posts before insert on public.posts for each row execute function number_internal.throttle();
create trigger limit_follows before insert on public.follows for each row execute function number_internal.throttle();
create table number_internal.role_log(stamp timestamptz default now(),actor uuid,community uuid,member uuid,operation text,previous_role text,next_role text);
alter table number_internal.role_log enable row level security;
create function number_internal.log_roles() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into number_internal.role_log(actor,community,member,operation,previous_role,next_role) values(auth.uid(),coalesce(new.community_id,old.community_id),coalesce(new.user_id,old.user_id),tg_op,old.role,new.role);
 return null;
end $$;
create trigger audit_roles after insert or update or delete on public.community_members for each row execute function number_internal.log_roles();
update storage.buckets set public=false where id='posts';
create policy number_posts_read on storage.objects for select to authenticated,anon using (
 bucket_id='posts' and (split_part(name,'/',1)=auth.uid()::text or exists(
 select 1 from public.posts p where p.user_id::text=split_part(name,'/',1) and split_part(p.image_url,'/posts/',2)=storage.objects.name)));

-- v11 functions
create or replace function public.number_hub(target uuid, action text default 'read', payload text default '') returns jsonb
language plpgsql security definer set search_path=pg_catalog,number_internal,pg_temp as $$
declare me uuid:=auth.uid(); blocked boolean; mine boolean:=me=target; secret boolean; result jsonb;
begin
  select is_private into secret from public.profiles where id=target;
  if not found then raise exception 'unknown profile'; end if;
  if action<>'read' and me is null then raise exception 'login required'; end if;
  if action<>'read' then perform pg_advisory_xact_lock(hashtext(least(me,target)::text),hashtext(greatest(me,target)::text)); end if;
  if action='cancel' then delete from events where actor=me and recipient=target and kind='offer';
  elsif action='unblock' then delete from events where actor=me and recipient=target and kind='block';
  elsif action='block' and not mine then insert into events(actor,recipient,kind) values(me,target,'block') on conflict do nothing;
  elsif action='report' and not mine and length(trim(payload)) between 1 and 500 then
    insert into events(actor,recipient,kind,body) values(me,target,'report',trim(payload)) on conflict do nothing;
  end if;
  blocked:=exists(select from events where kind='block' and ((actor=me and recipient=target) or (actor=target and recipient=me)));
  if blocked then return jsonb_build_object('blocked',true,'selfBlock',exists(select from events where kind='block' and actor=me and recipient=target)); end if;
  if secret and not coalesce(mine,false) and not exists(select from public.follows where follower=me and following=target and status='accepted') then
    return jsonb_build_object('private',true);
  end if;
  if action in ('status','skin') and mine then
    if (action='skin' and payload not in ('0','1','2')) or length(payload)>140 then raise exception 'invalid value'; end if;
    delete from events where actor=me and kind=action;
    insert into events(actor,recipient,kind,body) values(me,me,action,trim(payload));
  elsif action='heart' and not mine then
    delete from events where actor=me and recipient=target and kind='heart';
    if not found then insert into events(actor,recipient,kind) values(me,target,'heart'); end if;
  elsif action='visit' and not mine then
    if not exists(select from events where actor=me and recipient=target and kind='visit' and stamp>now()-interval '24 hours') then
      insert into events(actor,recipient,kind) values(me,target,'visit');
    end if;
  elsif action in ('message','gift','offer') and not mine then
    if not exists(select from public.profiles where id=target and kind='person') then raise exception 'person only'; end if;
    perform pg_advisory_xact_lock(hashtext(me::text)::bigint);
    if action<>'message' and (select count(*) from events where actor=me and kind<>'message' and stamp>now()-interval '1 minute')>=15 then raise exception 'slow down'; end if;
    if action='gift' and payload not in ('🌻','💎','🪐') then raise exception 'invalid gift'; end if;
    if action='offer' then
      delete from events where actor=me and recipient=target and kind='offer' and stamp<now()-interval '24 hours';
      if payload is distinct from (select number::text from public.profiles where id=target) then raise exception 'changed'; end if;
      select a.number::text||'/'||b.number::text into payload from public.profiles a,public.profiles b where a.id=me and b.id=target;
    end if;
    if length(trim(payload)) not between 1 and (case when action='message' then 10000 else 500 end) then raise exception 'empty'; end if;
    insert into events(actor,recipient,kind,body) values(me,target,action,trim(payload)) on conflict do nothing;
  end if;
  select jsonb_build_object(
    'status',max(body) filter(where kind='status' and stamp>now()-interval '24 hours'),
    'skin',max(body) filter(where kind='skin'),
    'hearts',count(*) filter(where kind='heart'),
    'offered',exists(select from events where actor=me and recipient=target and kind='offer' and stamp>now()-interval '24 hours'),
    'liked',bool_or(actor=me and kind='heart'),
    'visits',case when mine then count(*) filter(where kind='visit') end,
    'week',case when mine then count(*) filter(where kind='visit' and stamp>now()-interval '7 days') end
  ) into result from events where recipient=target;
  if mine then
    result:=result||jsonb_build_object('inbox',(select jsonb_agg(row_to_json(q)) from (
      select e.id,e.kind,e.body,p.number,e.stamp from events e join public.profiles p on e.actor=p.id
      where e.recipient=me and e.kind in ('heart','gift','offer','follow')
      and not exists(select from events b where b.kind='block' and ((b.actor=me and b.recipient=e.actor) or (b.recipient=me and b.actor=e.actor)))
      order by e.stamp desc limit 30) q));
  end if;
  return result;
end $$;
create or replace function public.resolve_offer(ticket bigint,decision text,expected text) returns void language plpgsql security definer set search_path='' as $$
declare e number_internal.events; a integer; b integer;
begin
  select * into e from number_internal.events where id=ticket and kind='offer';
  if auth.uid() is null or e.id is null or e.recipient<>auth.uid() or decision is null or decision not in ('accept','reject') then raise exception 'invalid request'; end if;
  perform pg_advisory_xact_lock(hashtext(least(e.actor,e.recipient)::text),hashtext(greatest(e.actor,e.recipient)::text));
  perform id from public.profiles where id in (e.actor,e.recipient) order by id for update;
  delete from number_internal.events where id=ticket and kind='offer';
  if not found then raise exception 'expired'; end if;
  if decision='reject' then return; end if;
  if not number_internal.recent_mfa() or not number_internal.allowed(e.actor,e.recipient,'offer') then raise exception 'verify swap';end if;
  select number into a from public.profiles where id=e.actor;
  select number into b from public.profiles where id=e.recipient;
  if expected is distinct from e.body or e.body is distinct from (a::text||'/'||b::text) or e.stamp<now()-interval '24 hours'
    or exists(select from number_internal.events where kind='block' and actor in(e.actor,e.recipient) and recipient in(e.actor,e.recipient)) then raise exception 'expired'; end if;
  update public.profiles set number=case when id=e.actor then b else a end where id in (e.actor,e.recipient);
  delete from number_internal.events where kind='offer' and (actor in(e.actor,e.recipient) or recipient in(e.actor,e.recipient));
end $$;
create or replace function public.number_thread(other_id uuid, older_than bigint default null, seen bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); answer jsonb;
begin
 if not number_internal.verified() or not number_internal.can_contact(me,other_id) or me=other_id or not exists(select from public.profiles where id=other_id and kind='person') then raise exception 'unavailable';end if;
 if seen is not null and exists(select from number_internal.events where id=seen and kind='message' and actor=other_id and recipient=me) then
 insert into number_internal.receipts values(me,other_id,seen) on conflict(reader,peer) do update set upto=greatest(excluded.upto,number_internal.receipts.upto) where number_internal.receipts.upto<excluded.upto;
 end if;
 select jsonb_build_object('items',coalesce(jsonb_agg(q order by q.id),'[]'::jsonb),'seen',coalesce((select upto from number_internal.receipts where reader=other_id and peer=me),0)) into answer
 from (select id,body,stamp,actor=me as mine from number_internal.events where kind='message' and
 ((actor=me and recipient=other_id) or (recipient=me and actor=other_id)) and (older_than is null or id<older_than) order by id desc limit 40) q;
 return answer;
end $$;
create or replace function public.number_chats() returns jsonb language sql stable security definer set search_path='' as $$
 with mine as (select e.*,case when e.actor=auth.uid() then e.recipient else e.actor end peer
 from number_internal.events e where number_internal.verified() and e.kind='message' and auth.uid() in(e.actor,e.recipient)),
 latest as (select distinct on(m.peer) m.peer,m.id,m.body,m.stamp,
 count(*) filter(where m.recipient=auth.uid() and m.id>coalesce(r.upto,0)) over(partition by m.peer) unread
 from mine m left join number_internal.receipts r on r.reader=auth.uid() and r.peer=m.peer order by m.peer,m.id desc)
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'number',p.number,'name',p.name,'avatar_url',p.avatar_url,'body',l.body,'stamp',l.stamp,'unread',l.unread) order by l.id desc),'[]'::jsonb)
 from latest l join public.profiles p on p.id=l.peer where number_internal.can_contact(auth.uid(),p.id)
$$;
create or replace function public.number_stories(owner_id uuid default null, story_id uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(q order by (q.author=auth.uid()) desc,q.stamp desc),'[]'::jsonb) from (
 select s.id,s.author,s.video_path,s.stamp,s.caption,p.number,p.name,p.avatar_url,case when story_id=s.id then s.photo end photo
 from number_internal.stories s join public.profiles p on p.id=s.author
 where s.stamp>now()-interval '24 hours' and (story_id is null or s.id=story_id)
 and number_internal.can_contact(auth.uid(),s.author) and number_internal.allowed(auth.uid(),s.author,'stories')
 and (owner_id is null or owner_id=s.author)
 and (s.author=auth.uid() or (not p.is_private and owner_id=s.author) or
 exists(select from public.follows where follower=auth.uid() and following=s.author and status='accepted'))
 order by (s.author=auth.uid()) desc,s.stamp desc limit 150) q
$$;
create or replace function public.can_read_clip(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from number_internal.stories s join public.profiles p on p.id=s.author
 where s.video_path=path and s.stamp>now()-interval '24 hours' and number_internal.can_contact(auth.uid(),s.author) and number_internal.allowed(auth.uid(),s.author,'stories')
 and (not p.is_private or p.id=auth.uid() or exists(select from public.follows where follower=auth.uid() and following=p.id and status='accepted')))
$$;
create or replace function public.number_club(op text default 'read',dest uuid default null,val text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); today date:=(now() at time zone 'UTC')::date; inviter uuid; result jsonb;
begin
 if me is null then raise exception 'login required'; end if;
 insert into number_internal.club(id) values(me) on conflict do nothing;
 perform 1 from number_internal.club where id=me for update;
 if op='daily' then
 if (select claimed is null from number_internal.club where id=me) then
 select p.id into inviter from auth.users u join public.profiles p on p.id::text=u.raw_user_meta_data->>'number_invite' where u.id=me and p.id<>me and p.kind='person' and p.created_at<(select created_at from public.profiles where id=me);
 if inviter is not null then
 update number_internal.club set invited_by=inviter,points=points+20 where id=me;
 insert into number_internal.club(id,points) values(inviter,20) on conflict(id) do update set points=number_internal.club.points+20;
 end if;
 end if;
 update number_internal.club set points=points+10,claimed=today where id=me and claimed is distinct from today;
 elsif op='style' and val in ('0','1','2','3') then
 update number_internal.club set style=val::int where id=me and (val<>'3' or unlocked);
 elsif op='unlock' then
 update number_internal.club set unlocked=true,points=points-30,style=3 where id=me and not unlocked and points>=30;
 elsif op='seen' then update number_internal.club set inbox_at=now() where id=me;
 elsif op='ask' then
 if me=dest or not number_internal.can_contact(me,dest) or length(trim(val)) not between 1 and 200 or
 not exists(select from public.profiles p where p.id=dest and p.kind='person' and (not p.is_private or exists(select from public.follows where follower=me and following=dest and status='accepted'))) or
 exists(select from number_internal.events where actor=me and recipient=dest and kind='question' and stamp>now()-interval '1 hour') then raise exception 'unavailable'; end if;
 insert into number_internal.events(actor,recipient,kind,body) values(me,dest,'question',trim(val));return '{}'::jsonb;
 elsif op in ('dismiss','ignore') then
 if op='ignore' then insert into number_internal.events(actor,recipient,kind) select me,e.actor,'block' from number_internal.events e where recipient=me and kind='question' and id=val::bigint on conflict do nothing;end if;
 update number_internal.events set kind='archived_question' where recipient=me and kind='question' and id=val::bigint;
 end if;
 select jsonb_build_object('points',c.points,'style',c.style,'claimed',coalesce(c.claimed=today,false),'unlocked',c.unlocked,
 'invites',(select count(*) from number_internal.club where invited_by=me),
 'events',(select jsonb_agg(q) from (select e.id,e.kind,e.body,e.stamp,e.stamp>c.inbox_at fresh,case when e.kind<>'question' then p.number end as num from number_internal.events e join public.profiles p on p.id=e.actor
 where e.recipient=me and e.kind in ('question','gift','follow','heart','offer') and number_internal.can_contact(me,e.actor) order by e.id desc limit 60) q),
 'leaders',(select jsonb_agg(q) from (select p.number,p.name,count(e.id) likes,(select count(*) from public.posts w where w.user_id=p.id and w.created_at>now()-interval '7 days') activity,case when p.number::text ~ '^([0-9])\1{2,}$' or p.number::text ~ '^[1-9]0{3,}$' or (length(p.number::text)>=4 and position(p.number::text in '123456789')>0) then 5 when p.number<100 then 4 when p.number<1000 then 3 when p.number<10000 then 2 else 1 end rarity from public.profiles p left join number_internal.events e on e.recipient=p.id and e.kind='heart'
 where p.kind='person' and not p.is_private group by p.id order by count(e.id) desc,p.number limit 500) q))
 into result from number_internal.club c where c.id=me;
 return result;
end $$;
create extension if not exists pg_cron;
select cron.schedule('number-expire-stories','*/15 * * * *', $job$delete from number_internal.stories where stamp<=now()-interval '24 hours'$job$);
create function public.number_cleanup() returns text[] language plpgsql security definer set search_path='' as $$
begin
 delete from number_internal.stories where stamp<=now()-interval '24 hours';
 delete from number_internal.limits where slot<now()-interval '2 days';
 return array(select name from storage.objects o where bucket_id='number-clips' and created_at<now()-interval '24 hours'
 and not exists(select from number_internal.stories s where s.video_path=o.name) order by created_at limit 500);
end $$;
revoke all on function public.number_cleanup() from public,anon,authenticated;
grant execute on function public.number_cleanup() to service_role;
commit;





