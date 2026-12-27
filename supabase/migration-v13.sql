begin;
set local lock_timeout='5s';
create table number_internal.collection(
 n int primary key check(n>0),holder uuid not null references public.profiles on delete cascade, acquired timestamptz not null default now());
create index collection_owner on number_internal.collection(holder);
create table number_internal.listings(
 ticket uuid primary key default gen_random_uuid(), n int unique not null check(n>0),
 seller uuid not null references public.profiles on delete cascade, price int not null check(price between 1 and 1000000),posted timestamptz not null default now());
create index listings_recent on number_internal.listings(posted desc,ticket);
create table number_internal.trades(ticket uuid primary key,n int not null,seller uuid,buyer uuid,price int,stamp timestamptz default now());
create index sales_by_user on number_internal.trades(seller,stamp desc);
create index buys_by_user on number_internal.trades(buyer,stamp desc);
create table number_internal.wishes(uid uuid references public.profiles on delete cascade,n int check(n>0),primary key(uid,n));
alter table number_internal.listings enable row level security;
alter table number_internal.collection enable row level security;
alter table number_internal.trades enable row level security;
alter table number_internal.wishes enable row level security;

-- Invalidate a listing even when a profile changes hands through the older swap RPC.
create function number_internal.unlist_old() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.number<>old.number then
  delete from number_internal.listings where seller=old.id and n=old.number;
  delete from number_internal.events where kind='offer' and (actor=old.id or recipient=old.id);
 end if;
 return new;
end $$;
create trigger unlist_old after update of number on public.profiles for each row execute function number_internal.unlist_old();
-- A collected number can never be assigned to a new user.
alter function number_internal.allocate() rename to next_candidate;
create function number_internal.allocate() returns integer language plpgsql set search_path='' as $$
declare candidate integer;
begin
 loop
  candidate:=number_internal.next_candidate();
  if not exists(select from number_internal.collection where n=candidate) then return candidate;end if;
 end loop;
end $$;

create function public.number_market(op text default 'browse',num int default null,cost int default null,lot uuid default null,
 term text default '',ordering text default 'recent',page_no int default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); current_n int; sale number_internal.listings; owned boolean; balance int; result jsonb;
begin
 if not number_internal.verified() then raise exception 'verify'; end if;
 if op not in ('browse','sell','buy','cancel','activate','watch','forget') or op is null then raise exception 'action';end if;
 if op<>'browse' then
  if num is null or num<1 then raise exception 'protected';end if;
  if op in ('sell','buy','activate') and not number_internal.recent_mfa() then raise exception 'mfa';end if;
  perform pg_advisory_xact_lock(130013,num);
  if op='buy' then
   select * into sale from number_internal.listings where ticket=lot and n=num;
   if not found or sale.price is distinct from cost or sale.seller=me then raise exception 'changed';end if;
  end if;
  perform id from public.profiles where id in(me,sale.seller) order by id for update;
 end if;
 select number into current_n from public.profiles where id=me and kind='person';
 if not found then raise exception 'profile';end if;
 if op in ('sell','activate') then
  owned:=exists(select from number_internal.collection where n=num and holder=me);
  if not owned and current_n<>num then raise exception 'not yours';end if;
  if exists(select from number_internal.listings where n=num) then raise exception 'listed';end if;
  if op='sell' then
   if cost is null or cost not between 1 and 1000000 then raise exception 'price';end if;
   insert into number_internal.listings(n,seller,price) values(num,me,cost);
  else
   if not owned or current_n=0 or exists(select from number_internal.listings where n=current_n) then raise exception 'listed';end if;
   delete from number_internal.collection where n=num and holder=me;
   update public.profiles set number=num where id=me;
   insert into number_internal.collection(n,holder) values(current_n,me);
   current_n:=num;
  end if;
 elsif op='cancel' then
  delete from number_internal.listings where ticket=lot and n=num and seller=me;
  if not found then raise exception 'changed';end if;
 elsif op='buy' then
  perform 1 from number_internal.listings where ticket=lot and n=num and seller=sale.seller and price=cost for update;
  if not found then raise exception 'changed';end if;
  if (select count(*) from number_internal.collection where holder=me)>=50 then raise exception 'full';end if;
  insert into number_internal.club(id) values(sale.seller) on conflict do nothing;
  perform id from number_internal.club where id in(me,sale.seller) order by id for update;
  update number_internal.club set points=points-cost where id=me and points>=cost;
  if not found then raise exception 'funds';end if;
  update number_internal.club set points=points+cost where id=sale.seller;
  delete from number_internal.listings where ticket=lot;
  update number_internal.collection set holder=me,acquired=now() where n=num and holder=sale.seller;
  if not found then
   update public.profiles set number=number_internal.allocate() where id=sale.seller and number=num and kind='person';
   if not found then raise exception 'changed';end if;
   insert into number_internal.collection(n,holder) values(num,me);
  end if;
  insert into number_internal.trades(ticket,n,seller,buyer,price) values(lot,num,sale.seller,me,cost);
  delete from number_internal.wishes where uid=me and n=num;
 elsif op='watch' then
  if (select count(*) from number_internal.wishes where uid=me)>=100 then raise exception 'full';end if;
  insert into number_internal.wishes values(me,num) on conflict do nothing;
 elsif op='forget' then delete from number_internal.wishes where uid=me and n=num;
 end if;
 select points into balance from number_internal.club where id=me;
 select jsonb_build_object('main',current_n,'points',coalesce(balance,0),
 'mine',coalesce((select jsonb_agg(q order by q.n=current_n desc,q.n) from (
 select c.n,l.ticket,l.price from (select current_n as n union all select n from number_internal.collection where holder=me)c
 left join number_internal.listings l on l.n=c.n)q),'[]'),
 'items',coalesce((select jsonb_agg(q) from (select l.n,l.price,l.ticket,l.posted,l.seller=me as own from number_internal.listings l
 where (coalesce(term,'')='' or l.n::text like '%'||left(term,10)||'%')
 order by case when ordering='cheap' then l.price end,case when ordering='small' then l.n end,l.posted desc,l.ticket
 limit 25 offset least(10000,greatest(page_no,0))*24)q),'[]'),
 'saved',coalesce((select jsonb_agg(q) from (select w.n,l.ticket,l.price,l.seller=me as own from number_internal.wishes w left join number_internal.listings l on l.n=w.n where w.uid=me order by l.posted desc nulls last,w.n)q),'[]'),
 'history',coalesce((select jsonb_agg(q) from (select n,price,stamp,buyer=me as bought from number_internal.trades where buyer=me or seller=me order by stamp desc limit 50)q),'[]')) into result;
 return result;
end $$;
revoke all on function public.number_market(text,int,int,uuid,text,text,int) from public,anon;
grant execute on function public.number_market(text,int,int,uuid,text,text,int) to authenticated;
create index if not exists inbox_unread13 on number_internal.events(recipient,actor,id desc) where kind='message';
create index if not exists sent_chat13 on number_internal.events(actor,recipient,id desc) where kind='message';
create index if not exists post_stream13 on public.posts(user_id,created_at desc);
create function public.number_unread() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('total',count(*),'peer',(array_agg(e.actor order by e.id desc))[1]) from number_internal.events e
 left join number_internal.receipts r on r.reader=e.recipient and r.peer=e.actor
 where e.recipient=auth.uid() and e.kind='message' and e.id>coalesce(r.upto,0)
 and number_internal.verified() and number_internal.can_contact(e.actor,e.recipient)
$$;
revoke all on function public.number_unread() from public,anon;
grant execute on function public.number_unread() to authenticated;
create table public.post_marks(
 uid uuid not null default auth.uid() references public.profiles on delete cascade,
 post_id uuid not null references public.posts on delete cascade,
 kind text not null check(kind in ('like','save')),created_at timestamptz not null default now(),primary key(uid,post_id,kind));
alter table public.post_marks enable row level security;
create index marks_by_post on public.post_marks(post_id,kind);
create index marks_by_person on public.post_marks(uid,kind,created_at desc);
revoke all on public.post_marks from public,anon,authenticated;
grant select,delete,insert(post_id,kind) on public.post_marks to authenticated;
create policy read_marks on public.post_marks for select to authenticated using ((uid=auth.uid() or kind='like') and exists(select from public.posts where id=post_id));
create policy write_marks on public.post_marks for insert to authenticated with check (uid=auth.uid() and exists(select from public.posts where id=post_id));
create policy remove_marks on public.post_marks for delete to authenticated using(uid=auth.uid());
create function public.post_metrics(batch uuid[]) returns table(post_id uuid,likes bigint,liked bool,saved bool)
language sql stable security invoker set search_path='' as $$
 select m.post_id,count(*) filter(where kind='like'),bool_or(uid=auth.uid() and kind='like'),bool_or(uid=auth.uid() and kind='save') from public.post_marks m where m.post_id=any(batch[1:100]) group by m.post_id
$$;
revoke all on function public.post_metrics(uuid[]) from public,anon;
grant execute on function public.post_metrics(uuid[]) to authenticated;
create table number_internal.spectators(
 story uuid references number_internal.stories on delete cascade, viewer uuid references public.profiles on delete cascade, reaction text, stamp timestamptz default now(),primary key(story,viewer));
alter table number_internal.spectators enable row level security;
create function public.story_feedback(item uuid,emoji text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); creator uuid;
begin
 if not number_internal.verified() then raise exception 'verify';end if;
 select s.author into creator from number_internal.stories s join public.profiles p on p.id=s.author where s.id=item and s.stamp>now()-interval '24 hours' and number_internal.can_contact(me,s.author) and number_internal.allowed(me,s.author,'stories') and (me=s.author or not p.is_private or exists(select from public.follows where follower=me and following=s.author and status='accepted'));
 if not found then raise exception 'unavailable';end if;
 if me=creator then
  return jsonb_build_object('total',(select count(*) from number_internal.spectators where story=item),'people',coalesce((select jsonb_agg(q) from (select p.number,p.name,v.reaction from number_internal.spectators v join public.profiles p on p.id=v.viewer where v.story=item and number_internal.can_contact(me,v.viewer) order by v.stamp desc limit 100)q),'[]'));
 end if;
 if emoji is not null and emoji not in ('❤️','🔥','👏','') then raise exception 'reaction';end if;
 insert into number_internal.spectators(story,viewer,reaction) values(item,me,emoji) on conflict(story,viewer) do update set reaction=excluded.reaction where excluded.reaction is not null;
 return jsonb_build_object('reaction',(select reaction from number_internal.spectators where story=item and viewer=me));
end $$;
revoke all on function public.story_feedback(uuid,text) from public,anon;
grant execute on function public.story_feedback(uuid,text) to authenticated;
commit;




