begin;
set local lock_timeout='5s';
alter table number_internal.collection drop constraint collection_n_check,add check(n>=0);
alter table number_internal.listings drop constraint listings_n_check,add check(n>=0);
alter table number_internal.wishes drop constraint wishes_n_check,add check(n>=0);
create or replace function public.number_market(op text default 'browse',num int default null,cost int default null,lot uuid default null,
 term text default '',ordering text default 'recent',page_no int default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); current_n int; sale number_internal.listings; owned boolean; balance int; result jsonb;
begin
 if not number_internal.verified() then raise exception 'verify'; end if;
 if op not in ('browse','sell','buy','cancel','activate','watch','forget') or op is null then raise exception 'action';end if;
 if op<>'browse' then
  if num is null or num<0 then raise exception 'protected';end if;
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
   if not owned or exists(select from number_internal.listings where n=current_n) then raise exception 'listed';end if;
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
 select jsonb_build_object('main',current_n,'volume',(select count(*) from number_internal.trades),'sold',(select count(*) from number_internal.trades where seller=me),'points',coalesce(balance,0),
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
create or replace function public.number_chats() returns jsonb language sql stable security definer set search_path='' as $$
 with mine as (select e.id,e.recipient,e.stamp,case when left(e.body,4)='N11:' then 'N11:' else left(e.body,100) end as body,case when e.actor=auth.uid() then e.recipient else e.actor end peer
 from number_internal.events e where number_internal.verified() and e.kind='message' and auth.uid() in(e.actor,e.recipient)),
 latest as (select distinct on(m.peer) m.peer,m.id,m.body,m.stamp,
 count(*) filter(where m.recipient=auth.uid() and m.id>coalesce(r.upto,0)) over(partition by m.peer) unread
 from mine m left join number_internal.receipts r on r.reader=auth.uid() and r.peer=m.peer order by m.peer,m.id desc)
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'number',p.number,'name',p.name,'avatar_url',p.avatar_url,'body',l.body,'stamp',l.stamp,'unread',l.unread) order by l.id desc),'[]'::jsonb)
 from latest l join public.profiles p on p.id=l.peer where number_internal.can_contact(auth.uid(),p.id)
$$;
commit;
