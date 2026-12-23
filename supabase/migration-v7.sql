-- Apply after v6. One pool shared by people and communities.
begin;
create schema if not exists number_internal;
revoke all on schema number_internal from public, anon, authenticated;
alter table public.profiles drop constraint if exists profiles_number_check;
alter table public.profiles add constraint profiles_number_check check(number>=0);
create table if not exists number_internal.pool(n integer primary key, priority double precision default random());
create index if not exists next_number on number_internal.pool(priority,n);
create table if not exists number_internal.cursor_state(singleton boolean primary key check(singleton), last_n bigint not null);
insert into number_internal.cursor_state values(true,0) on conflict do nothing;
create or replace function number_internal.allocate() returns integer language plpgsql set search_path='' as $$
declare start_n bigint; picked integer;
begin
  select last_n into start_n from number_internal.cursor_state for update;
  loop
    delete from number_internal.pool where n=(select n from number_internal.pool order by priority,n limit 1) returning n into picked;
    if found then
      if not exists(select from public.profiles where number=picked) then return picked; end if;
    else
      if start_n>=2147483647 then raise exception 'number space exhausted'; end if;
      insert into number_internal.pool(n) select x from generate_series(start_n+1,least(start_n+10000,2147483647)) x
        where not exists(select from public.profiles where number=x);
      start_n:=least(start_n+10000,2147483647);
      update number_internal.cursor_state set last_n=start_n;
    end if;
  end loop;
end $$;
create or replace function public.assign_number() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,number) values(new.id,number_internal.allocate());
  return new;
end $$;
create or replace function public.create_community(p_name text, p_description text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;  cid uuid := gen_random_uuid(); nm text := trim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if char_length(nm) not between 1 and 60 then raise exception 'name must be 1-60 characters'; end if;
  if (select count(*) from public.community_members where user_id = auth.uid() and role = 'owner') >= 10 then raise exception 'limit: 10 communities'; end if;
  n := number_internal.allocate();
  insert into public.profiles (id,number,name,bio,kind) values(cid,n,nm,left(nullif(trim(coalesce(p_description,'')),''),240),'community');
  insert into public.community_members (community_id, user_id, role) values (cid, auth.uid(), 'owner');
  insert into public.follows (follower, following, status) values (auth.uid(), cid, 'accepted');
  return n;
end $$;

create table if not exists number_internal.events(
  id bigint generated always as identity primary key,
  actor uuid references public.profiles on delete cascade not null,
  recipient uuid references public.profiles on delete cascade not null,
  kind text not null, body text not null default '' check(length(body)<=500),
  stamp timestamptz not null default now()
);
alter table number_internal.pool enable row level security;
alter table number_internal.cursor_state enable row level security;
alter table number_internal.events enable row level security;
create index if not exists inbox on number_internal.events(recipient,kind,stamp desc);
create unique index if not exists single_action on number_internal.events(actor,recipient,kind) where kind in ('heart','block','status','skin','report','offer');
create index if not exists sent on number_internal.events(actor,stamp desc);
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
    if (select count(*) from events where actor=me and stamp>now()-interval '1 minute')>=15 then raise exception 'slow down'; end if;
    if action='gift' and payload not in ('🌻','💎','🪐') then raise exception 'invalid gift'; end if;
    if action='offer' then
      delete from events where actor=me and recipient=target and kind='offer' and stamp<now()-interval '24 hours';
      if payload is distinct from (select number::text from public.profiles where id=target) then raise exception 'changed'; end if;
      select a.number::text||'/'||b.number::text into payload from public.profiles a,public.profiles b where a.id=me and b.id=target;
    end if;
    if length(trim(payload)) not between 1 and 500 then raise exception 'empty'; end if;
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
      where e.recipient=me and e.kind in ('heart','gift','message','offer','follow')
      and not exists(select from events b where b.kind='block' and ((b.actor=me and b.recipient=e.actor) or (b.recipient=me and b.actor=e.actor)))
      order by e.stamp desc limit 30) q));
  end if;
  return result;
end $$;
revoke all on function public.number_hub(uuid,text,text) from public;
grant execute on function public.number_hub(uuid,text,text) to anon,authenticated;

create or replace function number_internal.notify_follow() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='accepted' and (tg_op='INSERT' or old.status is distinct from new.status) then
    delete from number_internal.events where actor=new.follower and recipient=new.following and kind='follow';
    insert into number_internal.events(actor,recipient,kind) values(new.follower,new.following,'follow');
  end if;
  return new;
end $$;
drop trigger if exists number_follow on public.follows;
create trigger number_follow after insert or update of status on public.follows for each row execute function number_internal.notify_follow();

alter table public.profiles drop constraint if exists profiles_number_key;
alter table public.profiles add constraint profiles_number_key unique(number) deferrable initially immediate;
create or replace function public.guard_profile() returns trigger language plpgsql set search_path='' as $$
begin
  if new.id is distinct from old.id or new.kind is distinct from old.kind or
    (new.number is distinct from old.number and not pg_catalog.pg_has_role(current_user,(select relowner from pg_catalog.pg_class where oid='public.profiles'::regclass),'USAGE')) then
    raise exception 'protected profile field';
  end if;
  new.updated_at=now();
  return new;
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
  select number into a from public.profiles where id=e.actor;
  select number into b from public.profiles where id=e.recipient;
  if expected is distinct from e.body or e.body is distinct from (a::text||'/'||b::text) or e.stamp<now()-interval '24 hours'
    or exists(select from number_internal.events where kind='block' and actor in(e.actor,e.recipient) and recipient in(e.actor,e.recipient)) then raise exception 'expired'; end if;
  update public.profiles set number=case when id=e.actor then b else a end where id in (e.actor,e.recipient);
  delete from number_internal.events where kind='offer' and (actor in(e.actor,e.recipient) or recipient in(e.actor,e.recipient));
end $$;
revoke all on function public.resolve_offer(bigint,text,text) from public;
grant execute on function public.resolve_offer(bigint,text,text) to authenticated;
create or replace function public.number_discovery() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('daily',(select number from public.profiles where kind='person' and not is_private and id<>auth.uid() order by md5(id::text||current_date::text) limit 1),
'top',(select jsonb_agg(q.number) from (select p.number from public.profiles p join number_internal.events e on e.recipient=p.id where not p.is_private and e.kind='heart' group by p.number order by count(*) desc,p.number limit 5) q))
$$;
revoke all on function public.number_discovery() from public;
grant execute on function public.number_discovery() to authenticated;
commit;
