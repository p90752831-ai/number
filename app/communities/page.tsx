import Link from 'next/link'
import Avatar from '@/components/Avatar'
import {getT} from '@/lib/i18n-server'
import {createClient} from '@/lib/supabase/server'
import {redirect} from 'next/navigation'
import type {Person} from '@/lib/types'
export default async function Communities({searchParams:input}:{searchParams:Promise<{q?:string}>}){
 const searchParams=await input
 const sb= await createClient()
 const {data:{user}}=await sb.auth.getUser()
 if(!user)redirect('/login')
 const {lang,t}=await getT(),l=(a:string,b:string)=>lang==='ru'?a:b
 const q=(searchParams.q||'').trim().slice(0,60)
 const [{data:members},{data:joined}]=await Promise.all([
  sb.from('community_members').select('community_id,role').eq('user_id',user.id),
  sb.from('follows').select('following,status').eq('relation_type','community').eq('follower',user.id)])
 const roles=new Map((members||[]).map((m:{community_id:string;role:string})=>[m.community_id,m.role] as const))
 const status=new Map((joined||[]).map((m:{following:string;status:string})=>[m.following,m.status] as const))
 const ids=Array.from(new Set([...roles.keys(),...status.keys()]))
 const fields='id,number,name,avatar_url,is_private'
 const {data:mine}=ids.length?await sb.from('profiles').select(fields).in('id',ids).eq('kind','community'):{data:[]}
 let query=sb.from('profiles').select(fields).eq('kind','community')
 if(q)query=/^#?\d{1,10}$/.test(q)?query.eq('number',Number(q.replace('#',''))):query.ilike('name','%'+q+'%')
 const {data:all}=await query.order('created_at',{ascending:false}).limit(80)
 type Community=Person&{is_private:boolean}
 const group=(title:string,items:Community[])=>items.length>0&&<section className="card">
  <h2>{title}</h2>
  {items.map(p=><div key={p.id} className="row9">
    <Link className="flex items-center flex-1 min-w-0 gap-3" href={'/'+p.number}>
     <Avatar url={p.avatar_url} size={48}/><div className="min-w-0"><b className="block truncate">{p.name}</b>
     <small>#{p.number} · {p.is_private?l('Закрытое','Private'):l('Открытое','Public')}</small></div>
    </Link>
    {roles.has(p.id)?<Link className="pill" href={'/'+p.number+'/manage'}>{l('Управлять','Manage')}</Link>:<Link href={'/'+p.number} className="text-acc">{status.get(p.id)==='pending'?l('Заявка','Pending'):l('Открыть','View')} ↗</Link>}
  </div>)}
 </section>
 const mineList=(mine||[]) as Community[]
 return <div className="groups9 mx-auto max-w-3xl space-y-5">
  <div className="flex items-center justify-between flex-wrap gap-3"><h1>{t('nav.groups')}</h1><Link className="btn-p" href="/communities/new">+ {t('nav.create_community')}</Link></div>
  <form className="flex gap-2"><input className="inp min-w-0" name="q" defaultValue={q} placeholder={l('Название или номер','Name or number')}/><button className="btn-s">{t('search.go')}</button></form>
  {q?<><Link href="/communities" className="pill">{l('Сбросить','Reset')}</Link>{all?.length?group(l('Результаты','Results'),all):<p>{l('Ничего не найдено','No results')}</p>}</>:<>
  {group(l('Управляю','Managing'),mineList.filter(p=>roles.has(p.id)))}
  {group(l('Участвую','Joined'),mineList.filter(p=>!roles.has(p.id)&&status.get(p.id)==='accepted'))}
  {group(l('Мои заявки','Requests'),mineList.filter(p=>!roles.has(p.id)&&status.get(p.id)==='pending'))}
  {!mineList.length&&<p className="hint">{l('Здесь появятся сообщества, в которые ты вступишь.','Your communities will appear here.')}</p>}
  {group(l('Найти сообщество','Discover'),(all||[]).filter((p:Community)=>!ids.includes(p.id)))}</>}
 </div>
}