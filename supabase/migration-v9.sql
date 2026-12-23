-- NUMBER v9. Shared access records preserve private community access.
begin;
set local lock_timeout='5s';
alter table public.follows add column if not exists relation_type text not null default 'person' check(relation_type in ('person','community'));
create or replace function number_internal.set_relation() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' and (old.follower<>new.follower or old.following<>new.following) then raise exception 'immutable endpoints';end if;
  select kind into new.relation_type from public.profiles where id=new.following;
  return new;
end $$;
drop trigger if exists classify_relation on public.follows;
create trigger classify_relation before insert or update on public.follows for each row execute function number_internal.set_relation();
update public.follows f set relation_type='community' from public.profiles p where p.id=f.following and p.kind='community' and f.relation_type<>'community';
create index if not exists number_connections on public.follows(follower,relation_type,status);
create or replace function public.follow_counts(uid uuid) returns table(followers bigint, following bigint)
language sql stable security definer set search_path='' as $$
 select (select count(*) from public.follows where following=uid and status='accepted'),
 (select count(*) from public.follows where follower=uid and relation_type='person' and status='accepted')
$$;
create or replace function public.follow_list(uid uuid, kind text, q text default '', lim integer default 20, off integer default 0)
returns table (id uuid, number integer, name text, avatar_url text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); ok boolean;
begin
  select (not p.is_private) or me = p.id or public.is_community_admin(p.id)
         or exists (select 1 from public.follows f where f.follower = me and f.following = p.id and f.status = 'accepted')
    into ok from public.profiles p where p.id = uid;
  if not coalesce(ok, false) then return; end if;
  if kind = 'followers' then
    return query select pr.id, pr.number, pr.name, pr.avatar_url
      from public.follows f join public.profiles pr on pr.id = f.follower
      where f.following = uid and f.status = 'accepted' and (q = '' or pr.name ilike '%' || q || '%' or pr.number::text like q || '%')
      order by f.created_at desc limit least(lim, 50) offset greatest(off, 0);
  else
    return query select pr.id, pr.number, pr.name, pr.avatar_url
      from public.follows f join public.profiles pr on pr.id = f.following
      where f.relation_type = 'person' and f.follower = uid and f.status = 'accepted' and (q = '' or pr.name ilike '%' || q || '%' or pr.number::text like q || '%')
      order by f.created_at desc limit least(lim, 50) offset greatest(off, 0);
  end if;
end $$;
create table if not exists number_internal.receipts(
 reader uuid references public.profiles on delete cascade, peer uuid references public.profiles on delete cascade,
 upto bigint not null, primary key(reader,peer));
alter table number_internal.receipts enable row level security;
create index if not exists number_dm on number_internal.events(actor,recipient,id desc) where kind='message';
create or replace function number_internal.can_contact(a uuid,b uuid) returns boolean language sql stable set search_path='' as $$
 select a is not null and b is not null and not exists(select from number_internal.events e where e.kind='block' and ((e.actor=a and e.recipient=b) or (e.actor=b and e.recipient=a)))
$$;
create or replace function public.number_chats() returns jsonb language sql stable security definer set search_path='' as $$
 with mine as (select e.*,case when e.actor=auth.uid() then e.recipient else e.actor end peer
 from number_internal.events e where e.kind='message' and auth.uid() in(e.actor,e.recipient)),
 latest as (select distinct on(m.peer) m.peer,m.id,m.body,m.stamp,
 count(*) filter(where m.recipient=auth.uid() and m.id>coalesce(r.upto,0)) over(partition by m.peer) unread
 from mine m left join number_internal.receipts r on r.reader=auth.uid() and r.peer=m.peer order by m.peer,m.id desc)
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'number',p.number,'name',p.name,'avatar_url',p.avatar_url,'body',l.body,'stamp',l.stamp,'unread',l.unread) order by l.id desc),'[]'::jsonb)
 from latest l join public.profiles p on p.id=l.peer where number_internal.can_contact(auth.uid(),p.id)
$$;
create or replace function public.number_thread(other_id uuid, older_than bigint default null, seen bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); answer jsonb;
begin
 if not number_internal.can_contact(me,other_id) or me=other_id or not exists(select from public.profiles where id=other_id and kind='person') then raise exception 'unavailable';end if;
 if seen is not null and exists(select from number_internal.events where id=seen and kind='message' and actor=other_id and recipient=me) then
 insert into number_internal.receipts values(me,other_id,seen) on conflict(reader,peer) do update set upto=greatest(excluded.upto,number_internal.receipts.upto) where number_internal.receipts.upto<excluded.upto;
 end if;
 select jsonb_build_object('items',coalesce(jsonb_agg(q order by q.id),'[]'::jsonb),'seen',coalesce((select upto from number_internal.receipts where reader=other_id and peer=me),0)) into answer
 from (select id,body,stamp,actor=me as mine from number_internal.events where kind='message' and
 ((actor=me and recipient=other_id) or (recipient=me and actor=other_id)) and (older_than is null or id<older_than) order by id desc limit 40) q;
 return answer;
end $$;

-- Photos are compressed on the client and served only after an access check.
create table if not exists number_internal.stories(
 id uuid primary key default gen_random_uuid(), author uuid not null references public.profiles on delete cascade,
 caption text not null check(length(caption)<=180), photo text check(octet_length(photo)<=550000),
 stamp timestamptz not null default now(),check(photo is not null or length(trim(caption))>0));
alter table number_internal.stories enable row level security;
create index if not exists number_stories_recent on number_internal.stories(author,stamp desc);
create or replace function public.number_stories(owner_id uuid default null, story_id uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(q order by (q.author=auth.uid()) desc,q.stamp desc),'[]'::jsonb) from (
 select s.id,s.author,s.stamp,s.caption,p.number,p.name,p.avatar_url,case when story_id=s.id then s.photo end photo
 from number_internal.stories s join public.profiles p on p.id=s.author
 where s.stamp>now()-interval '24 hours' and (story_id is null or s.id=story_id)
 and number_internal.can_contact(auth.uid(),s.author)
 and (owner_id is null or owner_id=s.author)
 and (s.author=auth.uid() or (not p.is_private and owner_id=s.author) or
 exists(select from public.follows where follower=auth.uid() and following=s.author and status='accepted'))
 order by (s.author=auth.uid()) desc,s.stamp desc limit 150) q
$$;
create or replace function public.number_story_write(caption_text text default '',image_data text default null,remove_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'login required';end if;
 if remove_id is not null then delete from number_internal.stories where id=remove_id and author=me;return;end if;
 perform pg_advisory_xact_lock(hashtext(me::text)::bigint);
 delete from number_internal.stories where stamp<=now()-interval '24 hours';
 if (select count(*) from number_internal.stories where author=me)>=15 then raise exception 'daily limit';end if;
 if image_data is not null and (octet_length(image_data)>550000 or left(image_data,4)<>'/9j/' or image_data ~ '[^a-zA-Z0-9+/=]') then raise exception 'invalid jpeg';end if;
 insert into number_internal.stories(author,caption,photo) values(me,trim(caption_text),image_data);
end $$;
revoke all on function public.number_chats(),public.number_thread(uuid,bigint,bigint),public.number_stories(uuid,uuid),public.number_story_write(text,text,uuid) from public,anon;
grant execute on function public.number_chats(),public.number_thread(uuid,bigint,bigint),public.number_stories(uuid,uuid),public.number_story_write(text,text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
