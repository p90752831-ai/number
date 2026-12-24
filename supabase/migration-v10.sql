begin;
set local lock_timeout='6s';
-- Never grant a role to a pending request, non-member, or another community.
create or replace function public.add_community_admin(cid uuid,target integer) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 perform 1 from public.community_members where community_id=cid and user_id=auth.uid() and role in ('owner','admin') for share;
 if not found then raise exception 'admin required'; end if;
 select p.id into uid from public.profiles p join public.follows f on f.follower=p.id
 where p.number=target and p.kind='person' and f.following=cid and f.status='accepted' for update of f,p;
 if uid is null then raise exception 'member required'; end if;
 insert into public.community_members(community_id,user_id,role) values(cid,uid,'admin') on conflict do nothing;
end $$;
create or replace function number_internal.end_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or new.status<>'accepted' then
 delete from public.community_members where community_id=old.following and user_id=old.follower and role='admin';
 end if;
 return null;
end $$;
drop trigger if exists end_role on public.follows;
create trigger end_role after delete or update of status on public.follows for each row execute function number_internal.end_role();
-- Archive invalid legacy grants before taking them out of the active role list.
create table if not exists number_internal.former_roles as select * from public.community_members with no data;
alter table number_internal.former_roles enable row level security;
with moved as (delete from public.community_members m where role='admin' and not exists(select from public.follows where follower=m.user_id and following=m.community_id and status='accepted') returning *)
insert into number_internal.former_roles select * from moved;

-- Private wakeup only, never publish messages.
create table if not exists public.number_signal(uid uuid primary key references public.profiles on delete cascade, changed timestamptz not null default clock_timestamp());
alter table public.number_signal enable row level security;
revoke all on public.number_signal from public,anon,authenticated;
grant select on public.number_signal to authenticated;
drop policy if exists own_signal on public.number_signal;
create policy own_signal on public.number_signal for select to authenticated using(auth.uid()=uid);
do $$ begin
 if exists(select from pg_publication where pubname='supabase_realtime') and not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='number_signal') then
 alter publication supabase_realtime add table public.number_signal;
 end if;
end $$;
create or replace function number_internal.wake() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='receipts' then
 insert into public.number_signal(uid) values(new.peer),(new.reader) on conflict(uid) do update set changed=clock_timestamp();
 elsif new.kind in ('message','heart','follow','gift','offer','question') then
 insert into public.number_signal(uid) values(new.recipient) on conflict(uid) do update set changed=clock_timestamp();
 end if;
 return null;
end $$;
drop trigger if exists notify_incoming on number_internal.events;
create trigger notify_incoming after insert on number_internal.events for each row execute function number_internal.wake();
drop trigger if exists notify_read on number_internal.receipts;
create trigger notify_read after insert or update on number_internal.receipts for each row execute function number_internal.wake();

-- Private story videos
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('number-clips','number-clips',false,26214400,array['video/mp4','video/webm','video/quicktime']) on conflict do nothing;
alter table number_internal.stories add column if not exists video_path text;
alter table number_internal.stories drop constraint if exists stories_check;
alter table number_internal.stories add constraint stories_check check(photo is not null or video_path is not null or length(trim(caption))>0);
create or replace function public.can_read_clip(path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from number_internal.stories s join public.profiles p on p.id=s.author
 where s.video_path=path and s.stamp>now()-interval '24 hours' and number_internal.can_contact(auth.uid(),s.author)
 and (not p.is_private or p.id=auth.uid() or exists(select from public.follows where follower=auth.uid() and following=p.id and status='accepted')))
$$;
drop policy if exists clips_insert on storage.objects;
create policy clips_insert on storage.objects for insert to authenticated with check(bucket_id='number-clips' and split_part(name,'/',1)=auth.uid()::text);
drop policy if exists clips_read on storage.objects;
create policy clips_read on storage.objects for select to authenticated using(bucket_id='number-clips' and (split_part(name,'/',1)=auth.uid()::text or public.can_read_clip(name)));
drop policy if exists clips_delete on storage.objects;
create policy clips_delete on storage.objects for delete to authenticated using(bucket_id='number-clips' and split_part(name,'/',1)=auth.uid()::text);
create or replace function public.number_stories(owner_id uuid default null, story_id uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(q order by (q.author=auth.uid()) desc,q.stamp desc),'[]'::jsonb) from (
 select s.id,s.author,s.video_path,s.stamp,s.caption,p.number,p.name,p.avatar_url,case when story_id=s.id then s.photo end photo
 from number_internal.stories s join public.profiles p on p.id=s.author
 where s.stamp>now()-interval '24 hours' and (story_id is null or s.id=story_id)
 and number_internal.can_contact(auth.uid(),s.author)
 and (owner_id is null or owner_id=s.author)
 and (s.author=auth.uid() or (not p.is_private and owner_id=s.author) or
 exists(select from public.follows where follower=auth.uid() and following=s.author and status='accepted'))
 order by (s.author=auth.uid()) desc,s.stamp desc limit 150) q
$$;
create or replace function public.post_clip(path text,caption_text text) returns void language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null or split_part(path,'/',1)<>me::text or not exists(select from storage.objects where bucket_id='number-clips' and name=path) then raise exception 'invalid clip';end if;
 perform pg_advisory_xact_lock(hashtext(me::text)::bigint);
 if (select count(*) from number_internal.stories where author=me and stamp>now()-interval '24 hours')>=15 then raise exception 'daily limit';end if;
 insert into number_internal.stories(author,caption,video_path) values(me,trim(caption_text),path);
end $$;
create or replace function public.expired_clips() returns setof text language sql stable security definer set search_path='' as $$
 select o.name from storage.objects o where bucket_id='number-clips' and split_part(o.name,'/',1)=auth.uid()::text and o.created_at<now()-interval '24 hours' and not exists(select from number_internal.stories x where x.video_path=o.name and x.stamp>now()-interval '24 hours') limit 50
$$;
create table if not exists number_internal.club(
 id uuid primary key references public.profiles on delete cascade, points int not null default 0,
 claimed date,invited_by uuid references public.profiles on delete set null,style integer not null default 0,unlocked boolean not null default false,
 inbox_at timestamptz not null default 'epoch');
alter table number_internal.club enable row level security;
create or replace function public.number_style(who uuid) returns integer language sql stable security definer set search_path='' as $$
 select coalesce((select style from number_internal.club where id=who),0)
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
 where e.recipient=me and e.kind in ('question','gift','follow','heart','offer','message') and number_internal.can_contact(me,e.actor) order by e.id desc limit 60) q),
 'leaders',(select jsonb_agg(q) from (select p.number,p.name,count(e.id) likes,(select count(*) from public.posts w where w.user_id=p.id and w.created_at>now()-interval '7 days') activity,case when p.number::text ~ '^([0-9])\1{2,} from public.profiles p left join number_internal.events e on e.recipient=p.id and e.kind='heart'
 where p.kind='person' and not p.is_private group by p.id order by count(e.id) desc,p.number limit 500) q))
 into result from number_internal.club c where c.id=me;
 return result;
end $$;
revoke all on function public.number_club(text,uuid,text),public.can_read_clip(text),public.post_clip(text,text),public.expired_clips(),public.add_community_admin(uuid,integer) from public,anon;
grant execute on function public.number_club(text,uuid,text),public.can_read_clip(text),public.post_clip(text,text),public.expired_clips(),public.add_community_admin(uuid,integer) to authenticated;
grant execute on function public.number_style(uuid) to authenticated,anon;
notify pgrst,'reload schema';
commit;
 or p.number::text ~ '^[1-9]0{3,} from public.profiles p left join number_internal.events e on e.recipient=p.id and e.kind='heart'
 where p.kind='person' and not p.is_private group by p.id order by count(e.id) desc,p.number limit 20) q))
 into result from number_internal.club c where c.id=me;
 return result;
end $$;
revoke all on function public.number_club(text,uuid,text),public.can_read_clip(text),public.post_clip(text,text),public.expired_clips(),public.add_community_admin(uuid,integer) from public,anon;
grant execute on function public.number_club(text,uuid,text),public.can_read_clip(text),public.post_clip(text,text),public.expired_clips(),public.add_community_admin(uuid,integer) to authenticated;
grant execute on function public.number_style(uuid) to authenticated,anon;
notify pgrst,'reload schema';
commit;
 or (length(p.number::text)>=4 and position(p.number::text in '123456789')>0) then 5 when p.number<100 then 4 when p.number<1000 then 3 when p.number<10000 then 2 else 1 end rarity from public.profiles p left join number_internal.events e on e.recipient=p.id and e.kind='heart'
 where p.kind='person' and not p.is_private group by p.id order by count(e.id) desc,p.number limit 20) q))
 into result from number_internal.club c where c.id=me;
 return result;
end $$;
revoke all on function public.number_club(text,uuid,text),public.can_read_clip(text),public.post_clip(text,text),public.expired_clips(),public.add_community_admin(uuid,integer) from public,anon;
grant execute on function public.number_club(text,uuid,text),public.can_read_clip(text),public.post_clip(text,text),public.expired_clips(),public.add_community_admin(uuid,integer) to authenticated;
grant execute on function public.number_style(uuid) to authenticated,anon;
notify pgrst,'reload schema';
commit;
